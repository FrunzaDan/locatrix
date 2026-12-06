using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Igsu;

/// <summary>Tile polygons are cut until MapLibre can draw each one (vertex segment and ring limits).</summary>
public class FloodDrawableTests
{
    private static readonly GeometryFactory Factory = new();

    [Fact]
    public void A_polygon_with_too_many_vertices_is_simplified_more_before_anything_is_cut()
    {
        // A 40,000-point circle of radius 2,000 units, on whole units like a tile polygon.
        var polygon = FloodTiler.OnGrid(Factory.CreatePolygon(Circle(2048, 2048, 2000, 40_000))).Single();
        Assert.True(polygon.NumPoints > FloodTiler.MaxVertices);

        var piece = Assert.Single(FloodTiler.Drawable(polygon));

        Assert.True(piece.NumPoints <= FloodTiler.MaxVertices && piece.IsValid);
        Assert.Equal(polygon.Area, piece.Area, polygon.Area * 0.001);
    }

    [Fact]
    public void A_polygon_simplification_cannot_shrink_is_cut_into_pieces_that_cover_it()
    {
        // A comb of 20,000 teeth, 20 units tall: too big for any tolerance up to 8 units.
        var top = Enumerable.Range(0, 20_000).SelectMany(i => new Coordinate[] { new(i * 2, 100), new((i * 2) + 1, 120) });
        Coordinate[] shell = [new(0, 0), new(40_000, 0), .. top.Reverse(), new(0, 0)];
        var polygon = Factory.CreatePolygon(shell);
        Assert.True(polygon.IsValid && polygon.NumPoints > FloodTiler.MaxVertices);

        var pieces = FloodTiler.Drawable(polygon).ToList();

        Assert.True(pieces.Count >= 2);
        Assert.All(pieces, p => Assert.True(p.NumPoints <= FloodTiler.MaxVertices && p.IsValid));
        Assert.All(pieces, p => Assert.All(p.Coordinates, c => Assert.True(c.X == Math.Round(c.X) && c.Y == Math.Round(c.Y))));
        Assert.Equal(polygon.Area, pieces.Sum(p => p.Area), polygon.Area * 0.001);
    }

    [Fact]
    public void A_polygon_with_too_many_holes_is_cut_so_no_hole_is_dropped()
    {
        // A 4,000-unit square with 30 × 30 = 900 square holes.
        var holes = new List<LinearRing>();
        for (var i = 0; i < 30; i++)
        {
            for (var j = 0; j < 30; j++)
            {
                double x = 100 + (i * 128), y = 100 + (j * 128);
                holes.Add(Factory.CreateLinearRing([new(x, y), new(x + 40, y), new(x + 40, y + 40), new(x, y + 40), new(x, y)]));
            }
        }

        var polygon = Factory.CreatePolygon(
            Factory.CreateLinearRing([new(0, 0), new(4000, 0), new(4000, 4000), new(0, 4000), new(0, 0)]), [.. holes]);

        var pieces = FloodTiler.Drawable(polygon).ToList();

        Assert.All(pieces, p => Assert.True(p.NumInteriorRings + 1 <= FloodTiler.MaxRings));
        Assert.Equal(polygon.Area, pieces.Sum(p => p.Area), 1e-6);
    }

    [Fact]
    public void A_small_polygon_is_left_as_it_is()
    {
        var polygon = Factory.CreatePolygon(Circle(100, 100, 50, 64));

        Assert.Same(polygon, Assert.Single(FloodTiler.Drawable(polygon)));
    }

    private static Coordinate[] Circle(double cx, double cy, double r, int n) =>
        [.. Enumerable.Range(0, n).Select(i => new Coordinate(cx + (r * Math.Cos(2 * Math.PI * i / n)), cy + (r * Math.Sin(2 * Math.PI * i / n)))),
            new Coordinate(cx + r, cy)];
}
