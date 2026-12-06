using Locatrix.BusinessLogic.Core.Formats.FileGdb;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Core.Formats.FileGdb;
using Locatrix.Tests.Core.Tiles;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Igsu;

public class FloodZoneTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static Polygon Box(double x0, double y0, double x1, double y1) =>
        Factory.CreatePolygon([new(x0, y0), new(x1, y0), new(x1, y1), new(x0, y1), new(x0, y0)]);

    [Fact]
    public void Sums_a_partition_of_depth_classes_without_merging()
    {
        var uat = Box(0, 0, 10, 10);
        // Low with a hole filled by high; medium beside it; a piece crossing the UAT border is cut there.
        var low = Factory.CreatePolygon(Box(1, 1, 5, 5).Shell, [Box(2, 2, 3, 3).Shell]);
        (byte, Geometry)[] areas = [(1, low), (3, Box(2, 2, 3, 3)), (2, Box(5, 1, 7, 5)), (2, Box(8, 8, 12, 9))];

        var measure = FloodShare.Measure(uat, areas);

        Assert.False(measure.Merged);
        Assert.Equal(15, measure.ByDepth[1], 9);
        Assert.Equal(8 + 2, measure.ByDepth[2], 9);
        Assert.Equal(1, measure.ByDepth[3], 9);
        Assert.Equal(26, measure.Any, 9);
    }

    [Fact]
    public void Merges_overlapping_or_contained_areas_before_measuring()
    {
        var uat = Box(0, 0, 10, 10);

        var crossing = FloodShare.Measure(uat, [(1, Box(1, 1, 4, 4)), (1, Box(3, 3, 6, 6))]);
        var contained = FloodShare.Measure(uat, [(1, Box(1, 1, 4, 4)), (2, Box(2, 2, 3, 3))]);
        var duplicate = FloodShare.Measure(uat, [(1, Box(1, 1, 4, 4)), (1, Box(1, 1, 4, 4))]);

        Assert.True(crossing.Merged);
        Assert.Equal(17, crossing.ByDepth[1], 9);
        Assert.True(contained.Merged);
        Assert.Equal(9, contained.ByDepth[1], 9);
        Assert.Equal(1, contained.ByDepth[2], 9);
        Assert.Equal(9, contained.Any, 9);
        Assert.True(duplicate.Merged);
        Assert.Equal(9, duplicate.Any, 9);
    }

    [Fact]
    public void Clips_rings_to_a_box_and_drops_areas_below_the_simplification_tolerance()
    {
        var clipped = FloodTiler.ClipToBox(Box(-1, -1, 1, 1), new Envelope(0, 2, 0, 2))!;
        Assert.Equal(1, clipped.Area, 9);
        Assert.Null(FloodTiler.ClipToBox(Box(3, 3, 4, 4), new Envelope(0, 2, 0, 2)));

        Assert.Null(FloodTiler.Simplify(Box(0, 0, 0.5, 0.5), 1));
        Assert.NotNull(FloodTiler.Simplify(Box(0, 0, 5, 5), 1));
    }

    [Fact]
    public void Repairs_the_zero_width_bridge_clipping_leaves_where_a_ring_leaves_and_reenters_the_box()
    {
        // An arch whose top bar lies above the box: clipping joins its two legs along the box's top edge.
        var u = Factory.CreatePolygon([new(0, 0), new(0, 6), new(6, 6), new(6, 0), new(4, 0), new(4, 4), new(2, 4), new(2, 0), new(0, 0)]);
        var box = new Envelope(-1, 7, -1, 3.5);

        var clipped = FloodTiler.ClipToBox(u, box)!;
        var valid = FloodTiler.Valid(clipped).ToList();

        Assert.False(clipped.IsValid);
        Assert.All(valid, p => Assert.True(p.IsValid));
        Assert.Equal(u.Intersection(Factory.ToGeometry(box)).Area, valid.Sum(p => p.Area), 9);
        Assert.Same(u, Assert.Single(FloodTiler.Valid(u)));
    }

    [Fact]
    public void Snaps_tile_polygons_to_whole_units_and_repairs_a_hole_that_rounding_pushes_onto_its_shell()
    {
        var plain = Box(0.2, 0.2, 10.4, 10.4);
        // The hole is 0.3 units inside the shell's left edge: rounded, it would lie partly on it.
        var tight = Factory.CreatePolygon((LinearRing)Box(0.2, 0.2, 10.4, 10.4).ExteriorRing, [(LinearRing)Box(0.5, 2, 5, 5).ExteriorRing]);

        var snapped = Assert.Single(FloodTiler.OnGrid(plain));
        var repaired = FloodTiler.OnGrid(tight).ToList();

        Assert.Equal(100, snapped.Area, 9);
        Assert.All(snapped.Coordinates, c => Assert.Equal(Math.Round(c.X), c.X));
        Assert.NotEmpty(repaired);
        Assert.All(repaired, p => Assert.True(p.IsValid));
        Assert.All(repaired.SelectMany(p => p.Coordinates), c => Assert.Equal(Math.Round(c.Y), c.Y));
        Assert.Empty(FloodTiler.OnGrid(Box(0.1, 0.1, 0.3, 0.3)));
    }

    [Fact]
    public void Tiles_and_measures_the_real_sample_in_one_run()
    {
        // A "UAT" holding the two eastern medium-depth areas of the sample entirely.
        var uat = Box(24.6, 43.69, 24.8, 43.73);
        var result = FloodZoneAnalysis.Run(FileGdbTests.Sample, new Dictionary<string, Geometry> { ["RO_TEST"] = uat },
            new FloodTileSpec(PartitionZoom: 8, MaxZoom: 12, BandPoints: 100), TestContext.Current.CancellationToken);

        Assert.True(result.Passes > 2);
        var zooms = result.Tiles.Keys.Select(k => k.Z).Distinct().Order().ToList();
        Assert.Contains(12, zooms);
        // The sample's areas are tens of metres across: below about one tile unit they are left out (none at zoom 0–6).
        Assert.Equal(7, zooms[0]);

        // Expected area: the sample's medium areas inside the box, measured here independently.
        using var gdb = FileGdbArchive.Open(FileGdbTests.Sample);
        var catalog = FloodZonesSource.ReadCatalog(gdb);
        var expected = FloodZonesSource.Scan(gdb, catalog, null)
            .Select(a => (a.Depth, Geometry: a.Shape.ToPolygonal(new GeometryFactory(new PrecisionModel(), 4258))!))
            .Where(a => uat.EnvelopeInternal.Contains(a.Geometry.EnvelopeInternal))
            .ToList();
        Assert.NotEmpty(expected);
        var measured = result.Uats["RO_TEST"].Measure;
        Assert.Equal(expected.Sum(e => e.Geometry.Area), measured.Any, 15);
        Assert.Equal(expected.Where(e => e.Depth == 2).Sum(e => e.Geometry.Area), measured.ByDepth[2], 15);
        Assert.False(measured.Merged);

        // Every zoom-12 tile decodes to features named after a depth class.
        foreach (var bytes in result.Tiles.Where(t => t.Key.Z == 12).Select(t => t.Value))
        {
            var (name, extent, features) = TileTestReader.DecodeLayer(bytes);
            Assert.Equal("ro-flood-zones", name);
            Assert.Equal(4096u, extent);
            Assert.All(features, f => Assert.Contains(f.Properties["depth"], new object[] { "low", "medium", "high" }));
        }
    }

    [Fact]
    public void Rejects_category_severities_outside_1_to_3_or_on_some_categories_only()
    {
        static OverlayDraft Draft(params OverlayCategory[] categories) => new(
            "x", "X", "X", Categories.Environment, OverlayGeometry.Polygon, [], "2017",
            [new OverlayProperty("depth", "Depth", OverlayPropertyKind.Text)],
            new OverlayStyle(ColorBy: "depth", Categories: categories), [], DateTimeOffset.UnixEpoch, null, [], 4);

        ArtifactPublisher.ValidateStyle(Draft(new OverlayCategory("low", "Low", 1), new OverlayCategory("high", "High", 3)));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayCategory("low", "Low", 1), new OverlayCategory("high", "High"))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayCategory("low", "Low", 0))));
    }

    [Fact]
    public void Tile_units_follow_the_web_mercator_tile_grid()
    {
        Assert.Equal(1.0 / (256 * 4096), FloodTiler.Unit(8));
        var box = FloodTiler.LonLatBox(0, 0, 0, 0);
        Assert.Equal(-180, box.MinX, 9);
        Assert.Equal(TileMath.MaxLatitude, box.MaxY, 6);
    }
}
