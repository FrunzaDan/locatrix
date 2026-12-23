using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Sources.Gtfs;

namespace Locatrix.Tests.Sources.Gtfs;

/// <summary>
/// The lines of <c>shapes.txt</c> under a feed's trips (ADR-0111), on small made-up feeds near 45° N, 25° E, where
/// 0.01° is about 786 m east or 1,112 m north.
/// </summary>
public sealed class TransitShapesTests
{
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);

    /// <summary>An L: 786 m east, then 1,112 m north; the straight way between its ends cuts the corner.</summary>
    private const string Corner = "S,45.00,25.00,1\nS,45.00,25.01,2\nS,45.01,25.01,3\n";

    [Fact]
    public void Trips_run_along_their_line_and_share_it()
    {
        // B is 20 m east of the corner street's middle; two trips an hour apart, one more without a shape.
        var feed = Read("A,45.00,25.00\nB,45.005,25.0102\nC,45.01,25.01\n", Corner,
            [("T1", "S", "08:00:00 A,08:05:00 B,08:10:00 C"), ("T2", "S", "09:00:00 A,09:05:00 B,09:10:00 C"), ("T3", "", "10:00:00 A,10:05:00 B,10:10:00 C")]);

        Assert.Equal([[2500000, 4500000, 1000, 0, 0, 1000]], feed.Shapes);
        Assert.Equal([0, 1342, 556], feed.Trips[0].Way!.Along); // 786 + 556, then the rest of the way north
        Assert.Same(feed.Trips[0].Way, feed.Trips[1].Way);
        Assert.Null(feed.Trips[2].Way);

        var packed = TransitTrips.Pack(feed.Trips);
        Assert.Equal([(0, 3), (null, 0)], packed.Patterns.Select(p => (p.Shape, p.Along?.Count ?? 0)));
        Assert.Equal([0, 0, 1], packed.Trips.Select(t => t[0]));
        Assert.Equal((1, "T3", false), Defect(feed, "transit.shape-none"));
        Assert.StartsWith("of 2 sequences", Assert.Single(feed.Defects, d => d.Code == "transit.shapes").What, StringComparison.Ordinal);
    }

    [Fact]
    public void A_feed_without_lines_is_as_before()
    {
        var feed = Read("A,45.00,25.00\nC,45.01,25.01\n", null, [("T1", null, "08:00:00 A,08:10:00 C")]);

        Assert.Empty(feed.Shapes);
        Assert.Null(Assert.Single(feed.Trips).Way);
        Assert.Empty(feed.Defects);
    }

    [Fact]
    public void A_street_driven_both_ways_keeps_the_order_of_the_stops()
    {
        // Out east for 1.57 km and back on the same street: A and B are passed twice, at the same distance.
        var feed = Read("A,45.00,25.00\nB,45.0001,25.01\nC,45.00,25.02\nB2,44.9999,25.01\nA2,45.00,25.0001\n",
            "S,45,25,1\nS,45,25.02,2\nS,45,25,3\n",
            [("T1", "S", "08:00:00 A,08:04:00 B,08:08:00 C,08:12:00 B2,08:16:00 A2")]);

        Assert.Equal([0, 786, 787, 786, 778], Assert.Single(feed.Trips).Way!.Along);
    }

    [Fact]
    public void Between_two_passes_as_near_the_times_decide()
    {
        // B is on the street out and back; from A it takes 12 minutes and on to C only 4, so it is passed on the way back.
        const string Stops = "A,45.00,25.00\nB,45.00,25.01\nC,45.00,25.0001\n";
        const string Line = "S,45,25,1\nS,45,25.02,2\nS,45,25,3\n";

        var back = Read(Stops, Line, [("T1", "S", "08:00:00 A,08:12:00 B,08:16:00 C")]);
        var there = Read(Stops, Line, [("T1", "S", "08:00:00 A,08:04:00 B,08:16:00 C")]);

        Assert.Equal([0, 2359, 778], Assert.Single(back.Trips).Way!.Along);
        Assert.Equal([0, 786, 2351], Assert.Single(there.Trips).Way!.Along);
    }

    [Fact]
    public void A_loop_ends_where_it_starts()
    {
        var feed = Read("A,45.00,25.00\nB,45.01,25.01\n", "S,45,25,1\nS,45,25.01,2\nS,45.01,25.01,3\nS,45.01,25,4\nS,45,25,5\n",
            [("T1", "S", "08:00:00 A,08:05:00 B,08:10:00 A")]);

        Assert.Equal([0, 1898, 1898], Assert.Single(feed.Trips).Way!.Along);
    }

    [Theory]
    [InlineData("transit.shape-missing", "X,45,25,1\nX,45.01,25.01,2\n")]
    [InlineData("transit.shape-unusable", "S,45,25,1\nS,45,25,2\n")] // one place only
    [InlineData("transit.shape-unusable", "S,45,25,1\nS,,25.01,2\nS,45.01,25.01,3\n")]
    [InlineData("transit.shape-far", "S,45,25,1\nS,45,25.01,2\n")] // stops 1.1 km short of C
    [InlineData("transit.shape-order", "S,45.01,25.01,1\nS,45.00,25.01,2\nS,45,25,3\n")] // runs the other way
    [InlineData("transit.shape-too-long", "S,45,25,1\nS,45.3,25,2\nS,45.01,25.01,3\n")] // 66 km in ten minutes
    public void A_line_that_does_not_fit_is_refused_and_reported(string code, string shapes)
    {
        var feed = Read("A,45.00,25.00\nC,45.01,25.01\n", shapes, [("T1", "S", "08:00:00 A,08:10:00 C")]);

        Assert.Empty(feed.Shapes);
        Assert.Null(Assert.Single(feed.Trips).Way);
        Assert.Equal((1, "S (A to C, 2 stops)", true), Defect(feed, code));
    }

    [Fact]
    public void A_broken_file_of_lines_leaves_the_trips_as_they_are()
    {
        var feed = Read("A,45.00,25.00\nC,45.01,25.01\n", "S,45,25,\"1\n", [("T1", "S", "08:00:00 A,08:10:00 C")]);

        Assert.Null(Assert.Single(feed.Trips).Way);
        Assert.True(Assert.Single(feed.Defects, d => d.Code == "transit.shapes-unreadable").IsWarning);
    }

    [Fact]
    public void Points_that_add_nothing_are_left_out_and_equal_lines_are_written_once()
    {
        // The second line is the first with a point 1 m off the street in the middle of it.
        var feed = Read("A,45.00,25.00\nC,45.01,25.01\n", Corner + "S2,45.00,25.00,1\nS2,45.00001,25.005,2\nS2,45.00,25.01,3\nS2,45.01,25.01,4\n",
            [("T1", "S", "08:00:00 A,08:10:00 C"), ("T2", "S2", "09:00:00 A,09:10:00 C")]);

        Assert.Equal(6, Assert.Single(feed.Shapes).Length);
        Assert.Single(TransitTrips.Pack(feed.Trips).Patterns);
    }

    [Fact]
    public void A_side_trip_on_the_same_street_is_not_lost_in_a_straight_line()
    {
        // East to 25.02, back to 25.01, on to 25.03: every point is on one straight line.
        var feed = Read("A,45.00,25.00\nB,45.00,25.03\n", "S,45,25,1\nS,45,25.02,2\nS,45,25.01,3\nS,45,25.03,4\n",
            [("T1", "S", "08:00:00 A,08:10:00 B")]);

        Assert.Equal([2500000, 4500000, 2000, 0, -1000, 0, 2000, 0], Assert.Single(feed.Shapes));
        Assert.Equal([0, 3931], Assert.Single(feed.Trips).Way!.Along);
    }

    [Fact]
    public void Distances_the_feed_gives_put_the_stops_on_the_line()
    {
        // On the street out and back, B is by its distance (kilometres here) on the way back, whatever the times say.
        const string Stops = "A,45.00,25.00\nB,45.00,25.01\nC,45.00,25.00\n";
        const string Line = "S,45,25,1,0\nS,45,25.02,2,1.6\nS,45,25,3,3.2\n";
        const string Trip = "08:00:00 A,08:04:00 B,08:16:00 C";

        Assert.Equal([0, 2359, 786], Assert.Single(Read(Stops, Line, [("T1", "S", Trip)], [0, 2.4, 3.2]).Trips).Way!.Along);
        // Distances that put B a kilometre away from its position are not used.
        Assert.Equal([0, 786, 2359], Assert.Single(Read(Stops, Line, [("T1", "S", Trip)], [0, 0.1, 3.2]).Trips).Way!.Along);
    }

    private static (int, string, bool) Defect(GtfsTransitFeed feed, string code)
    {
        var defect = Assert.Single(feed.Defects, d => d.Code == code);
        return (defect.Count, defect.Examples[0], defect.IsWarning);
    }

    /// <param name="shapes">Rows of <c>shapes.txt</c>; null: the feed has no such file.</param>
    /// <param name="trips">Each trip's id, shape and calls ("08:00:00 A,08:10:00 B"); a null shape: no such column.</param>
    private static GtfsTransitFeed Read(string stops, string? shapes, (string Id, string? Shape, string Calls)[] trips, double[]? travelled = null)
    {
        var times = new StringBuilder("trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled\n");
        foreach (var (id, _, calls) in trips)
        {
            foreach (var (call, i) in calls.Split(',').Select((c, i) => (c.Split(' '), i)))
            {
                times.Append(CultureInfo.InvariantCulture, $"{id},{call[0]},{call[0]},{call[1]},{i},{travelled?[i]}\n");
            }
        }

        var withShape = trips.Any(t => t.Shape is not null);
        List<(string, string)> files =
        [
            ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\n" + string.Concat(stops.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(s => $"{s.Split(',')[0]},{s}\n"))),
            ("routes.txt", "route_id,route_short_name,route_type\nR,1,3\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("trips.txt", $"route_id,service_id,trip_id{(withShape ? ",shape_id" : "")}\n" + string.Concat(trips.Select(t => $"R,WK,{t.Id}{(withShape ? "," + t.Shape : "")}\n"))),
            ("stop_times.txt", times.ToString()),
        ];
        if (shapes is not null)
        {
            files.Add(("shapes.txt", "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled\n" + shapes));
        }

        using var zip = GtfsTransitTests.Zip([.. files]);
        return GtfsTransit.Read(zip, BuildTime);
    }
}
