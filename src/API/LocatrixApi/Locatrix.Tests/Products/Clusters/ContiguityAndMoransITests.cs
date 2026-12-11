using System.Text.Json;
using Locatrix.BusinessLogic.Products.Clusters;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Products.Clusters;

/// <summary>Queen contiguity on small hand-made polygons, and Moran's I against the shared fixture (ADR-0086).</summary>
public class ContiguityAndMoransITests
{
    private static readonly GeometryFactory Factory = new();

    private static Polygon Square(double x, double y, double size = 1) =>
        Factory.CreatePolygon([new(x, y), new(x + size, y), new(x + size, y + size), new(x, y + size), new(x, y)]);

    [Fact]
    public void In_a_three_by_three_grid_the_centre_has_eight_neighbours_an_edge_five_and_a_corner_three()
    {
        string[] ids = [.. Enumerable.Range(0, 9).Select(i => $"P{i}")];
        var polygons = ids.Select((id, i) => (id, (Geometry)Square(i % 3, i / 3))).ToList();

        var neighbours = Contiguity.Queen(ids, polygons);

        Assert.Equal([0, 1, 2, 3, 5, 6, 7, 8], neighbours[4]);
        Assert.Equal([0, 2, 3, 4, 5], neighbours[1]);
        Assert.Equal([1, 3, 4], neighbours[0]);
        Assert.All(Enumerable.Range(0, 9), i => Assert.All(neighbours[i], j => Assert.Contains(i, neighbours[j])));
    }

    [Fact]
    public void A_shared_corner_counts_a_gap_does_not_and_an_island_and_a_place_without_a_polygon_have_none()
    {
        string[] ids = ["A", "B", "C", "D", "E"];
        List<(string, Geometry)> polygons =
        [
            ("A", Square(0, 0)),
            ("B", Square(1, 1)),       // touches A in one corner point: queen neighbours
            ("C", Square(2.5, 1)),     // a gap of 0.5 from B: not a neighbour
            ("D", Square(50, 50)),     // an island
            ("Z", Square(0, 1)),       // a polygon of a place that is not in the level: ignored
        ];

        var neighbours = Contiguity.Queen(ids, polygons);

        Assert.Equal([1], neighbours[0]);
        Assert.Equal([0], neighbours[1]);
        Assert.Empty(neighbours[2]);
        Assert.Empty(neighbours[3]);
        Assert.Empty(neighbours[4]);
    }

    [Fact]
    public void Several_polygons_of_one_place_are_one_place()
    {
        string[] ids = ["A", "B"];
        List<(string, Geometry)> polygons = [("A", Square(0, 0)), ("A", Square(10, 10)), ("B", Square(11, 10))];

        var neighbours = Contiguity.Queen(ids, polygons);

        Assert.Equal([1], neighbours[0]);
        Assert.Equal([0], neighbours[1]);
    }

    [Fact]
    public void Morans_I_reproduces_the_fixture_to_one_billionth()
    {
        using var document = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "analytics", "morans-fixture.json")));
        var root = document.RootElement;
        var ids = root.GetProperty("ids").EnumerateArray().Select(e => e.GetString()!).ToList();
        IReadOnlyList<IReadOnlyList<int>> neighbours =
            [.. ids.Select(id => (IReadOnlyList<int>)[.. root.GetProperty("neighbours").GetProperty(id).EnumerateArray().Select(e => ids.IndexOf(e.GetString()!)).Order()])];
        double[] values = [.. ids.Select(id => root.GetProperty("values").GetProperty(id) is { ValueKind: JsonValueKind.Number } v ? v.GetDouble() : double.NaN)];
        var expected = root.GetProperty("expected");

        var result = MoransI.Compute(values, neighbours);

        Assert.NotNull(result);
        Assert.Equal(expected.GetProperty("n").GetInt32(), result.N);
        Assert.Equal(expected.GetProperty("moransI").GetDouble(), result.I, 1e-9);
        Assert.Equal(expected.GetProperty("expectedI").GetDouble(), result.ExpectedI, 1e-9);
        Assert.Equal(expected.GetProperty("variance").GetDouble(), result.Variance, 1e-9);
        Assert.Equal(expected.GetProperty("zScore").GetDouble(), result.Z, 1e-9);
        Assert.Equal(expected.GetProperty("pValue").GetDouble(), result.P, 1e-9);
    }

    [Theory]
    [InlineData(0.0, 1.0)]
    [InlineData(1.0, 0.31731050786291415)]
    [InlineData(1.959963984540054, 0.05)]
    [InlineData(2.5758293035489004, 0.01)]
    [InlineData(-3.0, 0.0026997960632601866)]
    public void The_two_sided_normal_p_matches_known_values(double z, double p) => Assert.Equal(p, MoransI.TwoSidedP(z), 1e-12);

    [Fact]
    public void Constant_values_or_too_few_counted_places_have_no_statistic()
    {
        IReadOnlyList<IReadOnlyList<int>> line = [[1], [0, 2], [1]];

        Assert.Null(MoransI.Compute([1, 1, 1], line));
        Assert.Null(MoransI.Compute([1, 2, double.NaN], line));
    }
}
