using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;
using static Locatrix.Tests.Sources.Osm.OsmPbfSample;

namespace Locatrix.Tests.Sources.Osm;

public sealed class OsmLayerTests : IDisposable
{
    private readonly FakeRawStore raw = new();

    public void Dispose() => raw.Dispose();

    [Theory]
    [InlineData("highway=bus_stop;public_transport=platform;bus=yes", "node", "bus", true)]
    [InlineData("highway=bus_stop", "way", "bus", false)]
    [InlineData("public_transport=platform;bus=yes", "way", "bus", false)]
    [InlineData("public_transport=platform", "node", "bus", false)]
    [InlineData("railway=tram_stop;public_transport=stop_position;tram=yes", "node", "tram", true)]
    [InlineData("public_transport=platform;railway=platform;tram=yes", "way", "tram", false)]
    [InlineData("public_transport=platform;railway=platform;tram=yes;bus=yes", "way", "bus", false)]
    [InlineData("railway=station;public_transport=station;train=yes", "node", "train", true)]
    [InlineData("railway=halt", "node", "train", true)]
    [InlineData("railway=station;station=subway;subway=yes", "node", "metro", true)]
    [InlineData("amenity=bus_station;public_transport=station", "way", "bus-station", false)]
    [InlineData("public_transport=stop_position;bus=yes", "node", null, false)]
    [InlineData("public_transport=platform;railway=platform;train=yes", "way", null, false)]
    [InlineData("railway=stop;public_transport=stop_position;train=yes", "node", null, false)]
    public void Classifies_boarding_places_and_leaves_out_stop_positions_and_rail_platforms(string tags, string type, string? kind, bool primary)
    {
        var parsed = tags.Split(';').Select(t => t.Split('=')).ToDictionary(t => t[0], t => t[1]);
        var result = OsmTransportStops.Classify(parsed, type == "node" ? OsmElementType.Node : OsmElementType.Way);
        Assert.Equal(kind, result?.Kind);
        if (result is not null)
        {
            Assert.Equal(primary, result.Primary);
        }
    }

    private static (LocatedPoi, StopClass) Stop(long id, double lon, double lat, string kind, bool primary, string? name) =>
        (new LocatedPoi(new OsmPoi(primary ? OsmElementType.Node : OsmElementType.Way, id, new Point(lon, lat), OsmShape.Point,
            name is null ? new Dictionary<string, string>() : new Dictionary<string, string> { ["name"] = name }), null), new StopClass(kind, primary));

    [Fact]
    public void Keeps_both_sides_of_a_street_and_drops_a_platform_next_to_its_stop()
    {
        // 0.0001° of latitude is about 11 m.
        var stops = new[]
        {
            Stop(1, 26.1, 44.4, "bus", true, "Piața Unirii"),
            Stop(2, 26.1, 44.4003, "bus", true, "Piața Unirii"),           // the other side, 33 m away: kept
            Stop(3, 26.1, 44.4001, "bus", false, "Piața Unirii"),          // its platform, 11 m: duplicate
            Stop(4, 26.1, 44.4001, "bus", false, null),                    // unnamed platform, 11 m: duplicate
            Stop(5, 26.1, 44.4001, "bus", false, "Universitate"),          // another name: kept
            Stop(6, 26.1, 44.4001, "tram", false, "Piața Unirii"),         // another kind: kept
            Stop(7, 26.1, 44.4004, "bus", false, "Piața Unirii"),          // 11 m from stop 2: duplicate
            Stop(8, 26.1, 44.41, "bus", false, "Piața Unirii"),            // 1 km away: kept
        };

        var (kept, duplicates) = OsmTransportStops.Deduplicate(stops);

        Assert.Equal([1L, 2, 5, 6, 8], kept.Select(k => k.Poi.Poi.Id));
        Assert.Equal(3, duplicates);
    }

    [Fact]
    public void Publishes_an_operator_only_when_it_names_an_organisation_or_recurs()
    {
        string?[] values = ["Catena", "Catena", "Catena", "SC Zafarm SRL", "Radu Alina Camelia", "Help Net Farma S.A.", "Primăria Municipiului Botoșani", "Daniel", "Daniel", null];
        var allowed = OsmLayers.PublishableOperators(values);
        Assert.Equal(["Catena", "Help Net Farma S.A.", "Primăria Municipiului Botoșani", "SC Zafarm SRL"], allowed.Order(StringComparer.Ordinal));
        Assert.False(OsmLayers.IsOrganisation("Farmasib"));
        Assert.True(OsmLayers.IsOrganisation("R.A.T.T."));
    }

    [Fact]
    public async Task Builds_the_pharmacy_layer_under_odbl_with_municipality_and_without_contact_tags()
    {
        var output = await new OsmPharmacies(Source(), "RO").BuildAsync(Context(out var issues), CancellationToken.None);

        var feature = Assert.Single(output.Features);
        Assert.Equal("node/286688343", feature.Id);
        Assert.Equal("Help Net", feature.Name);
        Assert.Equal("Municipiul București, București", feature.Properties["municipality"]);
        Assert.Equal("RO_179132", feature.Properties["uat"]);
        Assert.Equal("24/7", feature.Properties["openingHours"]);
        Assert.Equal("https://www.openstreetmap.org/node/286688343", feature.Properties["osm"]);
        Assert.Equal(SourceRegistry.OpenStreetMap.Licence, output.Overlay.Licence);
        Assert.Equal("as of 2026-12-01", output.Overlay.Period);
        Assert.Equal("2026-12-01T20:58:13Z", output.Overlay.SourceUpdatedAt);

        // The Suceava pharmacy lies outside the test UATs: left out and reported, like the extract's foreign fringes.
        Assert.Contains(issues.Issues, i => i.Code == "osm.outside" && i.Message.Contains("way/31602290", StringComparison.Ordinal));
        Assert.DoesNotContain(output.Overlay.Properties, p => p.Id is "phone" or "website" or "email");

        var geojson = Encoding.UTF8.GetString(OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(output.Overlay, SourceRegistry.All, issues)));
        using var doc = JsonDocument.Parse(geojson);
        Assert.Equal("ODbL-1.0", doc.RootElement.GetProperty("licence").GetProperty("id").GetString());
        Assert.Equal("© OpenStreetMap contributors", doc.RootElement.GetProperty("attribution").GetString());
        Assert.DoesNotContain("+40372407085", geojson, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Builds_the_stop_layer_from_the_same_single_read()
    {
        var source = Source();
        var output = await new OsmTransportStops(source, "RO").BuildAsync(Context(out var issues), CancellationToken.None);

        var feature = Assert.Single(output.Features);
        Assert.Equal(("node/583423", "Șoseaua Ștefan cel Mare", "tram"), (feature.Id, feature.Name, feature.Properties["kind"]));
        // "STB" occurs once in this sample and names no company form, so it is withheld (it recurs in the real extract).
        Assert.Null(feature.Properties["operator"]);
        Assert.Contains(issues.Issues, i => i.Code == "osm.operator-withheld");
        Assert.Equal("kind", output.Overlay.Style.ColorBy);
        Assert.Same(await source.LoadAsync(raw, TestGeography.Create(), new IssueLog(), CancellationToken.None),
            await source.LoadAsync(raw, TestGeography.Create(), new IssueLog(), CancellationToken.None));
    }

    [Fact]
    public async Task Counts_pharmacies_per_uat_and_the_ratio_inherits_the_odbl_licence()
    {
        var geography = TestGeography.Create();
        var output = await new OsmCountBuilder(Source(), DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-pharmacies")).BuildAsync(new BuildContext(raw, geography, new IssueLog(), Pack()), CancellationToken.None);

        Assert.Equal(SourceRegistry.OpenStreetMap.Licence, output.Dataset.Licence);
        var values = output.Observations.ToDictionary(o => o.GeoId, o => o.Value);
        Assert.Equal(1, values["RO_179132"]);
        Assert.Equal(0, values["RO_1017"]);
        Assert.Equal(1, values["RO321"]); // the test geography has a county without UATs, so no national sum
        Assert.All(output.Observations, o => Assert.Equal("2026", o.Period));

        // A 0 stays 0 (what was counted) but says "none mapped", not "none there" (ADR-0027); a counted value has no flag.
        var flags = output.Observations.ToDictionary(o => o.GeoId, o => o.Flag);
        Assert.Equal(OsmLayers.NoneMappedFlag, flags["RO_1017"]);
        Assert.Null(flags["RO_179132"]);
        Assert.All(output.Observations, o => Assert.Equal(o.Value == 0, o.Flag == OsmLayers.NoneMappedFlag));
        var catalogFlags = ArtifactPublisher.DescribeFlags(output.Observations, output.Dataset.FlagLabels, new IssueLog(),
            output.Dataset.SeriesBreakFlags, output.Dataset.CoverageGapFlags)!;
        var flag = Assert.Single(catalogFlags);
        Assert.Equal(new ObservationFlag("unmapped", "none mapped in OpenStreetMap", output.Observations.Count(o => o.Value == 0), CoverageGap: true), flag);
        Assert.Contains(output.Dataset.Notes, n => n.Contains("'unmapped'", StringComparison.Ordinal));

        DatasetInfo Info(string id, string indicator, Licence? licence, IReadOnlyList<ObservationFlag>? flags = null) => new(id, id, "", Categories.Health, [], [], "RO", [], TemporalResolution.Annual, "", [],
            [new IndicatorDefinition(indicator, indicator, "", "", Aggregation.Sum, 0, [])], 0, 0, DatasetStatus.Published, "v", "",
            new Provenance([], DateTimeOffset.UnixEpoch, null, "test", []), flags, licence);
        var ratioIssues = new IssueLog();
        var ratio = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-osm-pharmacies-per-10k")).Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-osm-pharmacies"] = new(Info("ro-osm-pharmacies", "pharmacies", output.Dataset.Licence, catalogFlags), output.Observations),
            // Alba Iulia (RO_1017): POP107D, 1 January 2026, as published; the sample extract has no pharmacy there.
            ["ro-population-uat"] = new(Info("ro-population-uat", "population_domicile", null),
                [new Observation("population_domicile", "RO_179132", "2026", 1_716_961), new Observation("population_domicile", "RO_1017", "2026", 74_137)]),
        }, ratioIssues);

        Assert.Equal(SourceRegistry.OpenStreetMap.Licence, ratio.Dataset.Licence);
        var ratios = ratio.Observations.ToDictionary(o => o.GeoId);
        Assert.Equal((0.0058, null), (ratios["RO_179132"].Value, ratios["RO_179132"].Flag));
        // The ratio of a "none mapped" 0 is a 0 that means the same, with the same flag, label and catalog meaning.
        Assert.Equal((0, OsmLayers.NoneMappedFlag), (ratios["RO_1017"].Value, ratios["RO_1017"].Flag));
        Assert.Equal(OsmLayers.NoneMappedLabel, ratio.Dataset.FlagLabels![OsmLayers.NoneMappedFlag]);
        Assert.Equal([OsmLayers.NoneMappedFlag], ratio.Dataset.CoverageGapFlags);
        Assert.Empty(ratio.Dataset.SeriesBreakFlags!);
        Assert.DoesNotContain(ratioIssues.Issues, i => i.Code == "derived.flags-not-carried");
        Assert.Null(ratio.Dataset.Indicators[0].Direction);
        Assert.Throws<InvalidDataException>(() => RatioDatasetBuilder.InheritedLicence(
            [Info("a", "x", SourceRegistry.OpenStreetMap.Licence), Info("b", "x", SourceRegistry.Eurostat.Licence)]));
    }

    [Fact]
    public async Task Places_non_osm_points_in_their_uat_with_the_locator_of_the_osm_layers_and_counts_those_outside()
    {
        Source(); // registers the square test UATs
        var geography = TestGeography.Create();
        using var placing = new LowestLevelPlacing([Pack()]);
        var locator = await placing.LocatorAsync(geography, CancellationToken.None);
        Assert.Same(locator, await placing.LocatorAsync(geography, CancellationToken.None));

        var inside = new Dictionary<string, object?>();
        Assert.True(LowestLevelPlacing.AddPlace(inside, locator, new Point(26.1, 44.4), geography));
        Assert.Equal("RO_179132", inside["uat"]);
        Assert.Equal("Municipiul București, București", inside["municipality"]);

        var abroad = new Dictionary<string, object?>();
        Assert.False(LowestLevelPlacing.AddPlace(abroad, locator, new Point(28.9, 47.0), geography));
        Assert.Empty(abroad);

        var issues = new IssueLog();
        LowestLevelPlacing.ReportOutside(issues, 1, 2, "stations");
        Assert.Contains(issues.Issues, i => i is { Code: "geo.outside", Severity: IssueSeverity.Info } && i.Message.StartsWith("1 of 2 stations", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_stop_layer_declares_and_carries_uat_like_the_other_osm_layers()
    {
        var output = await new OsmTransportStops(Source(), "RO").BuildAsync(Context(out _), CancellationToken.None);
        Assert.Contains(output.Overlay.Properties, p => p.Id == "uat");
        Assert.Equal("RO_179132", Assert.Single(output.Features).Properties["uat"]);
    }

    private OsmPoiSource Source(byte[]? extract = null)
    {
        raw.Add(Pack().OsmExtractUrl, extract ?? Real());
        raw.Add("returnCountOnly=true", """{"count":3}"""u8.ToArray());
        // Square UAT polygons: Bucharest around the real Bucharest points, the two Alba towns elsewhere.
        static string Square(string code, double x, double y, double size)
        {
            string P(double a, double b) => string.Create(System.Globalization.CultureInfo.InvariantCulture, $"[{a},{b}]");
            var ring = string.Join(",", P(x, y), P(x + size, y), P(x + size, y + size), P(x, y + size), P(x, y));
            return "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[" + ring + "]]},\"properties\":{\"nationalCode\":\"" + code + "\"}}";
        }
        raw.Add("f=geojson", Encoding.UTF8.GetBytes(
            $$"""{"type":"FeatureCollection","features":[{{Square("179132", 25.9, 44.3, 0.4)}},{{Square("1017", 23.5, 46.0, 0.1)}},{{Square("1213", 23.6, 46.2, 0.1)}}]}"""));
        return new OsmPoiSource([Pack()]);
    }

    /// <summary>Romania's pack over the fake raw store: its extract address and UAT polygons.</summary>
    private RomaniaPack Pack()
    {
        var counties = new CountyBoundaryBuilder(raw);
        return new RomaniaPack(counties, new RegionBoundaryBuilder(counties), new UatBoundaryBuilder(raw));
    }

    [Fact]
    public async Task Counts_and_layers_take_the_declared_tags_and_count_nested_elements_once()
    {
        // Bucharest's test square is 25.9–26.3 E, 44.3–44.7 N. A hospital's grounds (way 100) hold one of its buildings
        // (way 101) and a node tagged the same way: one hospital.
        Node[] corners =
        [
            new(1, 44.450, 26.100), new(2, 44.450, 26.104), new(3, 44.454, 26.104), new(4, 44.454, 26.100),
            new(5, 44.451, 26.101), new(6, 44.451, 26.102), new(7, 44.452, 26.102), new(8, 44.452, 26.101),
        ];
        Node[] tagged =
        [
            new(10, 44.4515, 26.1015, ("healthcare", "hospital")),
            new(11, 44.60, 26.20, ("amenity", "hospital"), ("healthcare", "clinic"), ("name", "Spitalul Y")),
            new(12, 44.61, 26.21, ("amenity", "clinic")),
            new(13, 44.62, 26.22, ("amenity", "school"), ("name", "Școala 1")),
            new(14, 44.63, 26.23, ("amenity", "kindergarten")),
            new(15, 44.64, 26.24, ("amenity", "charging_station"), ("operator", "Ion Popescu")),
            new(16, 44.65, 26.25, ("amenity", "charging_station"), ("access", "private")),
            new(17, 44.66, 26.26, ("amenity", "fuel"), ("brand", "Petrom"), ("phone", "+40 21 000 0000")),
        ];
        Way[] ways =
        [
            new(100, [1, 2, 3, 4, 1], ("amenity", "hospital"), ("name", "Spitalul X"), ("emergency", "yes"), ("phone", "+40 21 111 1111")),
            new(101, [5, 6, 7, 8, 5], ("amenity", "hospital"), ("building", "yes")),
        ];
        var source = Source(OsmPbfSample.File(true, [], [.. corners, .. tagged], ways, []));
        var geography = TestGeography.Create();

        var issues = new IssueLog();
        var health = await new OsmCountBuilder(source, DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-health-facilities"))
            .BuildAsync(new BuildContext(raw, geography, issues, Pack()), CancellationToken.None);
        var values = health.Observations.Where(o => o.GeoId == "RO_179132").ToDictionary(o => o.IndicatorId, o => (o.Value, o.Flag));
        Assert.Equal((2, null), values["hospitals"]);
        Assert.Equal((1, null), values["clinics"]);
        Assert.Equal((0, OsmLayers.NoneMappedFlag), values["doctors"]);
        Assert.Contains(issues.Issues, i => i.Code == "osm.nested" && i.Message.StartsWith("2 hospitals", StringComparison.Ordinal));
        Assert.Single(issues.Issues, i => i.Code == "geo.boundaries");
        Assert.Equal(OsmLayers.Licence, health.Dataset.Licence);
        Assert.Contains(OsmLayers.MergedNestedNote, health.Dataset.Notes);

        var fuel = await new OsmCountBuilder(source, DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-fuel-charging"))
            .BuildAsync(new BuildContext(raw, geography, new IssueLog(), Pack()), CancellationToken.None);
        Assert.Equal([1.0, 1.0], fuel.Observations.Where(o => o.GeoId == "RO_179132").Select(o => o.Value));

        var hospitals = await new OsmFacilities(source, OsmFacilities.Layers.Single(l => l.LocalId == "osm-hospitals-points"), "RO").BuildAsync(Context(out _), CancellationToken.None);
        Assert.Equal(["node/11", "way/100"], hospitals.Features.Select(f => f.Id).Order(StringComparer.Ordinal));
        var grounds = hospitals.Features.Single(f => f.Id == "way/100");
        Assert.Equal(("Spitalul X", "yes", "RO_179132"), (grounds.Name, grounds.Properties["emergency"], grounds.Properties["uat"]));
        Assert.DoesNotContain(hospitals.Overlay.Properties, p => p.Id is "phone" or "kind");
        Assert.Null(hospitals.Overlay.Style.ColorBy);

        var stations = await new OsmFacilities(source, OsmFacilities.Layers.Single(l => l.LocalId == "osm-fuel-charging-points"), "RO").BuildAsync(Context(out var layerIssues), CancellationToken.None);
        Assert.Equal([("node/15", "charging"), ("node/17", "fuel")], stations.Features.Select(f => (f.Id, (string)f.Properties["kind"]!)).Order());
        Assert.Null(stations.Features.Single(f => f.Id == "node/15").Properties["operator"]); // a person's name, once: withheld
        Assert.Equal("Petrom", stations.Features.Single(f => f.Id == "node/17").Name);
        Assert.Equal("kind", stations.Overlay.Style.ColorBy);
        Assert.Contains(layerIssues.Issues, i => i.Code == "osm.operator-withheld");
        var geojson = Encoding.UTF8.GetString(OverlayGeoJson.Write(stations, PublishedCredits.ForOverlay(stations.Overlay, SourceRegistry.All, layerIssues)));
        Assert.DoesNotContain("+40 21", geojson, StringComparison.Ordinal);
    }

    private OverlayContext Context(out IssueLog issues)
    {
        issues = new IssueLog();
        return new OverlayContext(raw, TestGeography.Create(), issues, null, DateTimeOffset.UnixEpoch, Pack());
    }

    /// <summary>Answers each request with the first registered body whose key the URL contains; files go to a temp folder removed on dispose.</summary>
    private sealed class FakeRawStore : IRawStore, IDisposable
    {
        private readonly string folder = Directory.CreateTempSubdirectory("locatrix-osm-test-").FullName;
        private readonly List<(string Key, byte[] Body)> bodies = [];

        public void Add(string key, byte[] body) => bodies.Add((key, body));

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            var body = bodies.First(b => url.Contains(b.Key, StringComparison.Ordinal)).Body;
            var path = Path.Combine(folder, $"{Guid.NewGuid():N}.bin");
            System.IO.File.WriteAllBytes(path, body);
            return Task.FromResult(new RawFile(url, path, Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(body)), DateTimeOffset.UnixEpoch, FromCache: true));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public void Dispose() => Directory.Delete(folder, recursive: true);
    }
}
