using System.Globalization;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Clusters;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Clusters;

/// <summary>
/// The clusters step (ADR-0086) over a small published store: a 6 by 6 grid of municipalities and one island, the
/// neighbours and Moran's I of every tested indicator checked against a brute-force recomputation, indicators with
/// missing values, totals left out, a level with too few places skipped, a file that matches its schema, and a rerun
/// that leaves the file alone.
/// </summary>
public class ClustersStepTests
{
    private const int Side = 6;
    private const int Places = (Side * Side) + 1;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 11, 0, 0, 0, TimeSpan.Zero);

    private static string Id(int p) => $"XF_{p:00}";

    [Fact]
    public void The_step_writes_neighbours_and_Morans_I_for_every_tested_indicator_and_reports_the_island()
    {
        var (store, step, datasets) = Setup();

        var result = step.Run(Geographies(), datasets, Boundaries(), BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<ClustersArtifact>(store.Files[ClustersStep.FileOf("XF", GeoLevels.Lau)], Web)!;
        Assert.Equal(("XF", GeoLevels.Lau, "queen", 1), (file.CountryCode, file.Level, file.Contiguity, file.Islands));
        Assert.Equal(Enumerable.Range(0, Places).Select(Id), file.Ids);
        // Grid cell (row 2, column 3) has eight neighbours; the corner cell 0 three; the island none.
        Assert.Equal([7, 8, 9, 13, 15, 19, 20, 21], file.Neighbours[14]);
        Assert.Equal([1, 6, 7], file.Neighbours[0]);
        Assert.Empty(file.Neighbours[Places - 1]);
        var island = Assert.Single(result.Issues, i => i.Code == ClustersStep.IslandsCode);
        Assert.Contains(Id(Places - 1), island.Message, StringComparison.Ordinal);
        Assert.Equal(DatasetStatus.Published, result.Status);

        // Sensitive indicators are included, totals and the one with too few places are not.
        Assert.Equal(["crimes/rate", "mixed/gappy", "mixed/gradient", "mixed/noise"], file.Indicators.Select(i => $"{i.DatasetId}/{i.IndicatorId}").Order(StringComparer.Ordinal));
        Assert.DoesNotContain(file.Indicators, i => i.DatasetId is "population" or "sparse");

        // Sorted by z, largest first; ties by dataset then indicator.
        Assert.Equal(file.Indicators.OrderByDescending(i => i.ZScore).ThenBy(i => i.DatasetId, StringComparer.Ordinal).ThenBy(i => i.IndicatorId, StringComparer.Ordinal), file.Indicators);

        // Every figure against a brute-force Moran's I with dense weights, rounded as the artifact is.
        foreach (var indicator in file.Indicators)
        {
            var (expectedN, expectedI, expectedZ, expectedP) = BruteForce(Values(indicator.IndicatorId), file.Neighbours);
            Assert.Equal(expectedN, indicator.N);
            Assert.Equal(Math.Round(expectedI, 4), indicator.MoransI, 1e-12);
            Assert.Equal(Math.Round(expectedZ, 2), indicator.ZScore, 1e-12);
            Assert.Equal(Math.Round(expectedP, 4), indicator.PValue, 1e-12);
        }

        // A smooth gradient across the grid is alike between neighbours; the missing places and the island are not counted.
        var gradient = file.Indicators.Single(i => i.IndicatorId == "gradient");
        Assert.True(gradient.MoransI > 0.5);
        Assert.Equal(Side * Side, gradient.N);
        Assert.Equal(Side * Side - 4, file.Indicators.Single(i => i.IndicatorId == "gappy").N);
        Assert.Equal("2020", gradient.Period);

        Assert.Equal(["lau", "crimes", "mixed"], file.Credits!.Contents.Select(c => c.Id));
        Assert.Equal(["boundaries", "dataset", "dataset"], file.Credits.Contents.Select(c => c.Type));
        Assert.Contains(result.Issues, i => i.Code == ClustersStep.LevelCode && i.Context == "XF/lau" && i.Message.Contains("4 indicators", StringComparison.Ordinal));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.ClustersFile).Text);
        using var instance = JsonDocument.Parse(store.Files[ClustersStep.FileOf("XF", GeoLevels.Lau)]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void An_unchanged_rerun_leaves_the_file_and_the_level_with_too_few_places_has_none()
    {
        var (store, step, datasets) = Setup();
        step.Run(Geographies(), datasets, Boundaries(), BuildTime, TestContext.Current.CancellationToken);
        var bytes = store.Files[ClustersStep.FileOf("XF", GeoLevels.Lau)];

        step.Run(Geographies(), datasets, Boundaries(), BuildTime.AddDays(1), TestContext.Current.CancellationToken);

        Assert.Same(bytes, store.Files[ClustersStep.FileOf("XF", GeoLevels.Lau)]);
        Assert.False(store.Files.ContainsKey(ClustersStep.FileOf("XF", GeoLevels.Nuts3)));
        var parts = step.Fingerprint(new Dictionary<string, string> { ["XF"] = "geo" }, datasets, new Dictionary<string, string> { ["XF/lau"] = "h" });
        Assert.Equal(StepCode.HashOf(typeof(ClustersStep)), parts.Code);
        Assert.Equal(["crimes", "mixed", "population", "sparse"], parts.Datasets!.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(["boundaries-XF/lau"], parts.Other!.Keys);
        Assert.Equal([ClustersStep.FileOf("XF", GeoLevels.Lau)], ClustersStep.LevelsOf(new Pack(), Geography(), Boundaries()["XF"].Files).Select(l => ClustersStep.FileOf("XF", l)));
    }

    [Fact]
    public void A_dataset_that_cannot_be_read_is_a_warning_and_its_indicators_are_left_out()
    {
        var (store, step, datasets) = Setup();
        store.Files.Remove("datasets/crimes/observations.json");

        var result = step.Run(Geographies(), datasets, Boundaries(), BuildTime, TestContext.Current.CancellationToken);

        Assert.Equal(DatasetStatus.Partial, result.Status);
        Assert.Contains(result.Issues, i => i.Code == ClustersStep.UnreadableCode && i.Context == "crimes");
        var file = JsonSerializer.Deserialize<ClustersArtifact>(store.Files[ClustersStep.FileOf("XF", GeoLevels.Lau)], Web)!;
        Assert.DoesNotContain(file.Indicators, i => i.DatasetId == "crimes");
    }

    [Fact]
    public void An_indicator_of_where_a_place_lies_is_left_out_and_changes_the_fingerprint()
    {
        var (store, step, datasets) = Setup();
        ICountryPack[] packs = [new Pack { PositionIndicators = [new("mixed", "gradient")] }];
        var withPosition = new ClustersStep(store, new ArtifactPublisher(store, packs), packs);

        withPosition.Run(Geographies(), datasets, Boundaries(), BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<ClustersArtifact>(store.Files[ClustersStep.FileOf("XF", GeoLevels.Lau)], Web)!;
        Assert.Equal(["crimes/rate", "mixed/gappy", "mixed/noise"], file.Indicators.Select(i => $"{i.DatasetId}/{i.IndicatorId}").Order(StringComparer.Ordinal));
        var none = new Dictionary<string, string>();
        Assert.NotEqual(step.Fingerprint(none, datasets, none).Spec, withPosition.Fingerprint(none, datasets, none).Spec);
    }

    /// <summary>The indicator's value at each place (NaN where it has none), as <see cref="Setup"/> published it.</summary>
    private static double[] Values(string indicator) => [.. Enumerable.Range(0, Places).Select(p => ValueOf(indicator, p) ?? double.NaN)];

    private static double? ValueOf(string indicator, int p) => indicator switch
    {
        "gradient" => p < Side * Side ? (p % Side * 10) + (p / Side * 3) : 500,
        "gappy" => p >= Side * Side || p % 9 == 4 ? null : (p % Side * 7) + (p / Side),
        "noise" => (p * 37 % 11) + (p % 3),
        "rate" => (p % Side) + (p / Side * 2),
        _ => null,
    };

    /// <summary>Moran's I from dense row-standardised weights over the places with a value and a neighbour with a value.</summary>
    private static (int N, double I, double Z, double P) BruteForce(double[] values, IReadOnlyList<IReadOnlyList<int>> neighbours)
    {
        var counted = Enumerable.Range(0, values.Length)
            .Where(i => double.IsFinite(values[i]) && neighbours[i].Any(j => double.IsFinite(values[j]))).ToList();
        var n = counted.Count;
        var w = new double[n, n];
        for (var a = 0; a < n; a++)
        {
            var near = neighbours[counted[a]].Where(j => counted.Contains(j)).ToList();
            foreach (var j in near)
            {
                w[a, counted.IndexOf(j)] = 1.0 / near.Count;
            }
        }

        var mean = counted.Average(i => values[i]);
        var z = counted.Select(i => values[i] - mean).ToArray();
        double s0 = 0, s1 = 0, s2 = 0, cross = 0;
        for (var a = 0; a < n; a++)
        {
            double row = 0, column = 0;
            for (var b = 0; b < n; b++)
            {
                s0 += w[a, b];
                s1 += (w[a, b] + w[b, a]) * (w[a, b] + w[b, a]) / 2;
                cross += w[a, b] * z[a] * z[b];
                row += w[a, b];
                column += w[b, a];
            }

            s2 += (row + column) * (row + column);
        }

        var moran = n / s0 * cross / z.Sum(x => x * x);
        var expected = -1.0 / (n - 1);
        var variance = (((double)n * n * s1) - (n * s2) + (3 * s0 * s0)) / (((double)n * n - 1) * s0 * s0) - (expected * expected);
        var score = (moran - expected) / Math.Sqrt(variance);
        return (n, moran, score, MoransI.TwoSidedP(score));
    }

    private static Dictionary<string, GeographyReference> Geographies() => new() { ["XF"] = Geography() };

    private static Dictionary<string, CountryBoundaries> Boundaries() => new()
    {
        ["XF"] = new CountryBoundaries(
            new Dictionary<string, string> { [GeoLevels.Lau] = "geo/XF/boundaries-lau.geojson" },
            new Dictionary<string, string> { [GeoLevels.Lau] = "eurostat" }, null),
    };

    private static (MemoryStore Store, ClustersStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup()
    {
        var store = new MemoryStore();
        ICountryPack[] packs = [new Pack()];
        var step = new ClustersStep(store, new ArtifactPublisher(store, packs), packs);
        store.Files["geo/XF/boundaries-lau.geojson"] = BoundaryFile();
        var all = Enumerable.Range(0, Places).ToList();
        var datasets = new List<DatasetInfo>
        {
            // Two periods: the latest with enough places is read.
            Publish(store, "mixed",
                [Indicator("gradient"), Indicator("gappy"), Indicator("noise")],
                all.SelectMany(p => new[] { ("gradient", p, "2020", ValueOf("gradient", p)), ("gappy", p, "2020", ValueOf("gappy", p)), ("noise", p, "2020", ValueOf("noise", p)), ("gradient", p, "2019", 1.0) })),
            Publish(store, "crimes", [Indicator("rate") with { Sensitivity = IndicatorSensitivity.Justice }], all.Select(p => ("rate", p, "2020", ValueOf("rate", p)))),
            Publish(store, "population", [Indicator("people") with { Aggregation = Aggregation.Sum }], all.Select(p => ("people", p, "2020", (double?)p + 1))),
            Publish(store, "sparse", [Indicator("few")], all.Take(20).Select(p => ("few", p, "2020", (double?)p))),
        };
        return (store, step, datasets);
    }

    private static IndicatorDefinition Indicator(string id) => new(id, id, "", "unit", Aggregation.None, 1, []);

    private static DatasetInfo Publish(
        MemoryStore store, string id, IReadOnlyList<IndicatorDefinition> indicators, IEnumerable<(string Indicator, int Place, string Period, double? Value)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        store.Files[path] = ObservationFiles.Whole(id, "v1",
            rows.Where(r => r.Value is not null).Select(r => new Observation(r.Indicator, Id(r.Place), r.Period, r.Value!.Value)));
        return new DatasetInfo(id, id, "", id, [], ["eurostat"], "XF", [GeoLevels.Lau], TemporalResolution.Annual, "yearly", ["2019", "2020"], indicators, 0, 0,
            DatasetStatus.Published, "v1", path, new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []));
    }

    /// <summary>Unit squares on a 6 by 6 grid (places 0 to 35, row by row) and a far-away island (place 36).</summary>
    private static byte[] BoundaryFile()
    {
        var features = new StringBuilder();
        for (var p = 0; p < Places; p++)
        {
            var (x, y) = p < Side * Side ? (p % Side, p / Side) : (100, 100);
            var ring = FormattableString.Invariant($"[[{x},{y}],[{x + 1},{y}],[{x + 1},{y + 1}],[{x},{y + 1}],[{x},{y}]]");
            features.Append(CultureInfo.InvariantCulture, $"{(p > 0 ? "," : "")}{{\"type\":\"Feature\",\"id\":\"{Id(p)}\",\"properties\":{{\"id\":\"{Id(p)}\"}},\"geometry\":{{\"type\":\"Polygon\",\"coordinates\":[{ring}]}}}}");
        }

        return Encoding.UTF8.GetBytes($"{{\"type\":\"FeatureCollection\",\"schemaVersion\":{ContractVersion.Current},\"features\":[{features}]}}");
    }

    private static GeographyReference Geography()
    {
        var entities = new List<GeoEntity> { new("XF", "XF", GeoLevels.Country, "Fictland", null, RomanianCodes.Of()) };
        entities.AddRange(Enumerable.Range(0, 3).Select(g => new GeoEntity($"XF{g}", "XF", GeoLevels.Nuts3, $"Province {g}", "XF", RomanianCodes.Of())));
        entities.AddRange(Enumerable.Range(0, Places).Select(p => new GeoEntity(Id(p), "XF", GeoLevels.Lau, $"Town {p.ToString(CultureInfo.InvariantCulture)}", "XF0", RomanianCodes.Of())));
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
