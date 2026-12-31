using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Links;

/// <summary>
/// The links step (ADR-0058) over a small published store: the latest period with enough places, a dataset in yearly
/// parts read from its newest part only, totals and modelled values not tested, a forbidden pair never set side by side,
/// the controls and the sign check, an unreadable dataset and levels too small reported, credits, and a file that
/// matches its schema.
/// </summary>
public class LinksStepTests
{
    private const int Uats = 40;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly int[] TwoYears = [2020, 2025];
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 6, 0, 0, 0, TimeSpan.Zero);

    private static string Uat(int p) => $"XF_{p:00}";

    private static double Noise(int seed, int p) => ((p * 7919 + seed * 104729) % 97) / 97.0;

    [Fact]
    public void The_step_writes_the_strongest_allowed_links_with_controls_sign_checks_and_credits()
    {
        var (store, step, datasets) = Setup();

        var result = step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!;
        var level = Assert.Single(file.Levels);
        Assert.Equal(("XF", GeoLevels.Lau, "nuts3"), (level.CountryCode, level.Level, level.GroupLevel));
        // rates/rate (2024: 2025 has too few places), split/rate_b (newest part), rates-too, crimes, votes, density, wealth;
        // not the total nor the modelled value.
        Assert.Equal(7, level.IndicatorsTested);
        Assert.Equal(
            [new LinkControl("size", new LinkSide("density", "density", "2025")), new LinkControl("wealth", new LinkSide("wealth", "revenue_per_capita", "2024"))],
            level.Controls);

        var link = level.Links.Single(l => (l.X.DatasetId, l.Y.DatasetId) == ("rates", "split"));
        Assert.Equal((new LinkSide("rates", "rate", "2024"), new LinkSide("split", "rate_b", "2024"), Uats), (link.X, link.Y, link.N));
        Assert.InRange(Math.Abs(link.SpearmanRho), 0.5, 0.95);
        Assert.Equal(["size", "wealth"], link.Controls.Select(c => c.ControlId));
        Assert.Equal(("nuts3", 5), (link.Within!.ParentLevel, link.Within.Groups));
        Assert.DoesNotContain(level.Links, l => (l.X.DatasetId, l.Y.DatasetId) == ("rates", "rates-too")); // one category
        Assert.DoesNotContain(level.Links, l => l.X.IndicatorId == l.Y.IndicatorId); // crimes/rate × rates/rate
        Assert.DoesNotContain(level.Links, l => new[] { l.X.DatasetId, l.Y.DatasetId }.Order().SequenceEqual(["crimes", "votes"]));
        Assert.DoesNotContain(level.Links, l => l.X.IndicatorId is "total" or "projected" || l.Y.IndicatorId is "total" or "projected");
        Assert.True(level.Links.Zip(level.Links.Skip(1)).All(p => Math.Abs(p.First.SpearmanRho) >= Math.Abs(p.Second.SpearmanRho)));

        // A yearly part the coverage has no values for is not read (it is not even valid JSON).
        Assert.DoesNotContain(result.Issues, i => i.Context == "split");
        var unreadable = Assert.Single(result.Issues, i => i.Code == LinksStep.UnreadableCode);
        Assert.Equal(("broken", IssueSeverity.Warning), (unreadable.Context, unreadable.Severity));
        Assert.Equal(["XF/country", "XF/nuts3"], result.Issues.Where(i => i.Code == LinksStep.LevelSkippedCode).Select(i => i.Context));
        Assert.Contains(result.Issues, i => i.Code == LinksStep.LevelCode && i.Context == "XF/lau" && i.Message.Contains("1 forbidden", StringComparison.Ordinal)
            && i.Message.Contains("1 of one category", StringComparison.Ordinal) && i.Message.Contains("1 with one indicator id", StringComparison.Ordinal));
        Assert.Equal((DatasetStatus.Partial, level.Links.Count), (result.Status, result.RowsPublished));

        // Credits: every dataset a link or a control names, once.
        var named = level.Links.SelectMany(l => new[] { l.X.DatasetId, l.Y.DatasetId }).Concat(["density", "wealth"]).Distinct().Order(StringComparer.Ordinal);
        Assert.Equal(named, file.Credits!.Contents.Select(c => c.Id));
        Assert.Equal(["eurostat"], file.Credits.Sources.Select(s => s.Id));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.LinksFile).Text);
        using var instance = JsonDocument.Parse(store.Files[LinksStep.FileName]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void An_unchanged_rerun_leaves_the_file_as_it_was_and_the_fingerprint_names_every_dataset()
    {
        var (store, step, datasets) = Setup();
        var geographies = new Dictionary<string, GeographyReference> { ["XF"] = Geography() };
        step.Run(geographies, datasets, BuildTime, TestContext.Current.CancellationToken);
        var bytes = store.Files[LinksStep.FileName];

        step.Run(geographies, datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);

        Assert.Same(bytes, store.Files[LinksStep.FileName]);
        var parts = step.Fingerprint(new Dictionary<string, string> { ["XF"] = "geo" }, datasets);
        Assert.Equal(StepCode.HashOf(typeof(LinksStep)), parts.Code);
        Assert.Equal("XF=geo", parts.Geography);
        Assert.Equal(datasets.Select(d => d.Id).Order(StringComparer.Ordinal), parts.Datasets!.Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void A_link_is_not_tested_on_a_change_across_a_break_in_a_sides_series()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
        DatasetInfo Yearly(string id, string? breakYear, Func<int, int, double> value)
        {
            var rows = Enumerable.Range(0, Uats).SelectMany(p => Enumerable.Range(2017, 8).Select(year => (p, year.ToString(CultureInfo.InvariantCulture), value(p, year)))).ToList();
            var dataset = Publish(store, id, [Indicator("rate_" + id)], rows.Select(r => ("rate_" + id, r.p, r.Item2, r.Item3)));
            if (breakYear is null)
            {
                return dataset;
            }

            store.Files[dataset.ObservationsPath] = ObservationFiles.Year(id, breakYear, rows.Select(r => new Observation("rate_" + id, Uat(r.p), r.Item2, r.Item3, r.Item2 == breakYear ? "definition_changed" : null)));
            return dataset with { Flags = [new ObservationFlag("definition_changed", "break in series: x", Uats, SeriesBreak: true)] };
        }

        double Jobs(int p, int year) => 10 + p + (year - 2014) * (p % 7) * 0.5 + Noise(7, p);
        double Money(int p, int year) => 100 + 3 * p + (year - 2014) * (p % 7) * 4 + Noise(8, p) * 5;
        LinkChange? ChangeWith(string? breakYear)
        {
            step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, [Yearly("jobs", breakYear, Jobs), Yearly("money", null, Money)], BuildTime, TestContext.Current.CancellationToken);
            return Assert.Single(JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links).Change;
        }

        Assert.Equal("2017", ChangeWith(null)!.FromX);
        Assert.Equal("2020", ChangeWith("2020")!.FromX); // the first year of the new method starts the span
        Assert.Null(ChangeWith("2023")); // a year no span starts in: read all the same
    }

    [Fact]
    public void Kept_links_are_tested_on_changes_from_the_years_they_need_without_coverage_gaps()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
        var all = Enumerable.Range(0, Uats).ToList();
        // A rate and an amount per inhabitant that grow faster in the same places; jobs from 2014, money from 2017.
        double Jobs(int p, int year) => 10 + p + (year - 2014) * (p % 7) * 0.5 + Noise(7, p);
        double Money(int p, int year) => 100 + 3 * p + (year - 2014) * (p % 7) * 4 + Noise(8, p) * 5;
        var jobs = PublishYears(store, "jobs", "rate", 2014, 2024,
            (p, year) => (Jobs(p, year), p == 0 && year == 2024 ? "unmapped" : null));
        var money = Publish(store, "money", [Indicator("per_capita")],
            all.SelectMany(p => Enumerable.Range(2017, 8).Select(year => ("per_capita", p, year.ToString(CultureInfo.InvariantCulture), Money(p, year)))));

        var result = step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, [jobs, money], BuildTime, TestContext.Current.CancellationToken);

        var link = Assert.Single(JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links);
        Assert.Equal(("2024", "2024", Uats), (link.X.Period, link.Y.Period, link.N));
        // Money starts in 2017: 7 years is the longest span. The coverage gap of place 0 in 2024 is left out.
        var places = all.Skip(1).ToList();
        var expected = LinkStatistics.Spearman(
            [.. places.Select(p => (Jobs(p, 2024) - Jobs(p, 2017)) / Jobs(p, 2017) * 100)],
            [.. places.Select(p => (Money(p, 2024) - Money(p, 2017)) / Money(p, 2017) * 100)]);
        // ρ is symmetric: whichever side is X, the value is the same.
        Assert.Equal(new LinkChange("2017", "2017", LinkChanges.Percent, Uats - 1, Math.Round(expected, 4, MidpointRounding.AwayFromZero)), link.Change);
        Assert.True(link.Change!.SpearmanRho > 0.5);

        // The 2022 part has no values and is not valid JSON: it was not touched.
        Assert.DoesNotContain(result.Issues, i => i.Code == LinksStep.UnreadableCode);
        var line = Assert.Single(result.Issues, i => i.Code == LinksStep.ChangeCode);
        Assert.Equal(("XF/lau", IssueSeverity.Info), (line.Context, line.Severity));
        Assert.Contains("1 links, 1 tested on changes", line.Message, StringComparison.Ordinal);
        Assert.Contains("spans 7 y: 1", line.Message, StringComparison.Ordinal);

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.LinksFile).Text);
        using var instance = JsonDocument.Parse(store.Files[LinksStep.FileName]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void A_link_with_a_period_that_is_not_a_plain_year_has_no_change_and_is_counted()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
        var all = Enumerable.Range(0, Uats).ToList();
        var a = Publish(store, "quarterly", [Indicator("rate")], all.Select(p => ("rate", p, "2026-Q2", p + Noise(1, p) * 30)));
        var b = Publish(store, "yearly", [Indicator("share")], all.SelectMany(p => TwoYears.Select(y => ("share", p, y.ToString(CultureInfo.InvariantCulture), p * 2 + Noise(2, p) * 9 + y))));

        var result = step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, [a, b], BuildTime, TestContext.Current.CancellationToken);

        var link = Assert.Single(JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links);
        Assert.Null(link.Change);
        Assert.DoesNotContain("\"change\"", System.Text.Encoding.UTF8.GetString(store.Files[LinksStep.FileName]), StringComparison.Ordinal);
        Assert.Contains("0 tested on changes", Assert.Single(result.Issues, i => i.Code == LinksStep.ChangeCode).Message, StringComparison.Ordinal);
        Assert.Contains("skipped for periods (not plain years, or no earlier year 3–10 years back on both sides): 1", Assert.Single(result.Issues, i => i.Code == LinksStep.ChangeCode).Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// The pack's rules (ADR-0096): turnout is not tested; the voters' profile meets only the vote of its election, inside
    /// one category; a party under its national minimum and a pair too many years apart are left out; all of it counted.
    /// </summary>
    [Fact]
    public void The_packs_rules_leave_out_indicators_small_shares_and_distant_periods_and_keep_partners()
    {
        var store = new MemoryStore();
        var rules = new LinkPairRules
        {
            NotTested = [new("turnout", "*")],
            MinimumShares = [new([new("vote", "*_share")], 3)],
            Pairings = [new("election", [new("profile", "*")], [new("vote", "*")], SamePeriod: true)],
            MaxYearsApart = 12,
        };
        ICountryPack[] packs = [new Pack(rules)];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
        var all = Enumerable.Range(0, Uats).ToList();
        IEnumerable<(string, int, string, double)> Rows(string id, string period, int seed) => all.Select(p => (id, p, period, p + Noise(seed, p) * 20));
        var vote = Publish(store, "vote", [Indicator("big_share"), Indicator("tiny_share"), Indicator("unstated_share")],
            Rows("big_share", "2024", 1).Concat(Rows("tiny_share", "2024", 2)).Concat(Rows("unstated_share", "2024", 9))) with
        { Category = "civic", GeoLevels = [GeoLevels.Lau, GeoLevels.Country] };
        store.Files[vote.ObservationsPath] = ObservationFiles.Whole("vote", "v1",
        [
            .. Rows("big_share", "2024", 1).Concat(Rows("tiny_share", "2024", 2)).Concat(Rows("unstated_share", "2024", 9)).Select(r => new Observation(r.Item1, Uat(r.Item2), r.Item3, r.Item4)),
            new Observation("big_share", "XF", "2024", 20), new Observation("tiny_share", "XF", "2024", 1),
        ]);
        DatasetInfo[] datasets =
        [
            vote,
            Publish(store, "profile", [Indicator("young_share")], Rows("young_share", "2024", 3)) with { Category = "civic" },
            Publish(store, "turnout", [Indicator("turnout")], Rows("turnout", "2024", 4)) with { Category = "civic" },
            Publish(store, "jobs", [Indicator("rate")], Rows("rate", "2024", 5)),
            Publish(store, "old", [Indicator("spending")], Rows("spending", "2005", 6)),
        ];

        var result = step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var level = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single();
        Assert.Equal(
            ["jobs-vote/big_share", "jobs-vote/unstated_share", "profile-vote/big_share", "profile-vote/unstated_share"],
            level.Links.Select(l => $"{l.X.DatasetId}-{l.Y.DatasetId}/{l.Y.IndicatorId}").Order(StringComparer.Ordinal));
        var counts = Assert.Single(result.Issues, i => i.Code == LinksStep.LevelCode && i.Message.StartsWith("XF lau", StringComparison.Ordinal)).Message;
        Assert.Contains("1 never tested, 1 shares of a group too small nationally, 0 whose latest values are older", counts, StringComparison.Ordinal);
        Assert.Contains("2 of an indicator tested only against its partners or topics, 3 more than 12 years apart", counts, StringComparison.Ordinal);
        Assert.Contains("unstated_share (2024)", Assert.Single(result.Issues, i => i.Code == PackLinkRules.NationalMissingCode).Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// A pairing's links are counted apart (ADR-0096): stronger links of other topics neither use up its partner nor the
    /// level's cap; a run-off's second candidate, the first with the sign turned, is left out; an old election too.
    /// </summary>
    [Fact]
    public void Pairings_have_their_own_quota_and_mirrored_and_old_votes_are_left_out()
    {
        var store = new MemoryStore();
        var rules = new LinkPairRules
        {
            Recent = [new([new("vote", "*")], 1)],
            Pairings = [new("vote-education", [new("vote", "*")], [new("education", "*")])],
        };
        ICountryPack[] packs = [new Pack(rules)];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default with { Cap = 2, PerIndicator = 2 });
        var all = Enumerable.Range(0, Uats).ToList();
        double Dan(int p) => p + Noise(1, p) * 25;
        IEnumerable<(string, int, string, double)> Topic(string id, int seed) => all.Select(p => (id, p, "2024", p + Noise(seed, p) * 20));
        DatasetInfo[] datasets =
        [
            Publish(store, "vote", [Indicator("a_dan"), Indicator("b_simion"), Indicator("old_candidate")],
                all.SelectMany(p => new[] { ("a_dan", p, "2025", Dan(p)), ("b_simion", p, "2025", 100 - Dan(p)), ("old_candidate", p, "2014", p + Noise(2, p) * 12) })),
            Publish(store, "education", [Indicator("graduates")], Topic("graduates", 3)),
            Publish(store, "money", [Indicator("gdp")], Topic("gdp", 4)),
            Publish(store, "health", [Indicator("doctors")], Topic("doctors", 5)),
            Publish(store, "cars", [Indicator("cars")], Topic("cars", 6)),
        ];

        var result = step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var links = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links;
        Assert.Equal(2, links.Count(l => l.X.DatasetId != "vote" && l.Y.DatasetId != "vote")); // the cap
        var vote = Assert.Single(links, l => l.X.DatasetId == "vote" || l.Y.DatasetId == "vote");
        Assert.Equal(("education", "a_dan"), (vote.X.DatasetId, vote.Y.IndicatorId));
        var counts = Assert.Single(result.Issues, i => i.Code == LinksStep.LevelCode && i.Message.StartsWith("XF lau", StringComparison.Ordinal)).Message;
        Assert.Contains("1 whose latest values are older than their dataset's", counts, StringComparison.Ordinal);
        Assert.Contains("1 repeat a kept link with the sign turned", counts, StringComparison.Ordinal);
    }

    /// <summary>A topic's quota does not close it to further parties: a pairing's link is left out only when both sides are full.</summary>
    [Fact]
    public void A_pairing_keeps_a_link_while_one_of_its_sides_has_room()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack(new LinkPairRules { Pairings = [new("vote-education", [new("vote", "*")], [new("education", "*")])] })];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default with { PerIndicator = 1 });
        var all = Enumerable.Range(0, Uats).ToList();
        IEnumerable<(string, int, string, double)> Rows(string id, int seed) => all.Select(p => (id, p, "2024", p + Noise(seed, p) * 20));
        DatasetInfo[] datasets =
        [
            Publish(store, "vote", [Indicator("a"), Indicator("b"), Indicator("c")], Rows("a", 1).Concat(Rows("b", 2)).Concat(Rows("c", 3))),
            Publish(store, "education", [Indicator("graduates")], Rows("graduates", 4)),
        ];

        step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var links = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links;
        Assert.Equal(["a", "b", "c"], links.Select(l => l.Y.IndicatorId).Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// Two elections a year apart are two results (ADR-0096): a candidate of both is tested on each, against the voters
    /// of that election only; the least national share is each election's own.
    /// </summary>
    [Fact]
    public void Every_recent_election_is_tested_on_its_own()
    {
        var store = new MemoryStore();
        var rules = new LinkPairRules
        {
            MinimumShares = [new([new("vote", "*")], 3)],
            Recent = [new([new("vote", "*"), new("profile", "*")], 1, EveryPeriod: true)],
            Pairings = [new("voters", [new("profile", "*")], [new("vote", "*")], SamePeriod: true)],
        };
        ICountryPack[] packs = [new Pack(rules)];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
        var all = Enumerable.Range(0, Uats).ToList();
        IEnumerable<(string, int, string, double)> Rows(string id, string period, int seed) => all.Select(p => (id, p, period, p + Noise(seed, p) * 40));
        (string, int, string, double)[] votes = [.. Rows("lasconi", "2024", 1), .. Rows("lasconi", "2025", 2), .. Rows("simion", "2019", 3), .. Rows("simion", "2024", 4), .. Rows("simion", "2025", 5)];
        var vote = Publish(store, "vote", [Indicator("lasconi"), Indicator("simion")], votes) with { Category = "civic", GeoLevels = [GeoLevels.Lau, GeoLevels.Country] };
        store.Files[vote.ObservationsPath] = ObservationFiles.Whole("vote", "v1",
        [
            .. votes.Select(r => new Observation(r.Item1, Uat(r.Item2), r.Item3, r.Item4)),
            new Observation("lasconi", "XF", "2024", 18), new Observation("lasconi", "XF", "2025", 2.7),
            new Observation("simion", "XF", "2019", 9), new Observation("simion", "XF", "2024", 14), new Observation("simion", "XF", "2025", 39),
        ]);
        DatasetInfo[] datasets =
        [
            vote,
            Publish(store, "profile", [Indicator("young_share")], Rows("young_share", "2019", 6).Concat(Rows("young_share", "2024", 7)).Concat(Rows("young_share", "2025", 8))) with { Category = "civic" },
        ];

        step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var links = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links;
        Assert.Equal(
            ["2024 lasconi 2024", "2024 simion 2024", "2025 simion 2025"],
            links.Select(l => $"{l.X.Period} {l.Y.IndicatorId} {l.Y.Period}").Order(StringComparer.Ordinal));
    }

    /// <summary>
    /// ADR-0101: a pair meets at the closest years its sides have, the newest of those; an election keeps its own year and
    /// the other side comes to it; the control is taken at the year closest to the pair's; the report counts the years apart.
    /// </summary>
    [Fact]
    public void A_pair_is_tested_at_the_closest_years_its_sides_have()
    {
        var store = new MemoryStore();
        var rules = new LinkPairRules { Recent = [new([new("vote", "*")], 1, EveryPeriod: true)], MaxYearsApart = 10 };
        ICountryPack[] packs = [new Pack(rules)];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default with { MaxControlLoss = null });
        var all = Enumerable.Range(0, Uats).ToList();
        IEnumerable<(string, int, string, double)> Rows(string id, int seed, params string[] periods) =>
            periods.SelectMany((period, k) => all.Select(p => (id, p, period, p + Noise(seed + k, p) * 20)));
        DatasetInfo[] datasets =
        [
            Publish(store, "census", [Indicator("graduates")], Rows("graduates", 1, "2011", "2021")),
            Publish(store, "jobs", [Indicator("rate")], Rows("rate", 11, "2011", "2020", "2021", "2025", "2026-Q1", "2026-Q2")),
            Publish(store, "vote", [Indicator("party")], Rows("party", 21, "2024")),
            Publish(store, "density", [Indicator("density")], Rows("density", 31, "2021", "2023", "2026")),
        ];

        var result = step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var links = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links;
        // The last quarter stands for its year; 2024 has no jobs figure, and 2025 is closer than 2021.
        Assert.Equal(
            ["census 2021 density 2021", "census 2021 jobs 2021", "census 2021 vote 2024", "density 2023 vote 2024", "density 2026 jobs 2026-Q2", "jobs 2025 vote 2024"],
            links.Select(l => string.Join(' ', new[] { l.X, l.Y }.OrderBy(s => s.DatasetId, StringComparer.Ordinal).Select(s => $"{s.DatasetId} {s.Period}"))).Order(StringComparer.Ordinal));
        string? Control(string a, string b) => links.Single(l => new[] { l.X.DatasetId, l.Y.DatasetId }.Order(StringComparer.Ordinal).SequenceEqual([a, b])).Controls.Single(c => c.ControlId == "size").Period;
        Assert.Equal(("2021", "2026"), (Control("census", "jobs"), Control("jobs", "vote") ?? "2026"));
        Assert.Contains("same year 3, 1–2: 2, 3–5: 1, over 5: 0",
            Assert.Single(result.Issues, i => i.Code == LinksStep.LevelCode && i.Context == "XF/lau").Message, StringComparison.Ordinal);
    }

    /// <summary>A pairing's bound on its partners (small census groups against the vote) leaves the group's other pairs alone.</summary>
    [Fact]
    public void A_group_too_small_for_a_pairing_is_still_tested_elsewhere()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack(new LinkPairRules { Pairings = [new("vote-identity", [new("vote", "*")], [new("groups", "*")], PartnersAtLeast: 1)] })];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
        var all = Enumerable.Range(0, Uats).ToList();
        IEnumerable<(string, int, string, double)> Rows(string id, int seed) => all.Select(p => (id, p, "2021", p + Noise(seed, p) * 20));
        (string, int, string, double)[] shares = [.. Rows("agnostic", 1), .. Rows("hungarian", 2)];
        var groups = Publish(store, "groups", [Indicator("agnostic"), Indicator("hungarian")], shares) with { Category = "identity", GeoLevels = [GeoLevels.Lau, GeoLevels.Country] };
        store.Files[groups.ObservationsPath] = ObservationFiles.Whole("groups", "v1",
        [
            .. shares.Select(r => new Observation(r.Item1, Uat(r.Item2), r.Item3, r.Item4)),
            new Observation("agnostic", "XF", "2021", 0.1), new Observation("hungarian", "XF", "2021", 6),
        ]);
        DatasetInfo[] datasets = [groups, Publish(store, "vote", [Indicator("dan")], Rows("dan", 3)), Publish(store, "cars", [Indicator("cars")], Rows("cars", 4))];

        step.Run(new Dictionary<string, GeographyReference> { ["XF"] = Geography() }, datasets, BuildTime, TestContext.Current.CancellationToken);

        var links = JsonSerializer.Deserialize<LinksArtifact>(store.Files[LinksStep.FileName], Web)!.Levels.Single().Links;
        Assert.Equal(["cars-agnostic", "cars-hungarian", "hungarian-dan"], links.Select(l => $"{l.X.IndicatorId}-{l.Y.IndicatorId}").Order(StringComparer.Ordinal));
    }

    [Fact]
    public void A_changed_rule_changes_the_fingerprint()
    {
        var store = new MemoryStore();
        string? Spec(LinkPairRules rules)
        {
            ICountryPack[] packs = [new Pack(rules)];
            return new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default).Fingerprint(new Dictionary<string, string>(), []).Spec;
        }

        string?[] specs =
        [
            Spec(LinkPairRules.None),
            Spec(new() { MaxYearsApart = 12 }),
            Spec(new() { NotTested = [new("turnout", "*")] }),
            Spec(new() { MinimumShares = [new([new("vote", "*")], 3)] }),
            Spec(new() { MinimumShares = [new([new("vote", "*")], 4)] }),
            Spec(new() { Pairings = [new("election", [new("profile", "*")], [new("vote", "*")])] }),
            Spec(new() { Pairings = [new("election", [new("profile", "*")], [new("vote", "*")], SamePeriod: true)] }),
            Spec(new() { Recent = [new([new("vote", "*")], 1)] }),
            Spec(new() { Recent = [new([new("vote", "*")], 1, EveryPeriod: true)] }),
            Spec(new() { Pairings = [new("election", [new("profile", "*")], [new("vote", "*")], PartnersAtLeast: 1)] }),
        ];

        Assert.Equal(specs.Length, specs.Distinct(StringComparer.Ordinal).Count());
    }

    private static (MemoryStore Store, LinksStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default with { MaxControlLoss = null });
        var all = Enumerable.Range(0, Uats).ToList();
        var datasets = new List<DatasetInfo>
        {
            Publish(store, "rates", [Indicator("rate"), Indicator("total") with { Aggregation = Aggregation.Sum }, Indicator("projected") with { Kind = IndicatorKind.Modelled }],
                all.Select(p => ("rate", p, "2024", (double)p)).Concat(all.Take(10).Select(p => ("rate", p, "2025", 1.0)))
                    .Concat(all.Select(p => ("total", p, "2024", p * 1000.0))).Concat(all.Select(p => ("projected", p, "2024", p * 2.0)))) with { Category = "health" },
            PublishSplit(store, "split", Indicator("rate_b"), all.Select(p => (p, "2024", p * 2 + Noise(1, p) * 30))),
            Publish(store, "rates-too", [Indicator("other_rate")], all.Select(p => ("other_rate", p, "2024", p + Noise(6, p) * 10))) with { Category = "health" },
            Publish(store, "crimes", [Indicator("rate") with { Sensitivity = IndicatorSensitivity.Justice }], all.Select(p => ("rate", p, "2024", p + Noise(2, p)))),
            Publish(store, "votes", [Indicator("turnout") with { Sensitivity = IndicatorSensitivity.Civic }], all.Select(p => ("turnout", p, "2024", p * 0.5 + Noise(3, p)))),
            Publish(store, "density", [Indicator("density")], all.Select(p => ("density", p, "2025", p * p + Noise(4, p) * 100))),
            Publish(store, "wealth", [Indicator("revenue_per_capita")], all.Select(p => ("revenue_per_capita", p, "2024", 100 - p + Noise(5, p) * 20))),
            IndicatorPairsTests.Dataset("broken", Indicator("rate")) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF" },
        };
        return (store, step, datasets);
    }

    private static IndicatorDefinition Indicator(string id) => IndicatorPairsTests.Indicator(id);

    private static DatasetInfo Publish(MemoryStore store, string id, IndicatorDefinition[] indicators, IEnumerable<(string Indicator, int Place, string Period, double Value)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        store.Files[path] = ObservationFiles.Whole(id, "v1", rows.Select(r => new Observation(r.Indicator, Uat(r.Place), r.Period, r.Value)));
        return IndicatorPairsTests.Dataset(id, indicators) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF", ObservationsPath = path, Category = id };
    }

    /// <summary>A dataset in yearly parts whose 2023 part is broken and holds no value of the indicator: the step must read only the 2024 part.</summary>
    private static DatasetInfo PublishSplit(MemoryStore store, string id, IndicatorDefinition indicator, IEnumerable<(int Place, string Period, double Value)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        store.Files[$"datasets/{id}/years/2023.json"] = "{ not json"u8.ToArray();
        store.Files[$"datasets/{id}/years/2024.json"] = ObservationFiles.Year(id, "2024", rows.Select(r => new Observation(indicator.Id, Uat(r.Place), r.Period, r.Value)));
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["schemaVersion"] = ContractVersion.Current,
            ["datasetId"] = id,
            ["version"] = "v1",
            ["parts"] = new[]
            {
                new { year = "2023", path = $"datasets/{id}/years/2023.json", observationCount = 40, hash = "00000000" },
                new { year = "2024", path = $"datasets/{id}/years/2024.json", observationCount = 40, hash = "00000000" },
            },
            ["coverage"] = new Dictionary<string, object> { [indicator.Id] = new Dictionary<string, string[]> { ["lau"] = ["2024"] } },
        });
        return IndicatorPairsTests.Dataset(id, indicator) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF", ObservationsPath = path, Category = id };
    }

    /// <summary>
    /// A dataset in yearly parts with a flag column, one part per year from <paramref name="first"/> to
    /// <paramref name="last"/>; the 2022 part is broken and the coverage lists no value there (nothing may read it). "unmapped" is a coverage gap.
    /// </summary>
    private static DatasetInfo PublishYears(MemoryStore store, string id, string indicator, int first, int last, Func<int, int, (double Value, string? Flag)> value)
    {
        var path = $"datasets/{id}/observations.json";
        var years = Enumerable.Range(first, last - first + 1).Select(y => y.ToString(CultureInfo.InvariantCulture)).ToList();
        foreach (var year in years)
        {
            store.Files[$"datasets/{id}/years/{year}.json"] = year == "2022"
                ? "{ not json"u8.ToArray()
                : ObservationFiles.Year(id, year, Enumerable.Range(0, Uats).Select(p =>
                {
                    var (v, flag) = value(p, int.Parse(year, CultureInfo.InvariantCulture));
                    return new Observation(indicator, Uat(p), year, v, flag);
                }));
        }

        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["schemaVersion"] = ContractVersion.Current,
            ["datasetId"] = id,
            ["version"] = "v1",
            ["parts"] = years.Select(y => new { year = y, path = $"datasets/{id}/years/{y}.json", observationCount = Uats, hash = "00000000" }),
            ["coverage"] = new Dictionary<string, object> { [indicator] = new Dictionary<string, List<string>> { ["lau"] = [.. years.Where(y => y != "2022")] } },
        });
        return IndicatorPairsTests.Dataset(id, Indicator(indicator)) with
        {
            GeoLevels = [GeoLevels.Lau],
            CountryCode = "XF",
            ObservationsPath = path,
            Category = id,
            Flags = [new ObservationFlag("unmapped", "none mapped", 1, null, true)],
        };
    }

    /// <summary>Fictland: 5 provinces of 8 municipalities each.</summary>
    private static GeographyReference Geography()
    {
        var entities = new List<GeoEntity> { new("XF", "XF", GeoLevels.Country, "Fictland", null, RomanianCodes.Of()) };
        entities.AddRange(Enumerable.Range(0, 5).Select(g => new GeoEntity($"XF{g}", "XF", GeoLevels.Nuts3, $"Province {g}", "XF", RomanianCodes.Of())));
        entities.AddRange(Enumerable.Range(0, Uats).Select(p => new GeoEntity(Uat(p), "XF", GeoLevels.Lau, $"Town {p.ToString(CultureInfo.InvariantCulture)}", $"XF{p / 8}", RomanianCodes.Of())));
        return new GeographyReference("XF", "Fictland register 2026", "test://XF", entities);
    }

    private sealed class Pack(LinkPairRules? rules = null) : ICountryPack
    {
        public string Code => "XF";

        public LinkPairRules LinkPairRules { get; } = rules ?? LinkPairRules.None;

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => "Fictland";

        public string Adjective => "Fictlandic";

        public string SpecsFolder => "Countries/XF/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<CategoryInfo> Categories => [];

        public IReadOnlyList<LinkControlRef> LinkControls { get; } =
        [
            new("size", null, new IndicatorRef("density", "density")),
            new("wealth", GeoLevels.Lau, new IndicatorRef("wealth", "revenue_per_capita")),
        ];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => Task.FromResult(Geography());

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) =>
            [new(GeoLevels.Country, "Country", false), new(GeoLevels.Nuts3, "Province", false), new(GeoLevels.Lau, "Town", false)];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
