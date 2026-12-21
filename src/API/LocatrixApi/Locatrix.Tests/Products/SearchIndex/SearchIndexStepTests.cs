using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.SearchIndex;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Search;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.SearchIndex;

/// <summary>
/// The <c>search-index</c> step (ADR-0075) over small overlay files shaped like the published ones (entries copied from
/// the 2026-12-06 build: the dam "Deagu" CD_0606, an OpenStreetMap school, FIRMS detections): what is indexed, what is
/// left out and why, versions, credits, the catalog path; and the published index's size.
/// </summary>
public sealed class SearchIndexStepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset December7 = new(2026, 12, 7, 10, 0, 0, TimeSpan.Zero);

    private static readonly Licence Odbl = new("ODbL-1.0", "Open Database License 1.0", "https://opendatacommons.org/licenses/odbl/1-0/", CommercialUse.Allowed);

    [Fact]
    public void The_reader_keeps_named_points_and_counts_placeholders_and_unusable_features()
    {
        var read = SearchIndexReader.Read(Geojson(
            Feature("CD_0606", "Deagu", 25.018824, 44.560456, "RO_18411"),
            Feature("node/1", "Unnamed school", 26.1, 44.4, "RO_179132"),
            Feature("node/2", "", 26.1, 44.4, null),
            """{"type":"Feature","id":12,"properties":{"name":"Numbered"},"geometry":{"type":"Point","coordinates":[21.5,46.25]}}""",
            """{"type":"Feature","id":"area","properties":{"name":"An area"},"geometry":{"type":"Polygon","coordinates":[]}}""",
            """{"type":"Feature","properties":{"name":"No id"},"geometry":{"type":"Point","coordinates":[21.5,46.25]}}"""));

        Assert.Equal((1, 3, 2), (read.Placeholders, read.Unusable, read.DistinctNames));
        Assert.Equal(2, read.Features.Count);
        var dam = read.Features[0];
        Assert.Equal(("CD_0606", "Deagu", "RO_18411"), (dam.Id, dam.Name, dam.Place));
        Assert.Equal([25.01882, 44.56046], dam.Position);
        Assert.Equal(("12", null), (read.Features[1].Id, read.Features[1].Place));
        Assert.True(read.Distinctive);
    }

    [Fact]
    public void A_layer_of_generated_labels_is_not_distinctive()
    {
        var features = Enumerable.Range(0, 250).Select(i => Feature($"v{i}", i % 2 == 0 ? "VIIRS fire detection" : "MODIS fire detection", 27, 45, null));
        var read = SearchIndexReader.Read(Geojson([.. features]));

        Assert.Equal((250, 2), (read.Features.Count, read.DistinctNames));
        Assert.False(read.Distinctive);
    }

    [Fact]
    public void A_file_of_another_contract_version_is_refused()
    {
        var old = Encoding.UTF8.GetBytes("""{"type":"FeatureCollection","schemaVersion":2,"features":[]}""");
        Assert.Throws<InvalidDataException>(() => SearchIndexReader.Read(old));
    }

    [Fact]
    public void The_step_indexes_named_point_layers_leaves_the_others_out_with_why_and_keeps_its_version()
    {
        var store = new Store();
        Publish(store, "ro-dams", Feature("CD_0606", "Deagu", 25.01882, 44.56045, "RO_18411"), Feature("CD_0607", "Rediu", 27.1, 47.2, "RO_1"));
        Publish(store, "ro-schools", Feature("node/202965818", "Liceul Joseph Haltrich", 24.79141, 46.21783, "RO_114514"), Feature("node/9", "Unnamed school", 24, 46, null));
        Publish(store, "ro-pharmacies", Feature("node/248305379", "Farmacia Test", 25.9, 44.5, "RO_100576"));
        Publish(store, "ro-fires", [.. Enumerable.Range(0, 200).Select(i => Feature($"m{i}", "MODIS fire detection", 29.5, 45.2, null))]);
        Publish(store, "ro-named-tiles", Feature("t1", "Tiled one", 22, 47, null));
        var overlays = new[]
        {
            Overlay("ro-dams", ["anar-hydrography"]),
            Overlay("ro-schools", ["osm"], licence: Odbl),
            Overlay("ro-pharmacies", ["osm"], licence: Odbl),
            Overlay("ro-fires", ["nasa-firms"], tiled: true),
            Overlay("ro-named-tiles", ["nasa-firms"], tiled: true),
            Overlay("ro-areas", ["anar-hydrography"], geometry: OverlayGeometry.Polygon),
            Overlay("ro-missing", ["anar-hydrography"]),
            Overlay("xx-other", ["anar-hydrography"], country: "XX"),
        };
        var pack = new Pack { LeftOut = new Dictionary<string, string> { ["ro-pharmacies"] = "Owners' names.", ["ro-gone"] = "Gone." } };
        var step = new SearchIndexStep(store, [pack]);

        var result = step.Run(overlays, December7, TestContext.Current.CancellationToken);
        var bytes = store.Files["search/RO/features.json"];
        var index = JsonSerializer.Deserialize<SearchIndexArtifact>(bytes, Web)!;

        Assert.Equal(DatasetStatus.Partial, result.Status);
        Assert.Equal((4, 3), (result.RowsRead, result.RowsPublished));
        Assert.Matches("^20261207-[0-9a-f]{8}$", index.Version);
        Assert.Equal(("RO", SearchIndexArtifact.CurrentSchemaVersion), (index.CountryCode, index.SchemaVersion));
        Assert.Equal(["ro-dams", "ro-schools"], index.Layers.Select(l => l.OverlayId));
        Assert.Equal(["Deagu", "Rediu"], index.Layers[0].Features.Select(f => f.Name));
        Assert.Equal("20261206-abcdef12", index.Layers[0].OverlayVersion);
        Assert.Equal([24.79141, 46.21783], Assert.Single(index.Layers[1].Features).Position);
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.LayerCode && i.Message.StartsWith("ro-pharmacies: left out by the country pack. Owners' names.", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.LayerCode && i.Message.Contains("ro-fires: 1 different names for 200", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.SkippedCode && i.Severity == IssueSeverity.Warning && i.Message.StartsWith("ro-named-tiles: a tiled point layer", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.SkippedCode && i.Message.Contains("ro-missing: its file", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.SkippedCode && i.Message.Contains("'ro-gone'", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.LayerCode && i.Message.StartsWith("ro-schools: 1 of 2 features indexed", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == SearchIndexStep.SizeCode && i.Message.Contains("3 features of 2 layers", StringComparison.Ordinal));
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("search/XX", StringComparison.Ordinal));

        // The overlays' credits: each layer's sources, and ODbL for the index holding OpenStreetMap names.
        Assert.Equal(["anar-hydrography", "osm"], index.Credits!.Sources.Select(s => s.Id));
        Assert.Equal("ODbL-1.0", index.Credits.Licence?.Id);
        Assert.Equal([("ro-dams", null), ("ro-schools", "ODbL-1.0")], index.Credits.Contents.Select(c => (c.Id, c.Licence?.Id)));

        var country = new CountryInfo("RO", "Romania", "e", [], "", new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        Assert.Equal("search/RO/features.json", step.WithCountryFile(country, new ArtifactPublisher(store)).SearchIndex);
        Assert.Null(step.WithCountryFile(country with { Code = "XX" }, new ArtifactPublisher(store)).SearchIndex);
        Assert.Equal(["search/RO/features.json"], step.Files);

        // A later build with the same content writes nothing new: the version stays.
        step.Run(overlays, December7.AddDays(3), TestContext.Current.CancellationToken);
        Assert.Equal(bytes, store.Files["search/RO/features.json"]);
    }

    [Fact]
    public void The_fingerprint_follows_the_point_overlays_versions_and_the_left_out_list()
    {
        var store = new Store();
        var overlays = new[] { Overlay("ro-dams", ["anar-hydrography"]), Overlay("ro-areas", ["anar-hydrography"], geometry: OverlayGeometry.Polygon) };
        var step = new SearchIndexStep(store, [new Pack { LeftOut = new Dictionary<string, string> { ["ro-pharmacies"] = "Owners' names." } }]);

        var parts = step.Fingerprint(overlays);

        Assert.Equal("RO/ro-pharmacies", parts.Spec);
        Assert.Equal(["ro-dams"], parts.Other!.Keys);
        Assert.Equal("20261206-abcdef12 published False", parts.Other["ro-dams"]);
    }

    [Fact]
    public void A_country_whose_layers_have_no_names_gets_no_index_and_loses_an_old_one()
    {
        var store = new Store();
        store.Files["search/RO/features.json"] = Encoding.UTF8.GetBytes("{}");
        Publish(store, "ro-fires", [.. Enumerable.Range(0, 200).Select(i => Feature($"m{i}", "MODIS fire detection", 29.5, 45.2, null))]);
        var step = new SearchIndexStep(store, [new Pack()]);

        var result = step.Run([Overlay("ro-fires", ["nasa-firms"])], December7, TestContext.Current.CancellationToken);

        Assert.Equal(DatasetStatus.Published, result.Status);
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("search/", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Message.Contains("the country has no search index", StringComparison.Ordinal));
    }

    [Fact]
    public void The_gzip_size_is_what_a_server_sends()
    {
        var bytes = Encoding.UTF8.GetBytes(string.Concat(Enumerable.Repeat("""{"id":"node/1","name":"Școala Gimnazială","position":[26.1,44.4]},""", 1000)));
        Assert.InRange(SearchIndexStep.GzipSize(bytes), 1, bytes.Length / 20);
        Assert.Equal(1536 * 1024, SearchIndexStep.SplitGzipBytes);
    }

    // Reads the published index when there is one: one file, below the split limit, every entry a known overlay's.
    [Fact]
    [Trait("Category", "PublishedData")]
    public void The_published_index_is_one_file_below_the_split_limit()
    {
        var path = Path.Combine(RepoPaths.PublishedData, "search", "RO", "features.json");
        if (!File.Exists(path))
        {
            return; // Not built yet in this checkout.
        }

        var bytes = File.ReadAllBytes(path);
        var index = JsonSerializer.Deserialize<SearchIndexArtifact>(bytes, Web)!;
        Assert.True(SearchIndexStep.GzipSize(bytes) <= SearchIndexStep.SplitGzipBytes, "The search index should be split per overlay.");
        Assert.NotEmpty(index.Layers);
        Assert.All(index.Layers.SelectMany(l => l.Features), f => Assert.Equal(2, f.Position.Length));
        var leftOut = new RomaniaPack(null!, null!, null!).SearchIndexLeftOut;
        Assert.DoesNotContain(index.Layers, l => leftOut.ContainsKey(l.OverlayId));
    }

    [Fact]
    public void The_romanian_pack_leaves_out_the_layers_whose_names_may_be_persons_names()
    {
        var leftOut = new RomaniaPack(null!, null!, null!).SearchIndexLeftOut;
        Assert.Equal(["ro-osm-fuel-charging-points", "ro-osm-hospitals-points", "ro-osm-pharmacies-points"], leftOut.Keys.Order(StringComparer.Ordinal));
        Assert.All(leftOut.Values, why => Assert.EndsWith(".", why, StringComparison.Ordinal));
    }

    private static void Publish(Store store, string id, params string[] features) =>
        store.Files[$"overlays/{id}/features.geojson"] = Geojson(features);

    private static byte[] Geojson(params string[] features) =>
        Encoding.UTF8.GetBytes($$"""{"type":"FeatureCollection","schemaVersion":5,"features":[{{string.Join(",", features)}}]}""");

    private static string Feature(string id, string name, double lon, double lat, string? uat) =>
        JsonSerializer.Serialize(new
        {
            type = "Feature",
            id,
            properties = uat is null ? (object)new { id, name } : new { id, name, municipality = "Somewhere", uat },
            geometry = new { type = "Point", coordinates = new[] { lon, lat } },
        });

    private static OverlayInfo Overlay(
        string id, IReadOnlyList<string> sources, string geometry = OverlayGeometry.Point, Licence? licence = null, bool tiled = false, string country = "RO") =>
        new(id, $"Title of {id}", "", "environment", country, geometry, sources, "2025", 1, "published", "20261206-abcdef12",
            $"overlays/{id}/features.geojson", [], new OverlayStyle(), new Provenance([], December7, null, "e", []),
            Tiles: tiled ? new OverlayTiles($"overlays/{id}/tiles.pmtiles", id, 5, 6) : null, Licence: licence);

    private sealed class Pack : ICountryPack
    {
        public string Code => "RO";

        public IReadOnlyDictionary<string, string> LeftOut { get; init; } = CountryPacks.NoneLeftOut;

        public IReadOnlyDictionary<string, string> SearchIndexLeftOut => LeftOut;

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => "Testland";

        public string Adjective => "Testlandic";

        public string SpecsFolder => "Countries/RO/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<CategoryInfo> Categories => [];

        public Task<Locatrix.BusinessLogic.Core.Geography.GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
            throw new NotSupportedException();

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public CountryInfo CountryInfo(Locatrix.BusinessLogic.Core.Geography.GeographyReference geography, CountryBoundaries boundaries) =>
            throw new NotSupportedException();
    }

    private sealed class Store : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
