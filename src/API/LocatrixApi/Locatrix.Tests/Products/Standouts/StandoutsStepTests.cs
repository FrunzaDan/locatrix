using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Standouts;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Products.Links;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Standouts;

/// <summary>
/// The stand-outs step (ADR-0087) over a small published store: the latest period with enough places, totals and
/// sensitive indicators never fitted, the controls not fitted on themselves nor on their datasets' other indicators,
/// an indicator mostly of one value left out, a place far from its fit listed with the
/// numbers <see cref="StandoutFit"/> gives, every indicator left out counted, an unreadable dataset and a level too
/// small reported, a missing control, credits, an unchanged rerun, and a file that matches its schema.
/// </summary>
public class StandoutsStepTests
{
    private const int Uats = 40;
    private const int Odd = 35;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 11, 0, 0, 0, TimeSpan.Zero);
    private static readonly string LauFile = StandoutsStep.FileOf("XF", GeoLevels.Lau);

    private static string Uat(int p) => $"XF_{p:00}";

    private static double Noise(int seed, int p) => ((p * 7919 + seed * 104729) % 97) / 97.0;

    private static double Size(int p) => p * p + Noise(4, p) * 100;

    private static double Wealth(int p) => p + Noise(5, p) * 20;

    /// <summary>Follows size and wealth, except one place far below.</summary>
    private static double Rate(int p) => p == Odd ? -100 : p + Noise(1, p) * 5;

    [Fact]
    public void The_step_lists_the_places_far_from_their_fit_with_controls_counts_and_credits()
    {
        var (store, step, datasets) = Setup(withWealth: true);

        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<StandoutsArtifact>(store.Files[LauFile], Web)!;
        Assert.Equal(("XF", GeoLevels.Lau, 3.0), (file.CountryCode, file.Level, file.MinAbsZ));
        Assert.Equal(StandoutsStep.MinAbsZ, file.MinAbsZ);
        Assert.Equal(
            [new LinkControl("size", new LinkSide("density", "density", "2025")), new LinkControl("wealth", new LinkSide("wealth", "revenue_per_capita", "2024"))],
            file.Controls);
        // By dataset, then indicator: half (0 in exactly half the places), other, rate (2024: 2025 has too few places); not the
        // total, the sensitive turnout, the controls, the wealth dataset's other indicator, or zeros (0 in 21 of 40 places).
        Assert.Equal([("rates", "half", "2024"), ("rates", "other", "2024"), ("rates", "rate", "2024")], file.Indicators.Select(i => (i.DatasetId, i.IndicatorId, i.Period)));
        Assert.All(file.Indicators, i => Assert.Equal(Uats, i.N));

        // The odd place: its numbers are StandoutFit's, rounded as the record says.
        var all = Enumerable.Range(0, Uats).ToList();
        var fit = StandoutFit.Fit([.. all.Select(Rate)], [[.. all.Select(Size)], [.. all.Select(Wealth)]])!;
        var rate = file.Indicators[2];
        Assert.Equal((StandoutFit.Round(fit.RSquared, 3), StandoutFit.Round(fit.ResidualSd, 2)), (rate.RSquared, rate.ResidualSd));
        var odd = Assert.Single(file.Places, p => p.Id == Uat(Odd));
        var standout = Assert.Single(odd.Standouts, s => s.Indicator == 2);
        Assert.Equal(new Standout(2, 0, StandoutFit.Round(fit.Expected[Odd], 1), StandoutFit.Round(fit.Z[Odd], 2)), standout);
        Assert.True(standout.Z <= -2, $"z {standout.Z}");
        Assert.Equal(file.Places.Select(p => p.Id).Order(StringComparer.Ordinal), file.Places.Select(p => p.Id));
        Assert.All(file.Places.SelectMany(p => p.Standouts), s => Assert.True(Math.Abs(s.Z) >= StandoutsStep.MinAbsZ));

        // Nothing dropped silently: every indicator left out is counted with why.
        var level = Assert.Single(result.Issues, i => i.Code == StandoutsStep.LevelCode && i.Context == "XF/lau");
        Assert.Contains("3 indicators fitted", level.Message, StringComparison.Ordinal);
        Assert.Contains("left out: 2 control, 1 control's dataset, 1 mostly one value, 1 no period with 30+ places, 1 sensitive, 1 sum, 1 unreadable;", level.Message, StringComparison.Ordinal);
        Assert.Equal(["XF/country", "XF/nuts3"], result.Issues.Where(i => i.Code == StandoutsStep.LevelCode && i.Context != "XF/lau").Select(i => i.Context));
        var unreadable = Assert.Single(result.Issues, i => i.Code == StandoutsStep.UnreadableCode);
        Assert.Equal(("broken", IssueSeverity.Warning), (unreadable.Context, unreadable.Severity));
        Assert.Equal((DatasetStatus.Partial, file.Places.Sum(p => p.Standouts.Count)), (result.Status, result.RowsPublished));
        Assert.Equal([LauFile], store.Files.Keys.Where(k => k.StartsWith("standouts/", StringComparison.Ordinal)));
        Assert.Equal([LauFile], step.Files(Geographies()));

        // Credits: the controls' and the fitted indicators' datasets, once each.
        Assert.Equal(["density", "rates", "wealth"], file.Credits!.Contents.Select(c => c.Id));
        Assert.Equal(["eurostat"], file.Credits.Sources.Select(s => s.Id));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.StandoutsFile).Text);
        using var instance = JsonDocument.Parse(store.Files[LauFile]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void A_small_group_is_not_fitted_and_never_stands_out()
    {
        var (store, step, datasets) = Setup(withWealth: true);
        var rates = datasets.Single(d => d.Id == "rates");
        store.Files[rates.ObservationsPath!] = ObservationFiles.Whole("rates", "v2", Enumerable.Range(0, Uats)
            .Select(p => new Observation("rate", Uat(p), "2024", Rate(p), p == Odd ? SmallGroups.Flag : null)));
        var flagged = rates with { Flags = [new ObservationFlag(SmallGroups.Flag, SmallGroups.Label, 1, SmallGroup: true)] };

        step.Run(Geographies(), [.. datasets.Select(d => d.Id == "rates" ? flagged : d)], BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<StandoutsArtifact>(store.Files[LauFile], Web)!;
        Assert.Equal(Uats - 1, Assert.Single(file.Indicators, i => i.IndicatorId == "rate").N);
        Assert.DoesNotContain(file.Places, p => p.Id == Uat(Odd));
    }

    [Fact]
    public void A_link_control_the_pack_leaves_out_of_the_stand_outs_changes_nothing()
    {
        // Relations wave: age is a link control, the stand-outs fit on size and wealth only (StandoutControlIds).
        var (store, step, datasets) = Setup(withWealth: true);
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        var withoutAge = store.Files[LauFile];
        ICountryPack[] packs = [new Pack { WithAge = true }];
        var ageStore = new MemoryStore();
        foreach (var (path, bytes) in store.Files.Where(f => !f.Key.StartsWith("standouts/", StringComparison.Ordinal)))
        {
            ageStore.Files[path] = bytes;
        }

        var ageStep = new StandoutsStep(ageStore, new ArtifactPublisher(ageStore, packs), packs);
        ageStep.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        Assert.Equal(["size", "wealth"], StandoutsStep.ControlsOf(packs[0]).Select(c => c.Id));
        Assert.Equal(withoutAge, ageStore.Files[LauFile]);
        Assert.Equal(3, StandoutsStep.ControlsOf(new Pack { WithAge = true, AllControls = true }).Count);
    }

    [Fact]
    public void An_indicator_of_where_a_place_lies_is_not_fitted_and_changes_the_fingerprint()
    {
        var (store, step, datasets) = Setup(withWealth: true);
        ICountryPack[] packs = [new Pack { PositionIndicators = [new("rates", "rate")] }];
        var withPosition = new StandoutsStep(store, new ArtifactPublisher(store, packs), packs);

        withPosition.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<StandoutsArtifact>(store.Files[LauFile], Web)!;
        Assert.DoesNotContain(file.Indicators, i => i.IndicatorId == "rate");
        Assert.Contains(file.Indicators, i => i.IndicatorId == "other");
        var none = new Dictionary<string, string>();
        Assert.NotEqual(step.Fingerprint(none, datasets).Spec, withPosition.Fingerprint(none, datasets).Spec);
    }

    [Fact]
    public void A_level_without_one_of_its_controls_is_not_fitted_and_says_so()
    {
        var (store, step, datasets) = Setup(withWealth: false);

        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var missing = Assert.Single(result.Issues, i => i.Code == StandoutsStep.ControlMissingCode);
        Assert.Equal(("XF/lau", IssueSeverity.Warning), (missing.Context, missing.Severity));
        Assert.Contains("'wealth'", missing.Message, StringComparison.Ordinal);
        var file = JsonSerializer.Deserialize<StandoutsArtifact>(store.Files[LauFile], Web)!;
        Assert.Equal(["size"], file.Controls.Select(c => c.Id));
        Assert.Empty(file.Indicators);
        Assert.Empty(file.Places);
    }

    [Fact]
    public void An_unchanged_rerun_leaves_the_file_as_it_was_and_the_fingerprint_names_every_dataset()
    {
        var (store, step, datasets) = Setup(withWealth: true);
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        var bytes = store.Files[LauFile];

        step.Run(Geographies(), datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);

        Assert.Same(bytes, store.Files[LauFile]);
        var parts = step.Fingerprint(new Dictionary<string, string> { ["XF"] = "geo" }, datasets);
        Assert.Equal(StepCode.HashOf(typeof(StandoutsStep)), parts.Code);
        Assert.Equal("XF=geo", parts.Geography);
        Assert.Equal(datasets.Select(d => d.Id).Order(StringComparer.Ordinal), parts.Datasets!.Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Sensitive_indicators_and_the_links_steps_refusals_are_never_fitted()
    {
        var indicator = IndicatorPairsTests.Indicator("x");

        Assert.Null(StandoutsStep.NotFitted(indicator, [indicator]));
        Assert.Equal("sensitive", StandoutsStep.NotFitted(indicator with { Sensitivity = IndicatorSensitivity.Civic }, [indicator]));
        Assert.Equal("sensitive", StandoutsStep.NotFitted(indicator with { Sensitivity = IndicatorSensitivity.Identity }, [indicator]));
        Assert.Equal("sensitive", StandoutsStep.NotFitted(indicator with { Sensitivity = IndicatorSensitivity.Justice }, [indicator]));
        Assert.Equal("sum", StandoutsStep.NotFitted(indicator with { Aggregation = Aggregation.Sum }, [indicator]));
        Assert.Equal("modelled", StandoutsStep.NotFitted(indicator with { Kind = IndicatorKind.Modelled }, [indicator]));
    }

    private static Dictionary<string, GeographyReference> Geographies() => new() { ["XF"] = Geography() };

    private static (MemoryStore Store, StandoutsStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup(bool withWealth)
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new StandoutsStep(store, new ArtifactPublisher(store, packs), packs);
        var all = Enumerable.Range(0, Uats).ToList();
        var datasets = new List<DatasetInfo>
        {
            Publish(store, "rates",
                [Indicator("rate"), Indicator("other"), Indicator("total") with { Aggregation = Aggregation.Sum }, Indicator("sparse"), Indicator("zeros"), Indicator("half")],
                all.Select(p => ("rate", p, "2024", Rate(p))).Concat(all.Take(10).Select(p => ("rate", p, "2025", 1.0)))
                    .Concat(all.Select(p => ("other", p, "2024", 100 - p + Noise(7, p) * 40)))
                    .Concat(all.Select(p => ("total", p, "2024", p * 1000.0))).Concat(all.Take(20).Select(p => ("sparse", p, "2024", (double)p)))
                    .Concat(all.Select(p => ("zeros", p, "2024", p < 21 ? 0.0 : p)))
                    .Concat(all.Select(p => ("half", p, "2024", p < 20 ? 0.0 : p)))),
            Publish(store, "votes", [Indicator("turnout") with { Sensitivity = IndicatorSensitivity.Civic }], all.Select(p => ("turnout", p, "2024", p == 3 ? 500 : p * 0.5))),
            Publish(store, "density", [Indicator("density")], all.Select(p => ("density", p, "2025", Size(p)))),
            Publish(store, "wealth", [Indicator("revenue_per_capita"), Indicator("other_revenue_per_capita")],
                (withWealth ? all.Select(p => ("revenue_per_capita", p, "2024", Wealth(p))) : all.Take(5).Select(p => ("revenue_per_capita", p, "2024", Wealth(p))))
                    .Concat(all.Select(p => ("other_revenue_per_capita", p, "2024", p == 9 ? 500 : Wealth(p) / 2)))),
            IndicatorPairsTests.Dataset("broken", Indicator("rate_b")) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF" },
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

        public IReadOnlyList<LinkFamilyMember> PositionIndicators { get; init; } = [];

        /// <summary>A third link control, age, on the rates' "other" indicator (which stays fitted: not a stand-outs control).</summary>
        public bool WithAge { get; init; }

        /// <summary>No <see cref="StandoutControlIds"/>: the stand-outs use every link control.</summary>
        public bool AllControls { get; init; }

        public IReadOnlyList<LinkControlRef> LinkControls =>
        [
            new("size", null, new IndicatorRef("density", "density")),
            new("wealth", GeoLevels.Lau, new IndicatorRef("wealth", "revenue_per_capita")),
            .. WithAge ? [new LinkControlRef("age", null, new IndicatorRef("rates", "other"))] : Array.Empty<LinkControlRef>(),
        ];

        public IReadOnlySet<string>? StandoutControlIds => WithAge && !AllControls ? new HashSet<string>(["size", "wealth"], StringComparer.Ordinal) : null;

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
