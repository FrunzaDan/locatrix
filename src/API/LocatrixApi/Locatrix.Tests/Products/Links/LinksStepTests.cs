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
    private static readonly string[] Columns = ["indicator", "geo", "period", "value"];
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

        // Only the newest yearly part was read: the 2023 part is not even valid JSON.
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

        // Only the parts of the years read: the 2022 part is not valid JSON and was not touched.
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

    private static (MemoryStore Store, LinksStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new LinksStep(store, new ArtifactPublisher(store, packs), packs, [], LinkScanOptions.Default);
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
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            datasetId = id,
            version = "v1",
            columns = Columns,
            rows = rows.Select(r => new object[] { r.Indicator, Uat(r.Place), r.Period, r.Value }),
        });
        return IndicatorPairsTests.Dataset(id, indicators) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF", ObservationsPath = path, Category = id };
    }

    /// <summary>A dataset in yearly parts whose 2023 part is broken: the step must read only the 2024 part.</summary>
    private static DatasetInfo PublishSplit(MemoryStore store, string id, IndicatorDefinition indicator, IEnumerable<(int Place, string Period, double Value)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        store.Files[$"datasets/{id}/years/2023.json"] = "{ not json"u8.ToArray();
        store.Files[$"datasets/{id}/years/2024.json"] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            datasetId = id,
            year = "2024",
            columns = Columns,
            rows = rows.Select(r => new object[] { indicator.Id, Uat(r.Place), r.Period, r.Value }),
        });
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["datasetId"] = id,
            ["version"] = "v1",
            ["columns"] = Columns,
            ["parts"] = new[]
            {
                new { year = "2023", path = $"datasets/{id}/years/2023.json", observationCount = 40, hash = "00000000" },
                new { year = "2024", path = $"datasets/{id}/years/2024.json", observationCount = 40, hash = "00000000" },
            },
            ["coverage"] = new Dictionary<string, object> { [indicator.Id] = new Dictionary<string, string[]> { ["lau"] = ["2023", "2024"] } },
        });
        return IndicatorPairsTests.Dataset(id, indicator) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF", ObservationsPath = path, Category = id };
    }

    /// <summary>
    /// A dataset in yearly parts with a flag column, one part per year from <paramref name="first"/> to
    /// <paramref name="last"/>; the 2022 part is broken (the change test must not read it). "unmapped" is a coverage gap.
    /// </summary>
    private static DatasetInfo PublishYears(MemoryStore store, string id, string indicator, int first, int last, Func<int, int, (double Value, string? Flag)> value)
    {
        var path = $"datasets/{id}/observations.json";
        string[] columns = ["indicator", "geo", "period", "value", "flag"];
        var years = Enumerable.Range(first, last - first + 1).Select(y => y.ToString(CultureInfo.InvariantCulture)).ToList();
        foreach (var year in years)
        {
            store.Files[$"datasets/{id}/years/{year}.json"] = year == "2022"
                ? "{ not json"u8.ToArray()
                : JsonSerializer.SerializeToUtf8Bytes(new
                {
                    datasetId = id,
                    year,
                    columns,
                    rows = Enumerable.Range(0, Uats).Select(p => value(p, int.Parse(year, CultureInfo.InvariantCulture)) is var (v, flag)
                        ? new object?[] { indicator, Uat(p), year, v, flag }
                        : null),
                });
        }

        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["datasetId"] = id,
            ["version"] = "v1",
            ["columns"] = columns,
            ["parts"] = years.Select(y => new { year = y, path = $"datasets/{id}/years/{y}.json", observationCount = Uats, hash = "00000000" }),
            ["coverage"] = new Dictionary<string, object> { [indicator] = new Dictionary<string, List<string>> { ["lau"] = years } },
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

    private sealed class Pack : ICountryPack
    {
        public string Code => "XF";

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
