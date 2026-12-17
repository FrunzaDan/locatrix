using Locatrix.BusinessLogic.Core.Geography;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;

namespace Locatrix.Tests.Core.Geography;

/// <summary>The compact point-in-area index answers exactly what a prepared geometry's Covers answers.</summary>
public class PointInAreaIndexTests
{
    [Fact]
    public void Covers_what_a_prepared_geometry_covers_on_real_polygons_with_holes_and_parts_at_vertices_edges_and_inside()
    {
        var random = new Random(20261214);
        var (inside, boundary, outside) = (0, 0, 0);
        foreach (var original in PackedGeometryTests.SamplePolygons())
        {
            var prepared = PreparedGeometryFactory.Prepare(original);
            var packed = new PointInAreaIndex(PackedGeometry.Pack(original));
            var unpacked = new PointInAreaIndex(original);
            var envelope = original.EnvelopeInternal;

            var points = new List<Coordinate>();
            var vertices = original.Coordinates;
            points.AddRange(vertices);
            points.AddRange(vertices.Zip(vertices.Skip(1), (p, q) => new Coordinate((p.X + q.X) / 2, (p.Y + q.Y) / 2)));
            points.AddRange(vertices.Select(v => new Coordinate(v.X + 1e-9, v.Y)));
            points.AddRange(vertices.Select(v => new Coordinate(v.X, envelope.MinY + (envelope.Height / 2))));
            for (var i = 0; i < 4000; i++)
            {
                points.Add(new Coordinate(envelope.MinX - 1e-4 + (random.NextDouble() * (envelope.Width + 2e-4)),
                    envelope.MinY - 1e-4 + (random.NextDouble() * (envelope.Height + 2e-4))));
            }

            points.Add(new Coordinate(envelope.MinX, envelope.MinY));
            points.Add(new Coordinate(envelope.MaxX, envelope.MaxY));

            foreach (var p in points)
            {
                var expected = prepared.Covers(original.Factory.CreatePoint(p));
                Assert.True(expected == packed.Covers(p), $"{p} in {original.GeometryType}: prepared says {expected}");
                Assert.Equal(expected, unpacked.Covers(p));
                if (!expected)
                {
                    outside++;
                }
                else if (original.Boundary.Distance(original.Factory.CreatePoint(p)) == 0)
                {
                    boundary++;
                }
                else
                {
                    inside++;
                }
            }
        }

        Assert.True(inside > 1000 && boundary > 100 && outside > 1000, $"{inside} inside, {boundary} on a boundary, {outside} outside");
    }

    [Fact]
    public void A_point_in_a_hole_is_outside_and_only_polygons_are_accepted()
    {
        var factory = new GeometryFactory();
        var shell = factory.CreateLinearRing([new(0, 0), new(10, 0), new(10, 10), new(0, 10), new(0, 0)]);
        var hole = factory.CreateLinearRing([new(4, 4), new(6, 4), new(6, 6), new(4, 6), new(4, 4)]);
        var index = new PointInAreaIndex(PackedGeometry.Pack(factory.CreatePolygon(shell, [hole])));

        Assert.True(index.Covers(new Coordinate(2, 2)));
        Assert.False(index.Covers(new Coordinate(5, 5)));
        Assert.True(index.Covers(new Coordinate(4, 5)));
        Assert.True(index.Covers(new Coordinate(10, 10)));
        Assert.False(index.Covers(new Coordinate(10.5, 5)));
        Assert.False(index.Covers(new Coordinate(double.NaN, 5)));
        Assert.False(new PointInAreaIndex(factory.CreatePolygon()).Covers(new Coordinate(0, 0)));
        Assert.Throws<ArgumentException>(() => new PointInAreaIndex(factory.CreatePoint(new Coordinate(1, 1))));
    }
}
