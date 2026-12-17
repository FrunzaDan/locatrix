using Locatrix.BusinessLogic.Core.Formats.FileGdb;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Tests.Core.Formats.FileGdb;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Implementation;
using NetTopologySuite.IO;

namespace Locatrix.Tests.Core.Geography;

/// <summary>Packed coordinates (one double[] per ring) hold the same values: every result built on them stays the same.</summary>
public class PackedGeometryTests
{
    /// <summary>The 8 flood polygons of the real IGSU sample (one with a hole), and all of them as one multipolygon.</summary>
    public static IReadOnlyList<Geometry> SamplePolygons()
    {
        var factory = new GeometryFactory(new PrecisionModel(), 4258);
        using var gdb = FileGdbArchive.Open(FileGdbTests.Sample);
        var polygons = gdb.OpenTable("nzHazardAreaS").Rows("Shape").Select(r => r.Shape("Shape")!.ToPolygonal(factory)!).ToList();
        var parts = polygons.SelectMany(p => Enumerable.Range(0, p.NumGeometries).Select(i => (Polygon)p.GetGeometryN(i))).ToArray();
        return [.. polygons, factory.CreateMultiPolygon(parts)];
    }

    [Fact]
    public void Packs_real_polygons_with_holes_and_parts_to_the_same_coordinates_and_results()
    {
        var samples = SamplePolygons();
        Assert.Contains(samples, g => g is Polygon { NumInteriorRings: > 0 });
        Assert.Contains(samples, g => g is MultiPolygon { NumGeometries: > 1 } m && m.Geometries.Any(p => ((Polygon)p).NumInteriorRings > 0));

        var wkb = new WKBWriter();
        foreach (var original in samples)
        {
            var packed = PackedGeometry.Pack(original);

            Assert.False(PackedGeometry.IsPacked(original));
            Assert.True(PackedGeometry.IsPacked(packed));
            Assert.Same(packed, PackedGeometry.Pack(packed));
            Assert.Equal(original.GetType(), packed.GetType());
            Assert.Equal((4258, 2), (packed.SRID, ((Polygon)packed.GetGeometryN(0)).ExteriorRing.CoordinateSequence.Dimension));
            Assert.True(packed.EqualsExact(original));
            Assert.Equal(wkb.Write(original), wkb.Write(packed));
            Assert.Equal(original.Area, packed.Area);
            Assert.Equal(original.Centroid.Coordinate, packed.Centroid.Coordinate);
            Assert.Equal(original.IsValid, packed.IsValid);
            Assert.Equal(original.Buffer(0.001).Area, packed.Buffer(0.001).Area);

            // Back to Coordinate objects: the round trip ends where it started.
            var unpacked = new GeometryFactory(original.PrecisionModel, original.SRID, CoordinateArraySequenceFactory.Instance).CreateGeometry(packed);
            Assert.Equal(wkb.Write(original), wkb.Write(unpacked));
        }

        // Overlays of two packed polygons give what the unpacked ones give, and stay packed.
        var (a, b) = (samples[^1], samples[3].Buffer(0.002));
        var cut = PackedGeometry.Pack(a).Intersection(PackedGeometry.Pack(b));
        Assert.Equal(wkb.Write(a.Intersection(b)), wkb.Write(cut));
        Assert.True(PackedGeometry.IsPacked(cut));
    }

    [Fact]
    public void A_projected_copy_of_a_packed_polygon_is_projected_for_every_reader_and_the_original_is_unchanged()
    {
        // Projection and tiling change a copy's ordinates in place (SetX/SetY); a packed sequence also keeps a weak cache
        // of Coordinate objects, which must not hand out the old values afterwards.
        var original = PackedGeometry.Pack(SamplePolygons()[3]);
        var before = original.Coordinates.Select(c => c.Copy()).ToList();

        var copy = original.Copy();
        Assert.Equal(before, copy.Coordinates);
        copy.Apply(new ShiftEast());
        copy.GeometryChanged();
        Assert.Equal(before.Select(c => c.X + 1), copy.Coordinates.Select(c => c.X));
        Assert.Equal(before, original.Coordinates);

        var projected = Laea3035.Project(original);
        var expected = Laea3035.Project(SamplePolygons()[3]);
        Assert.True(PackedGeometry.IsPacked(projected));
        Assert.True(projected.EqualsExact(expected));
        Assert.Equal(expected.Area, projected.Area);
        Assert.Equal(before, original.Coordinates);
    }

    [Fact]
    public void The_uat_feature_service_pages_are_read_packed_with_the_coordinates_and_srid_of_an_unpacked_read()
    {
        var page = """
            {"type":"FeatureCollection","features":[
              {"type":"Feature","geometry":{"type":"Polygon","coordinates":[[[23.6,46.1],[23.9,46.1],[23.9,46.4],[23.6,46.4],[23.6,46.1]],
                [[23.7,46.2],[23.8,46.2],[23.8,46.3],[23.7,46.2]]]},"properties":{"nationalCode":"1017"}},
              {"type":"Feature","geometry":{"type":"MultiPolygon","coordinates":[[[[24.1,45.1],[24.2,45.1],[24.2,45.2],[24.1,45.1]]],
                [[[24.3,45.3],[24.4,45.3],[24.4,45.4],[24.3,45.3]]]]},"properties":{"nationalCode":"1213"}}]}
            """u8.ToArray();
        var unpackedOptions = new System.Text.Json.JsonSerializerOptions { Converters = { new NetTopologySuite.IO.Converters.GeoJsonConverterFactory() } };
        using var doc = System.Text.Json.JsonDocument.Parse(page);
        var unpacked = doc.RootElement.GetProperty("features").EnumerateArray()
            .Select(f => System.Text.Json.JsonSerializer.Deserialize<Geometry>(f.GetProperty("geometry"), unpackedOptions)!).ToList();

        var features = UatBoundaryBuilder.ParsePage(page).ToList();

        Assert.Equal(2, features.Count);
        for (var i = 0; i < features.Count; i++)
        {
            var g = features[i].Geometry;
            Assert.True(PackedGeometry.IsPacked(g));
            Assert.Equal(unpacked[i].SRID, g.SRID);
            Assert.Equal(unpacked[i].PrecisionModel, g.PrecisionModel);
            Assert.True(g.EqualsExact(unpacked[i]));
            Assert.Equal(unpacked[i].Area, g.Area);
        }

        Assert.Equal(1, ((Polygon)features[0].Geometry).NumInteriorRings);
        Assert.IsType<MultiPolygon>(features[1].Geometry);
    }

    private sealed class ShiftEast : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq)
        {
            for (var i = 0; i < seq.Count; i++)
            {
                seq.SetX(i, seq.GetX(i) + 1);
            }
        }
    }
}
