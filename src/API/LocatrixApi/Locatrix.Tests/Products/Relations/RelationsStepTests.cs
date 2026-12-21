using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Products.Relations;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Products.Links;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Relations;

/// <summary>
/// The relations step (ADR-0090) over a small published store: the links step's tested set (totals and a failed dataset
/// left out, sensitive ones and the controls in), values in place order rounded to the indicator's decimals, the earlier
/// period rule, families, ratio inputs and the per-inhabitant flag, population, register ratio and parents, an unreadable
/// dataset reported, credits, an unchanged rerun, and a file that matches its schema.
/// </summary>
public class RelationsStepTests
{
    private const int Uats = 40;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 17, 0, 0, 0, TimeSpan.Zero);
    private static readonly string LauFile = RelationsStep.FileOf("XF", GeoLevels.Lau);
    private static readonly string ContextFile = RelationsContextFiles.ContextOf("XF", GeoLevels.Lau);
    private static readonly List<int> All = [.. Enumerable.Range(0, Uats)];

    private static string Uat(int p) => $"XF_{p:00}";

    [Fact]
    public void The_file_lists_every_tested_indicator_and_control_in_place_order_with_its_flags()
    {
        var (store, step, datasets) = Setup();

        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<RelationsArtifact>(store.Files[LauFile], Web)!;
        Assert.Equal(("XF", GeoLevels.Lau), (file.CountryCode, file.Level));
        Assert.Equal(All.Select(Uat), file.Places);
        // The relations file, its context and one file per indicator with an earlier period, all of them looked for by a kept step.
        Assert.Equal([LauFile, ContextFile, "relations/XF/lau/rates.other.json", "relations/XF/lau/rates.rate.json"], step.Files(Geographies()));
        Assert.Equal(step.Files(Geographies()).Order(StringComparer.Ordinal),
            store.Files.Keys.Where(k => k.StartsWith("relations/", StringComparison.Ordinal)).Order(StringComparer.Ordinal));

        // By dataset, then indicator: not the total, not the failed dataset, not the unreadable one; the sensitive turnout
        // and the three controls in.
        Assert.Equal(
            [("ageing", "ageing_index"), ("density", "density"), ("rates", "other"), ("rates", "rate"), ("ratios", "per_capita"), ("ratios", "share"),
             ("votes", "turnout"), ("wealth", "revenue_per_capita")],
            file.Indicators.Select(i => (i.DatasetId, i.IndicatorId)));
        Assert.Equal(
            [new LinkControl("size", new LinkSide("density", "density", "2025")), new LinkControl("wealth", new LinkSide("wealth", "revenue_per_capita", "2024")),
             new LinkControl("age", new LinkSide("ageing", "ageing_index", "2024"))],
            file.Controls);

        // Values in place order, rounded to the indicator's decimals (2); the latest period with 30+ places (2025 has 10).
        var rate = file.Indicators.Single(i => i.IndicatorId == "rate");
        Assert.Equal(("2024", Uats, "rates"), (rate.Period, rate.N, rate.Category));
        Assert.Equal(All.Select(p => (double?)Math.Round(p + 0.12345, 2, MidpointRounding.AwayFromZero)), rate.Values);
        // Earlier: 2019 (5 years) is not published, 2020 (4) has 20 places, 2018 (6) has all: 2018.
        Assert.Equal("2018", rate.EarlierPeriod);
        Assert.Equal(All.Select(p => (double?)Math.Round(p * 2 + 0.4567, 2, MidpointRounding.AwayFromZero)), rate.EarlierValues);
        // Two equally close (2020 and 2018): the more recent.
        Assert.Equal("2020", file.Indicators.Single(i => i.IndicatorId == "other").EarlierPeriod);
        // Not a plain year: no earlier period.
        var turnout = file.Indicators.Single(i => i.IndicatorId == "turnout");
        Assert.Equal(("2024-11", IndicatorSensitivity.Civic, null), (turnout.Period, turnout.Sensitivity, turnout.EarlierPeriod));
        Assert.Null(turnout.EarlierValues);
        // A missing value stays null where it is.
        var density = file.Indicators.Single(i => i.IndicatorId == "density");
        Assert.Null(density.Values[7]);
        Assert.Equal(Uats - 1, density.N);

        // Flags: families from the pack, inputs and per inhabitant from the ratio specs.
        Assert.Equal(["age-structure"], file.Indicators.Single(i => i.IndicatorId == "ageing_index").Families);
        Assert.All(file.Indicators.Where(i => i.IndicatorId != "ageing_index"), i => Assert.Null(i.Families));
        var perCapita = file.Indicators.Single(i => i.IndicatorId == "per_capita");
        Assert.True(perCapita.PerInhabitant);
        Assert.Equal(["doctors/n"], perCapita.Inputs);
        var share = file.Indicators.Single(i => i.IndicatorId == "share");
        Assert.False(share.PerInhabitant);
        Assert.Equal(["budget/a", "budget/b"], share.Inputs);
        Assert.Equal(["per_capita"], file.Indicators.Where(i => i.PerInhabitant).Select(i => i.IndicatorId));

        // Places: parents (provinces of 8), the population at its latest year, register ÷ census at 2021.
        Assert.Equal(All.Select(p => $"XF{p / 8}"), file.Parents!);
        Assert.Equal(new LinkSide("population", "people", "2024"), file.PopulationIndicator);
        Assert.Equal(All.Select(p => (double?)(1000 + p)), file.Population);
        Assert.Equal(All.Select(p => p == 3 ? null : (double?)Math.Round((900.0 + p) / 600, 3, MidpointRounding.AwayFromZero)), file.RegisterRatio!);

        // Reported: the level line with its counts, the unreadable dataset, the small levels.
        var level = Assert.Single(result.Issues, i => i.Code == RelationsStep.LevelCode && i.Context == "XF/lau");
        Assert.Contains("8 indicators over 40 places (1 sensitive, 1 per inhabitant, 2 with ratio inputs, 1 in a same-measure family, 2 with an earlier period", level.Message, StringComparison.Ordinal);
        Assert.Contains("left out: 3 sum, 1 unreadable;", level.Message, StringComparison.Ordinal);
        Assert.Contains("register ratio 39 places; parents nuts3;", level.Message, StringComparison.Ordinal);
        var unreadable = Assert.Single(result.Issues, i => i.Code == RelationsStep.UnreadableCode);
        Assert.Equal(("broken", IssueSeverity.Warning), (unreadable.Context, unreadable.Severity));
        Assert.Equal((DatasetStatus.Partial, file.Indicators.Count), (result.Status, result.RowsPublished));

        // Credits: every dataset whose values are in the file, once each.
        Assert.Equal(["ageing", "census", "density", "population", "rates", "ratios", "votes", "wealth"], file.Credits!.Contents.Select(c => c.Id));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.RelationsFile).Text);
        using var instance = JsonDocument.Parse(store.Files[LauFile]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void An_unchanged_rerun_leaves_the_file_as_it_was_and_the_fingerprint_names_every_dataset()
    {
        var (store, step, datasets) = Setup();
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        var written = store.Files.ToDictionary(StringComparer.Ordinal);

        step.Run(Geographies(), datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);

        Assert.All(step.Files(Geographies()), path => Assert.Same(written[path], store.Files[path]));
        var parts = step.Fingerprint(new Dictionary<string, string> { ["XF"] = "geo" }, datasets);
        Assert.Equal(StepCode.HashOf(typeof(RelationsStep)), parts.Code);
        Assert.Equal(datasets.Select(d => d.Id).Order(StringComparer.Ordinal), parts.Datasets!.Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void The_context_and_earlier_files_hold_the_relations_files_own_numbers()
    {
        var (store, step, datasets) = Setup();

        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<RelationsArtifact>(store.Files[LauFile], Web)!;
        var context = JsonSerializer.Deserialize<RelationsContextArtifact>(store.Files[ContextFile], Web)!;
        Assert.Equal((file.SchemaVersion, file.CountryCode, file.Level), (context.SchemaVersion, context.CountryCode, context.Level));
        Assert.Equal(file.Places, context.Places);
        Assert.Equal(file.Parents!, context.Parents!);
        Assert.Equal(file.Population, context.Population);
        Assert.Equal(file.PopulationIndicator, context.PopulationIndicator);
        Assert.Equal(file.RegisterRatio!, context.RegisterRatio!);
        Assert.Equal(file.Controls, context.Controls.Select(c => new LinkControl(c.Id, c.Indicator)));
        Assert.All(context.Controls, c => Assert.Equal(file.Indicators.Single(i => i.IndicatorId == c.Indicator.IndicatorId).Values, c.Values));
        // A missing control value stays missing, in place order.
        Assert.Null(context.Controls.Single(c => c.Id == "size").Values[7]);

        Assert.Equal(file.Indicators.Count, context.Indicators.Count);
        foreach (var (whole, small) in file.Indicators.Zip(context.Indicators))
        {
            Assert.Equal((whole.DatasetId, whole.IndicatorId, whole.Period, whole.PerInhabitant), (small.DatasetId, small.IndicatorId, small.Period, small.PerInhabitant));
            Assert.Equal(whole.Families, small.Families);
            Assert.Equal(whole.Inputs, small.Inputs);
            Assert.Equal(whole.EarlierPeriod, small.Earlier?.Period);
            if (small.Earlier is { } pointer)
            {
                var earlier = JsonSerializer.Deserialize<RelationsEarlierArtifact>(store.Files[pointer.Path], Web)!;
                Assert.Equal((whole.DatasetId, whole.IndicatorId, whole.EarlierPeriod), (earlier.DatasetId, earlier.IndicatorId, earlier.Period));
                Assert.Equal(whole.EarlierValues!, earlier.Values);
                Assert.Equal((pointer.Hash, pointer.Hash), (earlier.Hash, RelationsContextFiles.HashOf(earlier, context.Places)));
                Assert.Equal([whole.DatasetId], earlier.Credits!.Contents.Select(c => c.Id));
            }
        }

        // Credits: the datasets whose values each file holds (controls, population and its census), not every tested one.
        Assert.Equal(["ageing", "census", "density", "population", "wealth"], context.Credits!.Contents.Select(c => c.Id));
        Assert.Equal(file.Credits!.Disclaimer, context.Credits.Disclaimer);

        var schemas = ArtifactSchemas.Build();
        foreach (var path in step.Files(Geographies()))
        {
            using var schema = JsonDocument.Parse(schemas.Single(s => s.FileName == PublishedArtifactTests.SchemaFor(path)).Text);
            using var instance = JsonDocument.Parse(store.Files[path]);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
        }
    }

    [Fact]
    public void An_earlier_files_hash_follows_its_content_and_the_place_order_not_the_time_and_a_file_no_longer_named_goes()
    {
        var (store, step, datasets) = Setup();
        const string Stale = "relations/XF/lau/gone.rate.json";
        store.Files[Stale] = [];
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        Assert.DoesNotContain(Stale, store.Files.Keys);
        var before = JsonSerializer.Deserialize<RelationsEarlierArtifact>(store.Files["relations/XF/lau/rates.rate.json"], Web)!;
        IReadOnlyList<string> places = [.. All.Select(Uat)];

        Assert.Equal(before.Hash, RelationsContextFiles.HashOf(before with { GeneratedAt = BuildTime.AddDays(3) }, places));
        Assert.NotEqual(before.Hash, RelationsContextFiles.HashOf(before with { Values = [null, .. before.Values.Skip(1)] }, places));
        Assert.NotEqual(before.Hash, RelationsContextFiles.HashOf(before with { Period = "2017" }, places));
        // The same values for another list of places are another file: they name no place themselves.
        Assert.NotEqual(before.Hash, RelationsContextFiles.HashOf(before, [.. places.Reverse()]));
    }

    [Fact]
    public void Earlier_candidates_go_closest_to_five_years_first_the_more_recent_of_two()
    {
        Assert.Equal(["2019", "2020", "2018", "2021", "2017", "2016", "2015", "2014"], RelationRules.EarlierCandidates("2024"));
        Assert.Empty(RelationRules.EarlierCandidates("2024-Q2"));
        Assert.Empty(RelationRules.EarlierCandidates("2021-2022"));
        double[] full = [.. Enumerable.Repeat(1.0, 30)], short29 = [.. Enumerable.Repeat(1.0, 29), double.NaN];
        Assert.Equal("2017", RelationRules.Earlier("2024", p => p switch { "2017" => full, "2019" or "2020" => short29, _ => null }, 30)?.Period);
        Assert.Null(RelationRules.Earlier("2024", p => p == "2013" ? full : null, 30));
    }

    [Fact]
    public void Register_ratio_and_rounding_follow_the_record()
    {
        Assert.Equal([1.333, null, null, 2.0], RelationRules.RegisterRatio([4, 1, double.NaN, 2], [3, 0, 5, 1])!);
        Assert.Null(RelationRules.RegisterRatio([1], [double.NaN]));
        Assert.Null(RelationRules.RegisterRatio(null, [1]));
        Assert.Equal([0.1, -2.5, null], RelationRules.Rounded([0.125, -2.45, double.NaN], 1));
        Assert.Equal([0.13, -2.45], RelationRules.Rounded([0.125, -2.45], 2));
        Assert.Equal([3.0], RelationRules.Rounded([2.5], 0));
    }

    [Fact]
    public void Ratio_facts_mark_a_population_denominator_per_inhabitant_and_leave_it_out_of_the_inputs()
    {
        var facts = RelationRules.RatioFactsOf([RatioSpec()], CatalogOf());

        Assert.Equal(["doctors/n"], facts[("ratios", "per_capita")].Inputs);
        Assert.True(facts[("ratios", "per_capita")].PerInhabitant);
        Assert.Equal(["budget/a", "budget/b"], facts[("ratios", "share")].Inputs);
        Assert.False(facts[("ratios", "share")].PerInhabitant);
        // Per km²: the area is left out of the inputs, but it is not per inhabitant.
        Assert.Equal(["doctors/n"], facts[("ratios", "per_km2")].Inputs);
        Assert.False(facts[("ratios", "per_km2")].PerInhabitant);
        // A sum of population lines is not one population indicator: kept as inputs, not per inhabitant.
        Assert.Equal(["doctors/n", "population/men", "population/women"], facts[("ratios", "per_sum")].Inputs);
        Assert.False(facts[("ratios", "per_sum")].PerInhabitant);
    }

    private static Dictionary<string, GeographyReference> Geographies() => new() { ["XF"] = Geography() };

    private static RatioDatasetSpec RatioSpec()
    {
        RatioDefinition Ratio(string id, InputIndicator numerator, InputIndicator denominator) =>
            new(IndicatorPairsTests.Indicator(id), new RatioOperand(numerator), new RatioOperand(denominator), 1000, p => p, "same period");
        return new RatioDatasetSpec("ratios", "Ratios", "", "ratios", [], TemporalResolution.Annual, "yearly",
        [
            Ratio("per_capita", new("doctors", "n"), new("population", "people")),
            Ratio("share", new("budget", "a"), new("budget", "b")),
            Ratio("per_km2", new("doctors", "n"), new("area", "km2")),
            Ratio("per_sum", new("doctors", "n"), new("population", "men", ["women"])),
        ]);
    }

    private static List<DatasetInfo> CatalogOf() =>
    [
        IndicatorPairsTests.Dataset("population", Sum("people") with { Concept = IndicatorConcept.PopulationDomicile }, Sum("men"), Sum("women")),
        IndicatorPairsTests.Dataset("area", Sum("km2") with { Concept = IndicatorConcept.AreaKm2 }),
    ];

    private static IndicatorDefinition Indicator(string id, int decimals = 1) => IndicatorPairsTests.Indicator(id) with { Decimals = decimals };

    private static IndicatorDefinition Sum(string id) => IndicatorPairsTests.Indicator(id) with { Aggregation = Aggregation.Sum, Decimals = 0 };

    private static (MemoryStore Store, RelationsStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new RelationsStep(store, new ArtifactPublisher(store, packs), packs, [RatioSpec()]);
        IEnumerable<(string, int, string, double)> Years(string indicator, Func<int, int, double> value, params int[] years) =>
            years.SelectMany(y => All.Select(p => (indicator, p, y.ToString(CultureInfo.InvariantCulture), value(p, y))));
        var datasets = new List<DatasetInfo>
        {
            Publish(store, "rates", [Indicator("rate", 2), Indicator("other"), Sum("total")],
                All.Select(p => ("rate", p, "2024", p + 0.12345)).Concat(All.Take(10).Select(p => ("rate", p, "2025", 1.0)))
                    .Concat(All.Take(20).Select(p => ("rate", p, "2020", 0.0))).Concat(All.Select(p => ("rate", p, "2018", p * 2 + 0.4567)))
                    .Concat(Years("other", (p, y) => p + y, 2024, 2020, 2018)).Concat(Years("total", (p, _) => p * 1000, 2024))),
            Publish(store, "votes", [Indicator("turnout") with { Sensitivity = IndicatorSensitivity.Civic }], All.Select(p => ("turnout", p, "2024-11", p * 0.5))),
            Publish(store, "density", [Indicator("density")], All.Where(p => p != 7).Select(p => ("density", p, "2025", p * 3.0))),
            Publish(store, "wealth", [Indicator("revenue_per_capita")], Years("revenue_per_capita", (p, _) => p, 2024)),
            Publish(store, "ageing", [Indicator("ageing_index")], Years("ageing_index", (p, _) => 100 + p, 2024)),
            Publish(store, "ratios", [Indicator("per_capita"), Indicator("share")], Years("per_capita", (p, _) => p, 2024).Concat(Years("share", (p, _) => 40 - p, 2024))),
            Publish(store, "population", [Sum("people") with { Concept = IndicatorConcept.PopulationDomicile }],
                Years("people", (p, y) => y == 2021 ? 900 + p : 1000 + p, 2021, 2024)),
            Publish(store, "census", [Sum("residents") with { Concept = IndicatorConcept.PopulationResident }],
                All.Where(p => p != 3).Select(p => ("residents", p, "2021", 600.0))),
            Publish(store, "failed", [Indicator("x")], Years("x", (p, _) => p, 2024)) with { Status = DatasetStatus.Failed },
            IndicatorPairsTests.Dataset("broken", Indicator("rate_b")) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF" },
        };
        return (store, step, datasets);
    }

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
        entities.AddRange(All.Select(p => new GeoEntity(Uat(p), "XF", GeoLevels.Lau, $"Town {p.ToString(CultureInfo.InvariantCulture)}", $"XF{p / 8}", RomanianCodes.Of())));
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

        public IReadOnlyList<IndicatorRef> PopulationIndicators { get; } = [new("population", "people")];

        public IReadOnlyList<LinkControlRef> LinkControls { get; } =
        [
            new("size", null, new IndicatorRef("density", "density")),
            new("wealth", GeoLevels.Lau, new IndicatorRef("wealth", "revenue_per_capita")),
            new("age", null, new IndicatorRef("ageing", "ageing_index")),
        ];

        public IReadOnlyList<LinkFamily> LinkFamilies { get; } = [new("age-structure", [new("ageing", "ageing_index"), new("census", "share_*")])];

        public RegisterCensusPair RegisterCensus { get; } = new(new("population", "people"), new("census", "residents"), "2021");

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

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith($"{relativeDirectory}/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/', StringComparison.Ordinal))];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
