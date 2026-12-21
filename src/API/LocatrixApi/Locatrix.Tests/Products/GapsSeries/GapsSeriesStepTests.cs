using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.GapsSeries;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Products.Links;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.GapsSeries;

/// <summary>
/// The Gaps series step over a small published store: a dataset published per year gets one file per level with enough
/// places, every period of its manifest's coverage (one with no value at the level's places too), coverage gaps left out
/// and counted, a series break named, sensitive and categorical indicators left out; a one-file dataset is not listed;
/// an unreadable one is a warning; the index names each file's dataset version and hash; an unchanged rerun rewrites
/// nothing; the files match their schemas.
/// </summary>
public partial class GapsSeriesStepTests
{
    private const int Uats = 12;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 14, 0, 0, 0, TimeSpan.Zero);

    private static string Uat(int p) => $"XF_{p:00}";

    [Fact]
    public void A_dataset_published_per_year_gets_its_measures_per_level_and_period()
    {
        var (store, step, datasets) = Setup();

        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var index = JsonSerializer.Deserialize<GapsSeriesIndex>(store.Files[GapsSeriesStep.IndexOf("XF")], Web)!;
        var entry = Assert.Single(index.Files);
        Assert.Equal(("yearly", "20261214-0a1b2c3d", GeoLevels.Lau, GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "yearly"), 1),
            (entry.DatasetId, entry.DatasetVersion, entry.Level, entry.Path, entry.Indicators));
        Assert.Equal(Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(store.Files[entry.Path]))[..8], entry.Hash);

        var file = JsonSerializer.Deserialize<GapsSeriesArtifact>(store.Files[entry.Path], Web)!;
        var rate = Assert.Single(file.Indicators); // not the sensitive turnout nor the categorical party
        Assert.Equal("rate", rate.IndicatorId);
        Assert.Equal(["2023", "2024", "2025"], rate.Periods.Select(p => p.Period));
        // 2023: listed by the manifest for the level, but no value at its places (a former id only).
        Assert.Equal(new GapsPeriod("2023", 0), rate.Periods[0]);
        // 2024: every place, 1..12.
        var expected2024 = GapsMeasures.Summarise("2024", [.. Enumerable.Range(0, Uats).Select(p => (Uat(p), p + 1.0))]);
        Assert.Equal(expected2024, rate.Periods[1]);
        Assert.Equal(6.5, rate.Periods[1].Mean);
        // 2025: two coverage gaps left out, a break flag named, a value below 0 counted.
        var period2025 = rate.Periods[2];
        Assert.Equal((10, 1, "b"), (period2025.N, period2025.Negatives, period2025.BreakFlag));
        Assert.Null(period2025.Gini);
        Assert.Equal(2, rate.GapPlaces);
        Assert.Equal(["g"], rate.GapFlags!);
        Assert.Equal("eurostat", Assert.Single(file.Credits!.Sources).Id);

        Assert.Equal(DatasetStatus.Partial, result.Status);
        Assert.Contains(result.Issues, i => i.Code == GapsSeriesStep.UnreadableCode && i.Message.StartsWith("broken", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == GapsSeriesStep.SummaryCode && i.Message.Contains("1 published as one file left out", StringComparison.Ordinal));
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("gaps/", StringComparison.Ordinal) && k.Contains("onefile", StringComparison.Ordinal));
        Assert.Equal([GapsSeriesStep.IndexOf("XF"), entry.Path], step.AllFiles(Geographies()));
    }

    [Fact]
    public void An_unchanged_rerun_rewrites_nothing_and_a_dataset_gone_loses_its_file()
    {
        var (store, step, datasets) = Setup();
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        store.Writes.Clear();

        step.Run(Geographies(), datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);
        Assert.Empty(store.Writes);

        step.Run(Geographies(), [.. datasets.Where(d => d.Id != "yearly")], BuildTime, TestContext.Current.CancellationToken);
        Assert.False(store.Files.ContainsKey(GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "yearly")));
        Assert.Empty(JsonSerializer.Deserialize<GapsSeriesIndex>(store.Files[GapsSeriesStep.IndexOf("XF")], Web)!.Files);
    }

    [Fact]
    public void A_rate_is_also_weighted_by_the_population_of_its_year()
    {
        var (store, step, datasets) = Setup();
        var all = Enumerable.Range(0, Uats).ToList();
        var population = PublishYearly(store, "pop", [Indicator("population") with { Unit = "persons", Aggregation = Aggregation.Sum, Concept = IndicatorConcept.PopulationDomicile }], new()
        {
            // 2024: town p has 100 × (p + 1) people, town 11 a coverage gap; 2025: 1,000 each, town 3 none.
            ["2024"] = [.. all.Select(p => new object[] { "population", Uat(p), "2024", 100.0 * (p + 1), p == 11 ? "g" : null! })],
            ["2025"] = [.. all.Where(p => p != 3).Select(p => new object[] { "population", Uat(p), "2025", 1000.0, null! })],
        }, new() { ["population"] = new() { [GeoLevels.Lau] = ["2024", "2025"] } }) with
        {
            Periods = ["2024", "2025"],
            Flags = [new ObservationFlag("g", "none mapped", 1, CoverageGap: true)],
        };
        var rated = datasets.Select(d => d.Id == "yearly" ? d with { Indicators = [.. d.Indicators.Select(i => i.Id == "rate" ? i with { Unit = "% of people" } : i)] } : d);

        step.Run(Geographies(), [.. rated, population], BuildTime, TestContext.Current.CancellationToken);

        var path = GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "yearly");
        var file = JsonSerializer.Deserialize<GapsSeriesArtifact>(store.Files[path], Web)!;
        Assert.Equal(new GapsPopulation("pop", "20261214-0a1b2c3d", "population"), Assert.Single(file.Populations!));
        var rate = Assert.Single(file.Indicators);
        // 2023: no population of its year, nothing weighted.
        Assert.Null(rate.Periods[0].Weighted);
        // 2024: town 11's population is a coverage gap: 11 towns counted, Σ k² ÷ Σ k over k = 1..11.
        var w2024 = rate.Periods[1].Weighted!;
        Assert.Equal((0, "2024", 11, 1), (w2024.Population, w2024.PopulationPeriod, w2024.N, w2024.WithoutWeight));
        Assert.Equal(506.0 / 66, w2024.Mean!.Value, 12);
        Assert.NotNull(w2024.Gini);
        // 2025: two rate values are coverage gaps, town 3 has no population, one value is below 0: no CV, no Gini.
        var w2025 = rate.Periods[2].Weighted!;
        Assert.Equal((9, 1), (w2025.N, w2025.WithoutWeight));
        Assert.Null(w2025.Cv);
        Assert.Null(w2025.Gini);
        Assert.Equal(2, rate.WithoutWeight);

        // The population itself is not a rate: its own file weights nothing.
        var own = JsonSerializer.Deserialize<GapsSeriesArtifact>(store.Files[GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "pop")], Web)!;
        Assert.Null(own.Populations);
        Assert.All(own.Indicators, i => Assert.Null(i.WithoutWeight));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.GapsSeriesSchemaFile).Text);
        using var instance = JsonDocument.Parse(store.Files[path]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void The_files_match_their_schemas()
    {
        var (store, step, datasets) = Setup();
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        foreach (var (path, schemaFile) in new[]
        {
            (GapsSeriesStep.IndexOf("XF"), ArtifactSchemas.GapsSeriesIndexFile),
            (GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "yearly"), ArtifactSchemas.GapsSeriesSchemaFile),
        })
        {
            Assert.Equal(schemaFile, PublishedArtifactTests.SchemaFor(path));
            using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == schemaFile).Text);
            using var instance = JsonDocument.Parse(store.Files[path]);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
        }
    }

    private static Dictionary<string, GeographyReference> Geographies() => new() { ["XF"] = Geography() };

    private static (MemoryStore Store, GapsSeriesStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new GapsSeriesStep(store, new ArtifactPublisher(store, packs), packs);
        var all = Enumerable.Range(0, Uats).ToList();
        var flags = new[] { new ObservationFlag("g", "none mapped", 2, CoverageGap: true), new ObservationFlag("b", "break in series", 1, SeriesBreak: true) };
        IndicatorDefinition[] indicators =
        [
            Indicator("rate"),
            Indicator("turnout") with { Sensitivity = IndicatorSensitivity.Civic },
            Indicator("party") with { Categories = [new ValueCategory(1, "A", null)] },
        ];
        var yearly = PublishYearly(store, "yearly", indicators, new()
        {
            ["2023"] = [["rate", "XF_OLD", "2023", 3.0]],
            ["2024"] = [.. all.Select(p => new object[] { "rate", Uat(p), "2024", p + 1.0 }),
                .. all.Select(p => new object[] { "turnout", Uat(p), "2024", 50.0 }),
                .. all.Select(p => new object[] { "party", Uat(p), "2024", 1.0 })],
            ["2025"] = [.. all.Select(p => p switch
            {
                0 or 1 => new object[] { "rate", Uat(p), "2025", 0.0, "g" },
                2 => new object[] { "rate", Uat(p), "2025", -4.0, "b" },
                _ => new object[] { "rate", Uat(p), "2025", p * 2.0, null! },
            })],
        }, new() { ["rate"] = new() { [GeoLevels.Lau] = ["2023", "2024", "2025"] } }) with
        { Flags = flags };
        var oneFile = IndicatorPairsTests.Dataset("onefile", Indicator("rate")) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF" };
        store.Files[oneFile.ObservationsPath] = ObservationFiles.Whole("onefile", "v1", all.Select(p => new Observation("rate", Uat(p), "2024", p)));
        var broken = IndicatorPairsTests.Dataset("broken", Indicator("rate")) with { GeoLevels = [GeoLevels.Lau], CountryCode = "XF" };
        return (store, step, [yearly, oneFile, broken]);
    }

    private static IndicatorDefinition Indicator(string id) => IndicatorPairsTests.Indicator(id);

    private static DatasetInfo PublishYearly(
        MemoryStore store, string id, IndicatorDefinition[] indicators, Dictionary<string, object[][]> years, Dictionary<string, Dictionary<string, string[]>> coverage)
    {
        var path = $"datasets/{id}/observations.json";
        string[] columns = ["indicator", "geo", "period", "value", "flag"];
        foreach (var (year, rows) in years)
        {
            store.Files[$"datasets/{id}/years/{year}.json"] = ObservationFiles.Year(id, year,
                rows.Select(r => new Observation((string)r[0], (string)r[1], (string)r[2], (double)r[3], r.Length > 4 ? (string?)r[4] : null)));
        }

        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            schemaVersion = 5,
            datasetId = id,
            version = "20261214-0a1b2c3d",
            columns,
            parts = years.Keys.Select(y => new { year = y, path = $"datasets/{id}/years/{y}.json", observationCount = years[y].Length, hash = "00000000" }),
            coverage,
        });
        return IndicatorPairsTests.Dataset(id, indicators) with
        {
            GeoLevels = [GeoLevels.Lau, GeoLevels.Nuts3],
            CountryCode = "XF",
            ObservationsPath = path,
            Version = "20261214-0a1b2c3d",
        };
    }

    /// <summary>Fictland: 2 provinces (too few for fifths) of 6 municipalities each.</summary>
    private static GeographyReference Geography()
    {
        var entities = new List<GeoEntity> { new("XF", "XF", GeoLevels.Country, "Fictland", null, RomanianCodes.Of()) };
        entities.AddRange(Enumerable.Range(0, 2).Select(g => new GeoEntity($"XF{g}", "XF", GeoLevels.Nuts3, $"Province {g}", "XF", RomanianCodes.Of())));
        entities.AddRange(Enumerable.Range(0, Uats).Select(p => new GeoEntity(Uat(p), "XF", GeoLevels.Lau, $"Town {p.ToString(CultureInfo.InvariantCulture)}", $"XF{p / 6}", RomanianCodes.Of())));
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

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => Task.FromResult(Geography());

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) =>
            [new(GeoLevels.Country, "Country", false), new(GeoLevels.Nuts3, "Province", false), new(GeoLevels.Lau, "Town", false)];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public List<string> Writes { get; } = [];

        /// <summary>Every file read, from any thread.</summary>
        public System.Collections.Concurrent.ConcurrentQueue<string> Reads { get; } = [];

        /// <summary>A write of this path throws, as a run killed there.</summary>
        public string? KilledAt { get; set; }

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath)
        {
            Reads.Enqueue(relativePath);
            return Files.GetValueOrDefault(relativePath);
        }

        public void Write(string relativePath, byte[] bytes)
        {
            if (relativePath == KilledAt)
            {
                throw new IOException("killed");
            }

            Files[relativePath] = bytes;
            Writes.Add(relativePath);
        }

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/'))];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
