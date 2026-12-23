using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;
using Locatrix.Tests.Schema;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Sources.Gisco;

/// <summary>The places' centres (ADR-0105): the residents' median cell, a point inside the place, the file and what is reported.</summary>
public sealed class PlaceCentresTests
{
    private static readonly DateTimeOffset December23 = new(2026, 12, 23, 10, 0, 0, TimeSpan.Zero);
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly GeometryFactory Factory = new();

    [Fact]
    public void The_centre_is_the_inhabited_cell_closest_to_the_residents_never_the_field_between_two_villages()
    {
        // Two villages 6 km apart, the first larger; their weighted mean lies in empty land.
        var cell = PlaceCentres.MedianCell(
            [(new GridCell(0, 0, 300), 300), (new GridCell(1000, 0, 200), 200), (new GridCell(7000, 0, 350), 350)]);
        Assert.Equal(new GridCell(1000, 0, 200), cell);
    }

    [Fact]
    public void A_dense_district_at_the_edge_does_not_pull_the_centre_of_a_city()
    {
        // Five cells in a row, the densest at one end: the middle one is closest to everybody.
        var cells = Enumerable.Range(0, 5).Select(i => new GridCell(i * 1000, 0, i == 4 ? 1500 : 1000)).Select(c => (c, (double)c.Population)).ToList();
        Assert.Equal(2000, PlaceCentres.MedianCell(cells).Easting);
    }

    [Fact]
    public void Of_two_equal_cells_the_southern_and_western_one_is_taken()
    {
        Assert.Equal(new GridCell(0, 0, 10), PlaceCentres.MedianCell([(new GridCell(0, 1000, 10), 10), (new GridCell(0, 0, 10), 10)]));
    }

    [Fact]
    public void The_point_lies_inside_its_place_also_when_the_cell_crosses_the_border_or_nobody_lives_there()
    {
        // The only inhabited cell of the first place lies mostly in the second; the third place has no resident.
        const long E = 5_500_000, N = 2_700_000;
        var places = new Dictionary<string, Geometry>
        {
            ["RO_1017"] = Box(E - 5000, N, E + 200, N + 1000),
            ["RO_1213"] = Box(E + 200, N, E + 5000, N + 1000),
            ["RO_179132"] = Box(E, N + 20_000, E + 5000, N + 25_000),
        };

        var centres = PlaceCentres.Of(places, [new GridCell(E, N, 100), new GridCell(E + 1000, N, 0)]);

        Assert.Equal(["RO_1017", "RO_1213", "RO_179132"], centres.Select(c => c.PlaceId));
        Assert.Equal([true, true, false], centres.Select(c => c.Inhabited));
        Assert.All(centres, c =>
        {
            var (e, n) = Laea3035.Forward(c.Longitude, c.Latitude);
            Assert.True(places[c.PlaceId].Covers(Factory.CreatePoint(new Coordinate(e, n))), c.PlaceId);
        });
    }

    [Fact]
    public void The_file_names_its_sources_keeps_its_version_and_reports_what_has_no_centre_of_people()
    {
        var store = new Store();
        var step = new PlaceCentresStep(store, "RO");
        PlaceCentre[] centres = [new("RO_1017", 23.571234, 46.06789, true), new("RO_1213", 23.7, 46.3, false)];
        var issues = new IssueLog();

        step.Write(centres, TestGeography.Create(), ["ancpi-uat"], December23, issues);

        var bytes = store.Files["geo/RO/centres.json"];
        var file = JsonSerializer.Deserialize<PlaceCentresArtifact>(bytes, Web)!;
        Assert.Equal(("RO", GeoLevels.Lau), (file.CountryCode, file.Level));
        Assert.Matches("^20261223-[0-9a-f]{8}$", file.Version);
        Assert.Equal([23.5712, 46.0679], file.Centres["RO_1017"]);
        Assert.Equal("gisco-census-grid", file.Credits!.Sources[0].Id);
        Assert.Contains("© European Union, CC BY 4.0", file.Credits.Attribution, StringComparison.Ordinal);
        var uninhabited = Assert.Single(issues.Issues, i => i.Code == PlaceCentresStep.UninhabitedCode);
        Assert.Equal(IssueSeverity.Warning, uninhabited.Severity);
        Assert.Contains("RO_1213", uninhabited.Message, StringComparison.Ordinal);
        Assert.Contains("RO_179132", Assert.Single(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched).Message, StringComparison.Ordinal);

        step.Write(centres, TestGeography.Create(), ["ancpi-uat"], December23.AddDays(3), new IssueLog());
        Assert.Equal(bytes, store.Files["geo/RO/centres.json"]);

        var country = new CountryInfo("RO", "Romania", "e", [], "", new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        var entry = step.WithCountryFile(country, new ArtifactPublisher(store)).Centres!;
        Assert.Equal(("geo/RO/centres.json", GeoLevels.Lau), (entry.Path, entry.Level));
        Assert.Equal("gisco-census-grid", entry.SourceIds[0]);
        Assert.Null(step.WithCountryFile(country with { Code = "XX" }, new ArtifactPublisher(store)).Centres);
        store.Files.Clear();
        Assert.Null(step.WithCountryFile(country, new ArtifactPublisher(store)).Centres);
    }

    // Reads the published file when there is one: every place has a centre inside its box.
    [Fact]
    [Trait("Category", "PublishedData")]
    public void Every_published_centre_lies_in_its_places_box()
    {
        var folder = Path.Combine(RepoPaths.PublishedData, "geo", "RO");
        if (!File.Exists(Path.Combine(folder, "centres.json")))
        {
            return; // Not built yet in this checkout.
        }

        using var centres = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(folder, "centres.json")));
        using var bounds = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(folder, "bounds-lau.json")));
        var points = centres.RootElement.GetProperty("centres").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.EnumerateArray().Select(v => v.GetDouble()).ToArray());
        var boxes = bounds.RootElement.GetProperty("bounds").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.EnumerateArray().Select(v => v.GetDouble()).ToArray());
        Assert.Equal(boxes.Keys.Order(StringComparer.Ordinal), points.Keys.Order(StringComparer.Ordinal));
        Assert.All(points, p => Assert.True(
            p.Value[0] >= boxes[p.Key][0] && p.Value[0] <= boxes[p.Key][2] && p.Value[1] >= boxes[p.Key][1] && p.Value[1] <= boxes[p.Key][3], p.Key));
    }

    private static Geometry Box(double west, double south, double east, double north) => Factory.ToGeometry(new Envelope(west, east, south, north));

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
