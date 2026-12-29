using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Geography;

public class PlacePolygonsTests
{
    private static readonly GeometryFactory Laea = new(new PrecisionModel(), 3035);

    private static Geometry Box(double x1, double x2) => Laea.ToGeometry(new Envelope(x1, x2, 0, 1000));

    [Fact]
    public void Counts_ground_under_two_areas_once_and_leaves_out_places_with_none()
    {
        var places = new Dictionary<string, Geometry> { ["a"] = Box(0, 2000), ["b"] = Box(2000, 4000), ["c"] = Box(4000, 6000) };

        var km2 = PlacePolygons.SquareKmInside([Box(500, 1500), Box(1000, 2500)], places, TestContext.Current.CancellationToken);

        Assert.Equal(1.5, km2["a"], 9);
        Assert.Equal(0.5, km2["b"], 9);
        Assert.False(km2.ContainsKey("c"));
    }

    [Fact]
    public void Keeps_the_areas_of_a_mixed_shape()
    {
        var mixed = Laea.CreateGeometryCollection([Box(0, 1000), Laea.CreateLineString([new Coordinate(0, 0), new Coordinate(5, 5)]), Laea.CreatePoint(new Coordinate(1, 1))]);

        Assert.Equal(1_000_000, Assert.Single(PlacePolygons.Areas(mixed)).Area);
        Assert.Equal(1_500_000, PlacePolygons.Merge([.. PlacePolygons.Areas(mixed), .. PlacePolygons.Areas(Box(500, 1500))]).Area);
    }

    [Fact]
    public void Adds_places_up_to_their_parent_and_the_country_and_invents_no_zero()
    {
        var values = PlaceSums.Observations("x", "2021", new Dictionary<string, double> { ["RO_1017"] = 1.23456, ["RO_1213"] = 2 }, TestGeography.Create(), 2).ToList();

        Assert.Equal(1.23, values.Single(v => v.GeoId == "RO_1017").Value);
        Assert.Equal(3.23, values.Single(v => v.GeoId == "RO").Value);
        Assert.DoesNotContain(values, v => v.Value == 0);
    }

    [Fact]
    public void Projects_to_the_equal_area_grid_and_back()
    {
        var point = new GeometryFactory(new PrecisionModel(), 4326).CreatePoint(new Coordinate(26.1, 44.43));
        var back = (Point)Laea3035.Unproject(Laea3035.Project(point));
        Assert.Equal((26.1, 44.43), (Math.Round(back.X, 8), Math.Round(back.Y, 8)));
    }
}
