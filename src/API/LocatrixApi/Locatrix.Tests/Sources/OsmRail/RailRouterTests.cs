using Locatrix.BusinessLogic.Sources.OsmRail;
using static Locatrix.Tests.Sources.OsmRail.RailSample;

namespace Locatrix.Tests.Sources.OsmRail;

/// <summary>Routes along small railways (ADR-0110): through shared nodes only, never back from a switch, past the points asked for.</summary>
public sealed class RailRouterTests
{
    /// <summary>A line a–d of 9 km, and one that crosses it over a bridge without a shared node.</summary>
    private static RailSample Line() => new RailSample()
        .Node("a", 0, 0).Node("b", 3000, 0).Node("c", 6000, 0).Node("d", 9000, 0).Node("n", 4500, 2000).Node("s", 4500, -2000)
        .Track("a b").Track("d c b").Track("n s");

    /// <summary>
    /// A main line w–e with a longer line that leaves it at p, passes 1.5 km further north and joins it again at q.
    /// </summary>
    private static RailSample TwoWays() => new RailSample()
        .Node("w", 0, 0).Node("p", 1000, 0).Node("m", 3000, 0).Node("q", 5000, 0).Node("e", 6000, 0)
        .Node("n1", 2000, 700).Node("n2", 3000, 1500).Node("n3", 4000, 700)
        .Track("w p m q e").Track("p n1 n2 n3 q");

    [Fact]
    public void A_route_goes_on_where_two_tracks_share_a_node_in_both_directions()
    {
        var line = Line();
        var router = new RailRouter(line.Graph());

        var there = router.Find([At(500, 20), At(8000, -10)])!;
        var back = router.Find([At(8000, -10), At(500, 20)])!;

        Assert.Equal(("b c", "c b"), (line.Names(there), line.Names(back)));
        Assert.Equal(7500, there.Metres, 0.5);
        Assert.Equal(there.Metres, back.Metres, 6);
        Assert.Equal((Longitude(500), 45), (there.Points[0].Longitude, there.Points[0].Latitude));
    }

    [Fact]
    public void Tracks_that_only_cross_on_the_map_are_not_joined()
    {
        Assert.Null(new RailRouter(Line().Graph()).Find([At(500, 0), At(4500, 1900)]));
    }

    [Fact]
    public void A_point_without_a_track_near_it_has_no_route()
    {
        Assert.Null(new RailRouter(Line().Graph()).Find([At(0, 9000), At(8000, 0)]));
    }

    [Fact]
    public void A_track_further_away_is_taken_only_when_none_is_near()
    {
        var route = new RailRouter(Line().Graph()).Find([At(500, 2000), At(8000, 0)])!;

        Assert.Equal(2000, route.Points[0].Offset, 1.0);
        Assert.Equal(7500, route.Metres, 0.5);
    }

    [Fact]
    public void The_running_line_is_taken_rather_than_the_yard_beside_it()
    {
        // The yard track is a little shorter and nearer to both points.
        var station = new RailSample()
            .Node("a", 0, 0).Node("b", 1000, 0).Node("m", 2000, -60).Node("c", 3000, 0).Node("d", 4000, 0).Node("y", 2000, 5)
            .Track("a b m c d").Track("b y c", "yard");

        Assert.Equal("b m c", station.Names(new RailRouter(station.Graph()).Find([At(100, 5), At(3900, 5)])));
    }

    [Fact]
    public void A_train_cannot_go_from_one_branch_of_a_switch_to_the_other()
    {
        // From the foot f a switch at s leads to both branches; between the branches there is no way but back through f.
        var fork = new RailSample().Node("f", 0, 0).Node("s", 1000, 0).Node("u", 3000, 300).Node("v", 3000, -300).Track("f s u").Track("s v");
        var router = new RailRouter(fork.Graph()) { Radius = 100 };

        Assert.Equal("s", fork.Names(router.Find([At(100, 0), At(2900, 285)])));
        Assert.Null(router.Find([At(2900, 285), At(2900, -285)]));
    }

    [Fact]
    public void A_train_may_turn_back_at_a_point_it_passes()
    {
        var fork = new RailSample().Node("f", 0, 0).Node("s", 1000, 0).Node("u", 3000, 300).Node("v", 3000, -300).Track("f s u").Track("s v");
        var route = new RailRouter(fork.Graph()) { Radius = 100 }.Find([At(2900, 285), At(200, 0), At(2900, -285)])!;

        Assert.Equal(1, route.Reversals);
        Assert.Equal("s s", fork.Names(route));
        Assert.Equal(route.Lengths[0], route.Lengths[1], 0.5);
    }

    [Fact]
    public void The_points_passed_choose_between_two_ways()
    {
        var ways = TwoWays();
        var router = new RailRouter(ways.Graph());

        Assert.Equal("p m q", ways.Names(router.Find([At(0, 0), At(6000, 0)])));
        Assert.Equal("p n1 n2 n3 q", ways.Names(router.Find([At(0, 0), At(3000, 1450), At(6000, 0)])));
    }

    [Fact]
    public void Of_two_tracks_side_by_side_the_one_of_an_earlier_route_is_taken()
    {
        var pair = new RailSample()
            .Node("a", 0, 0).Node("b", 1000, 0).Node("n1", 1100, 4).Node("n2", 4900, 4).Node("s1", 1100, -4).Node("s2", 4900, -4)
            .Node("c", 5000, 0).Node("d", 6000, 0)
            .Track("a b n1 n2 c d").Track("b s1 s2 c");
        var router = new RailRouter(pair.Graph());
        var north = router.Find([At(0, 0), At(3000, 30), At(6000, 0)])!;
        Assert.Equal("b n1 n2 c", pair.Names(north));

        router.Prefer(north);
        Assert.Equal("b n1 n2 c", pair.Names(router.Find([At(0, 0), At(3000, -8), At(6000, 0)])));
    }

    [Fact]
    public void Near_gives_one_place_per_track_that_passes_nearest_first()
    {
        var near = TwoWays().Graph().Near(Longitude(1500), Latitude(100), 1200);

        Assert.Equal([100, 205], near.Select(p => Math.Round(p.Offset)));
    }

    [Fact]
    public void Lines_share_their_points_keep_their_ends_and_stay_on_the_track()
    {
        // A long bend of short pieces, used by two routes of different length.
        var bend = new RailSample();
        var names = new List<string>();
        for (var i = 0; i <= 60; i++)
        {
            var angle = i / 60.0 * Math.PI / 2;
            bend.Node($"n{i}", 3000 * Math.Sin(angle), 3000 * (1 - Math.Cos(angle)));
            names.Add($"n{i}");
        }

        var graph = bend.Track(string.Join(' ', names)).Graph();
        var router = new RailRouter(graph);
        var whole = router.Find([At(0, 0), At(3000, 3000)])!;
        var part = router.Find([At(800, 120), At(3000, 3000)])!;
        var lines = new RailLines(graph, [whole, part], tolerance: 2);
        var (a, b) = (lines.Of(whole), lines.Of(part));

        Assert.InRange(a.Count, 10, 40);
        Assert.Equal([25.0, 45.0], a[0]);
        Assert.Equal([Math.Round(Longitude(3000), 5), Math.Round(Latitude(3000), 5)], a[^1]);
        // Every point of the shorter line but its own first is one of the longer line's.
        Assert.All(b.Skip(1), p => Assert.Contains(a, q => q[0] == p[0] && q[1] == p[1]));
        // Every node of the track lies within the tolerance (and the rounding) of the line.
        Assert.All(whole.Nodes, n =>
        {
            var (x, y) = graph.Position(n);
            Assert.True(a.Zip(a.Skip(1)).Min(s => Geodesy.MetresToSegment(x, y, s.First[0], s.First[1], s.Second[0], s.Second[1]).Metres) < 3.5);
        });
        Assert.Equal(whole.Metres, RailLines.Length(a), whole.Metres * 0.002);
    }
}
