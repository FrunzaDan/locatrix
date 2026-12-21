using System.Text;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Tiles;

public class TileTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static Polygon Box(double x0, double y0, double x1, double y1) =>
        Factory.CreatePolygon([new(x0, y0), new(x1, y0), new(x1, y1), new(x0, y1), new(x0, y0)]);

    private static PmTilesInfo Info(int minZoom = 0, int maxZoom = 1) => new(minZoom, maxZoom, [20.1, 43.5, 29.9, 48.3], """{"vector_layers":[]}""");

    // PMTiles v3 spec §4.1 table.
    [Theory]
    [InlineData(0, 0, 0, 0UL)]
    [InlineData(1, 0, 0, 1UL)]
    [InlineData(1, 0, 1, 2UL)]
    [InlineData(1, 1, 1, 3UL)]
    [InlineData(1, 1, 0, 4UL)]
    [InlineData(2, 0, 0, 5UL)]
    [InlineData(12, 3423, 1763, 19078479UL)]
    public void Numbers_tiles_along_the_hilbert_curve_as_the_pmtiles_spec_does(int z, int x, int y, ulong id) =>
        Assert.Equal(id, TileMath.TileId(z, x, y));

    // MVT 2.1 spec §4.3.5 examples.
    [Fact]
    public void Encodes_the_points_and_polygons_of_the_mvt_spec_examples()
    {
        var (pointType, point) = MvtEncoder.EncodeGeometry(Factory.CreatePoint(new Coordinate(25, 17)));
        Assert.Equal(1UL, pointType);
        Assert.Equal([9U, 50U, 34U], point);

        var ring = new Coordinate[] { new(3, 6), new(8, 12), new(20, 34), new(3, 6) };
        var expected = new List<uint> { 9, 6, 12, 18, 10, 12, 24, 44, 15 };
        var (polygonType, polygon) = MvtEncoder.EncodeGeometry(Factory.CreatePolygon(ring));
        Assert.Equal(3UL, polygonType);
        Assert.Equal(expected, polygon);

        // The other orientation is turned round: exterior rings have positive area in tile coordinates.
        var (_, reversed) = MvtEncoder.EncodeGeometry(Factory.CreatePolygon(ring.Reverse().ToArray()));
        var decoded = new DecodedFeature(3, [], reversed).Parts().Single();
        Assert.Equal(new DecodedFeature(3, [], expected).Parts().Single(), Rotate(decoded, decoded.IndexOf((3, 6))));
    }

    private static List<(long X, long Y)> Rotate(List<(long X, long Y)> ring, int start) => [.. ring.Skip(start), .. ring.Take(start)];

    [Fact]
    public void Drops_polygons_that_collapse_when_rounded_to_tile_units()
    {
        var tiny = Box(10.1, 10.1, 10.3, 10.3);
        Assert.Empty(MvtEncoder.EncodeGeometry(tiny).Commands);
        Assert.Empty(MvtEncoder.EncodeTile("layer", [new TileFeature(tiny, [])]));
    }

    [Fact]
    public void Writes_a_layer_with_its_name_extent_and_typed_values()
    {
        var tile = MvtEncoder.EncodeTile("sites", [
            new TileFeature(Box(0, 0, 100, 100), [new("id", "A"), new("count", 3), new("share", 2.5), new("whole", 4.0)]),
            new TileFeature(Factory.CreatePoint(new Coordinate(5, 5)), [new("id", "B")]),
        ]);

        var (name, extent, features) = TileTestReader.DecodeLayer(tile);
        Assert.Equal(("sites", 4096U), (name, extent));
        Assert.Equal([3, 1], features.Select(f => f.Type));
        Assert.Equal("A", features[0].Properties["id"]);
        Assert.Equal(3L, features[0].Properties["count"]);
        Assert.Equal(2.5, features[0].Properties["share"]);
        Assert.Equal(4L, features[0].Properties["whole"]);
        Assert.Equal("B", features[1].Properties["id"]);
    }

    [Fact]
    public void Encodes_a_directory_that_decodes_as_in_the_spec_pseudocode()
    {
        List<PmTilesEntry> entries = [new(5, 0, 42, 1), new(6, 42, 10, 3), new(42, 0, 42, 1), new(69, 52, 7, 1)];
        Assert.Equal(entries, TileTestReader.DecodeDirectory(PmTilesWriter.EncodeDirectory(entries)));
    }

    [Fact]
    public void Stores_identical_tiles_once_and_joins_runs_of_them()
    {
        var a = Encoding.ASCII.GetBytes("tile A");
        var b = Encoding.ASCII.GetBytes("tile B");
        var archive = PmTilesWriter.Write(new Dictionary<(int, int, int), byte[]>
        {
            [(1, 0, 0)] = a, // id 1
            [(1, 0, 1)] = a, // id 2
            [(1, 1, 1)] = b, // id 3
            [(1, 1, 0)] = a, // id 4
        }, Info());

        Assert.Equal("PMTiles", Encoding.ASCII.GetString(archive, 0, 7));
        Assert.Equal(3, archive[7]);
        Assert.Equal((4UL, 3UL, 2UL), (TileTestReader.U64(archive, 72), TileTestReader.U64(archive, 80), TileTestReader.U64(archive, 88)));
        Assert.Equal([1, 2, 2, 1, 0, 1], archive[96..102]); // clustered, gzip, gzip, MVT, zooms 0–1

        var entries = TileTestReader.Entries(archive);
        Assert.Equal([(1UL, 2U), (3UL, 1U), (4UL, 1U)], entries.Select(e => (e.TileId, e.RunLength)));
        Assert.Equal(entries[0].Offset, entries[2].Offset);
        Assert.Equal(a, TileTestReader.Tile(archive, 2));
        Assert.Equal(b, TileTestReader.Tile(archive, 3));
        Assert.Null(TileTestReader.Tile(archive, 0));
    }

    [Fact]
    public void Moves_entries_to_leaf_directories_when_the_root_would_pass_16_KiB()
    {
        var random = new Random(7);
        var tiles = new Dictionary<(int, int, int), byte[]>();
        for (var i = 0; i < 60_000; i++)
        {
            var bytes = new byte[random.Next(1, 400)];
            random.NextBytes(bytes);
            tiles[(10, (i * 7) % 1024, (i * 7) / 1024)] = bytes;
        }

        var archive = PmTilesWriter.Write(tiles, Info(10, 10));

        Assert.True(TileTestReader.U64(archive, 16) <= PmTilesWriter.MaxRootLength);
        Assert.True(TileTestReader.U64(archive, 48) > 0);
        var entries = TileTestReader.Entries(archive);
        Assert.Equal(60_000, entries.Count);
        Assert.Equal(tiles[(10, 140, 0)], TileTestReader.Tile(archive, TileMath.TileId(10, 140, 0)));
    }

    [Fact]
    public void Clips_a_polygon_to_every_tile_it_crosses_with_a_buffer_and_keeps_feature_order()
    {
        // Crosses the meridian, which is the border between tiles x = 0 and x = 1 at zoom 1.
        var big = new VectorFeature(Box(-10, 10, 10, 20), [new("id", "big")]);
        var small = new VectorFeature(Box(2, 12, 4, 14), [new("id", "small")]);
        var point = new VectorFeature(Factory.CreatePoint(new Coordinate(3, 13)), [new("id", "point")]);

        var tiles = VectorTiler.Tile([big, small, point], "test", 0, 1);

        Assert.Equal([(0, 0, 0), (1, 0, 0), (1, 1, 0)], tiles.Keys.Order());
        var (_, extent, east) = TileTestReader.DecodeLayer(tiles[(1, 1, 0)]);
        Assert.Equal(["big", "small", "point"], east.Select(f => (string)f.Properties["id"]));
        var ring = east[0].Parts().Single();
        Assert.Equal(-VectorTiler.DefaultBuffer, ring.Min(p => p.X)); // clipped at the buffer, not at lon −10
        Assert.Equal((long)Math.Round(((TileMath.WorldX(10) * 2) - 1) * extent), ring.Max(p => p.X));

        var (_, _, west) = TileTestReader.DecodeLayer(tiles[(1, 0, 0)]);
        Assert.Equal(["big"], west.Select(f => (string)f.Properties["id"]));
    }

    private static OverlayBuildOutput Areas(OverlayStyle style) => new(
        new OverlayDraft("test-areas", "Test areas", "", Categories.Environment, OverlayGeometry.Polygon, ["mmap-protected-areas"], "2025",
            [
                new OverlayProperty("group", "Group", OverlayPropertyKind.Text),
                new OverlayProperty("since", "Since", OverlayPropertyKind.Date),
                new OverlayProperty("areaKm2", "Area", OverlayPropertyKind.Number, "km2", 1),
            ],
            style, ["https://example.org"], new DateTimeOffset(2026, 12, 2, 0, 0, 0, TimeSpan.Zero), null, [], 4,
            Tiles: new OverlayTileSpec(0, 3)),
        [
            new OverlayFeature("A", "Site A", Box(23, 45, 24, 46), new Dictionary<string, object?> { ["group"] = "national", ["since"] = null, ["areaKm2"] = 1.5 },
                DetailGeometry: Box(23.001, 45.001, 24, 46)),
        ]);

    [Fact]
    public void Publishes_a_tiled_overlay_with_its_archive_next_to_the_geojson()
    {
        var dir = Path.Combine(Path.GetTempPath(), $"lx-tiles-{Guid.NewGuid():N}");
        try
        {
            var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
            var issues = new IssueLog();
            var entry = publisher.PublishOverlay(
                "test-areas", Areas(new OverlayStyle(ColorBy: "group")), issues, TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

            var archive = File.ReadAllBytes(Path.Combine(dir, entry.Tiles!.Path));
            // The byte sizes are measured as written: what switching the layer on can cost.
            Assert.Equal(new OverlayTiles("overlays/test-areas/tiles.pmtiles", "test-areas", 0, 3, archive.LongLength), entry.Tiles);
            Assert.True(File.Exists(Path.Combine(dir, entry.Path)));
            Assert.Equal(new FileInfo(Path.Combine(dir, entry.Path)).Length, entry.ByteSize);
            Assert.Contains(issues.Issues, i => i.Code == "overlay.tiles");

            var tile = TileTestReader.Tile(archive, TileMath.TileId(0, 0, 0))!;
            var feature = Assert.Single(TileTestReader.DecodeLayer(tile).Features);
            Assert.Equal(new Dictionary<string, object> { ["id"] = "A", ["name"] = "Site A", ["group"] = "national", ["areaKm2"] = 1.5 }, feature.Properties);
        }
        finally
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }

    [Fact]
    public void Says_what_the_file_of_a_tiled_overlay_holds_and_refuses_a_period_that_is_not_true_of_it()
    {
        var areas = Areas(new OverlayStyle(ColorBy: "group"));
        OverlayFeature Of(string id, string? since) => areas.Features[0] with
        {
            Id = id,
            Properties = new Dictionary<string, object?> { ["group"] = "national", ["since"] = since, ["areaKm2"] = 1.5 },
        };
        var all = areas with
        {
            Overlay = areas.Overlay with { Period = "2024–2025", Time = new OverlayTime("since", OverlayTimeResolution.Year) },
            Features = [Of("A", "2024-05-01"), Of("B", "2025-01-01"), Of("C", "2025-12-31")],
        };
        var latest = all with { Features = [.. all.Features.Skip(1)], Archive = OverlayTiling.Archive(all), FeatureCount = 3, FilePeriod = "2025" };
        var dir = Path.Combine(Path.GetTempPath(), $"lx-tiles-{Guid.NewGuid():N}");
        try
        {
            var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
            OverlayInfo Publish(OverlayBuildOutput output) =>
                publisher.PublishOverlay("test-areas", output, new IssueLog(), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

            var entry = Publish(latest);
            Assert.Equal((3, 2, "2025"), (entry.FeatureCount, entry.FileFeatureCount, entry.FilePeriod));
            var whole = Publish(all);
            Assert.Equal((3, 3, (string?)null), (whole.FeatureCount, whole.FileFeatureCount, whole.FilePeriod));
            var untiled = Publish(all with { Overlay = all.Overlay with { Tiles = null } });
            Assert.Equal((3, (int?)null, (string?)null), (untiled.FeatureCount, untiled.FileFeatureCount, untiled.FilePeriod));

            Assert.Contains("feature A", Assert.Throws<InvalidDataException>(() => Publish(all with { FilePeriod = "2025" })).Message, StringComparison.Ordinal);
            Assert.Throws<InvalidDataException>(() => Publish(latest with { Features = [Of("B", null)] }));
            Assert.Throws<InvalidDataException>(() => Publish(latest with { Overlay = latest.Overlay with { Time = null } }));
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void Rejects_measures_on_a_tiled_overlay_because_the_web_app_would_not_have_every_value()
    {
        var draft = Areas(new OverlayStyle(ColorBy: "group", Measures: ["areaKm2"])).Overlay;
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(draft));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(draft with { Style = new OverlayStyle(), Tiles = new OverlayTileSpec(5, 3) }));
    }
}
