using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Tiles;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Tiles;

/// <summary>Line overlays in vector tiles and GeoJSON (ADR-0045).</summary>
public class LineTileTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static LineString Line(params (double X, double Y)[] points) =>
        Factory.CreateLineString(points.Select(p => new Coordinate(p.X, p.Y)).ToArray());

    // MVT 2.1 spec §4.3.5.2 and §4.3.5.3 examples.
    [Fact]
    public void Encodes_the_lines_and_multilines_of_the_mvt_spec_examples()
    {
        var (type, commands) = MvtEncoder.EncodeGeometry(Line((2, 2), (2, 10), (10, 10)));
        Assert.Equal(2UL, type);
        Assert.Equal([9U, 4U, 4U, 18U, 0U, 16U, 16U, 0U], commands);

        var multi = Factory.CreateMultiLineString([Line((2, 2), (2, 10), (10, 10)), Line((1, 1), (3, 5))]);
        var (multiType, multiCommands) = MvtEncoder.EncodeGeometry(multi);
        Assert.Equal(2UL, multiType);
        Assert.Equal([9U, 4U, 4U, 18U, 0U, 16U, 16U, 0U, 9U, 17U, 17U, 10U, 4U, 8U], multiCommands);
    }

    [Fact]
    public void Drops_repeated_positions_and_lines_that_collapse_to_one_tile_unit()
    {
        var (_, commands) = MvtEncoder.EncodeGeometry(Line((2, 2), (2.2, 2.1), (2, 10)));
        Assert.Equal([9U, 4U, 4U, 10U, 0U, 16U], commands);

        var tiny = Line((10.1, 10.1), (10.2, 10.3));
        Assert.Empty(MvtEncoder.EncodeGeometry(tiny).Commands);
        Assert.Empty(MvtEncoder.EncodeTile("rivers", [new TileFeature(tiny, [])]));
    }

    [Fact]
    public void Clips_a_line_to_every_tile_it_crosses_with_a_buffer()
    {
        // Crosses the meridian (the border of tiles x = 0 and x = 1 at zoom 1) and stays north of the equator.
        var river = new VectorFeature(Line((-10, 15), (10, 15)), [new("id", "river")]);

        var tiles = VectorTiler.Tile([river], "rivers", 0, 1);

        Assert.Equal([(0, 0, 0), (1, 0, 0), (1, 1, 0)], tiles.Keys.Order());
        var (_, extent, east) = TileTestReader.DecodeLayer(tiles[(1, 1, 0)]);
        var feature = Assert.Single(east);
        Assert.Equal(2, feature.Type);
        var line = Assert.Single(feature.Parts());
        Assert.Equal(-VectorTiler.DefaultBuffer, line.Min(p => p.X)); // cut at the buffer, not at lon −10
        Assert.Equal((long)Math.Round(((TileMath.WorldX(10) * 2) - 1) * extent), line.Max(p => p.X));
        var (_, _, west) = TileTestReader.DecodeLayer(tiles[(1, 0, 0)]);
        Assert.Equal(VectorTiler.DefaultBuffer, Assert.Single(Assert.Single(west).Parts()).Max(p => p.X - extent));
    }

    [Fact]
    public void Splits_a_line_that_leaves_a_tile_and_comes_back_into_two_parts()
    {
        // A "U" whose bottom dips into the tile below (south of the equator at zoom 1).
        var river = new VectorFeature(Line((10, 20), (10, -20), (30, -20), (30, 20)), [new("id", "u")]);

        var tiles = VectorTiler.Tile([river], "rivers", 1, 1);

        var (_, _, north) = TileTestReader.DecodeLayer(tiles[(1, 1, 0)]);
        Assert.Equal(2, Assert.Single(north).Parts().Count);
        var (_, _, south) = TileTestReader.DecodeLayer(tiles[(1, 1, 1)]);
        Assert.Single(Assert.Single(south).Parts());
    }

    [Fact]
    public void Simplifies_lines_by_one_tile_unit_per_zoom()
    {
        // A meander of 200 small zigzags: at zoom 0 one tile unit is ~10 km, at zoom 8 ~38 m.
        var points = Enumerable.Range(0, 201).Select(i => (X: 24 + (i * 0.005), Y: 45 + (i % 2 * 0.002))).ToArray();
        var river = new VectorFeature(Line(points), [new("id", "meander")]);

        var tiles = VectorTiler.Tile([river], "rivers", 0, 8);

        int Positions(int z) => tiles.Where(t => t.Key.Z == z)
            .Sum(t => TileTestReader.DecodeLayer(t.Value).Features.Sum(f => f.Parts().Sum(p => p.Count)));
        Assert.Equal(2, Positions(0));
        Assert.True(Positions(8) >= 200, $"zoom 8 kept {Positions(8)} positions");
    }

    [Fact]
    public void Tiles_a_multiline_that_repeats_a_part()
    {
        // ANAR's rivers have such features; the topology-preserving simplifier throws on them.
        var part = Line((24, 45), (24.5, 45.2), (25, 45));
        var river = new VectorFeature(Factory.CreateMultiLineString([part, (LineString)part.Copy()]), [new("id", "twice")]);

        var tiles = VectorTiler.Tile([river], "rivers", 0, 3);

        Assert.Equal(4, tiles.Count);
    }

    [Fact]
    public void Writes_lines_and_multilines_as_geojson()
    {
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            GeoJsonGeometry.Write(w, Line((24.123456, 45.1), (24.2, 45.2)), 4);
            w.WriteEndObject();
        }

        Assert.Equal("""{"geometry":{"type":"LineString","coordinates":[[24.1235,45.1],[24.2,45.2]]}}""", Encoding.UTF8.GetString(buffer.ToArray()));

        buffer.SetLength(0);
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            GeoJsonGeometry.Write(w, Factory.CreateMultiLineString([Line((1, 2), (3, 4)), Line((5, 6), (7, 8))]), 4);
            w.WriteEndObject();
        }

        Assert.Equal("""{"geometry":{"type":"MultiLineString","coordinates":[[[1,2],[3,4]],[[5,6],[7,8]]]}}""", Encoding.UTF8.GetString(buffer.ToArray()));
    }
}
