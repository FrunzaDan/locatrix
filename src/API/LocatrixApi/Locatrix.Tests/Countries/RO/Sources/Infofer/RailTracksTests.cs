using Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Tests.Sources.OsmRail;
using static Locatrix.Tests.Sources.OsmRail.RailSample;

namespace Locatrix.Tests.Countries.RO.Sources.Infofer;

/// <summary>
/// The track of the timetable's ways (ADR-0110) on a small railway: a line A–B–C–D of 5 km stretches along y = 0, and a
/// longer line from A by N back to C, whose rails leave at p and join again at q.
/// </summary>
public sealed class RailTracksTests
{
    private static readonly RailGraph Graph = new RailSample()
        .Node("a", 0, 0).Node("p", 1000, 0).Node("b", 5000, 0).Node("q", 9000, 0).Node("c", 10000, 0).Node("d", 15000, 0)
        .Node("n1", 2000, 1500).Node("n", 5000, 3000).Node("n2", 8000, 1500)
        .Track("a p b q c d").Track("p n1 n n2 q").Graph();

    private static readonly Dictionary<string, RailStopPoint> Positions = Places(("A", 0, 0), ("B", 5000, 0), ("C", 10000, 0), ("D", 15000, 0), ("N", 5000, 3000));

    /// <summary>The metres from A to C over N: two ends of 1 km and four slopes.</summary>
    private const int OverN = 12314;

    private static Dictionary<string, RailStopPoint> Places(params (string Code, double X, double Y)[] at) =>
        at.ToDictionary(p => p.Code, p => new RailStopPoint(p.Code, p.Code + "ville h.", "normal", Longitude(p.X), Latitude(p.Y)), StringComparer.Ordinal);

    /// <summary>A train from "A 5000 B 5000 (N) …": codes with the metres between them, a point passed without a stop in brackets.</summary>
    private static RailRun Run(string id, string points)
    {
        var metres = 0;
        var list = new List<RailPoint>();
        foreach (var word in points.Split(' '))
        {
            if (int.TryParse(word, out var m))
            {
                metres = m;
                continue;
            }

            list.Add(new RailPoint(word.Trim('(', ')'), "", null, null, word[0] != '(', metres));
        }

        return new RailRun(id, list);
    }

    private static Dictionary<string, RailWayTrack> Find(
        Dictionary<string, RailStopPoint> positions, IReadOnlyList<OsmRailStation> stations, params RailRun[] runs) =>
        RailTracks.Find(Graph, runs, RailPlaces.Find(Graph, runs, positions, stations)).ToDictionary(t => t.Way.Key, StringComparer.Ordinal);

    private static OsmRailStation Mapped(string code, double x) => new(code + "ville", Longitude(x), 45);

    [Fact]
    public void A_way_is_one_in_both_directions_with_the_trains_of_both()
    {
        var track = Assert.Single(Find(Positions, [], Run("there", "A 5000 (B) 5000 C"), Run("back", "C 5000 (B) 5000 A"))).Value;

        Assert.Equal(("A>B>C", 10000), (track.Way.Key, track.Way.Length));
        Assert.Equal(TrackCheck.Agrees, track.Check);
        Assert.Equal(["there", "back"], track.Trains);
    }

    [Fact]
    public void The_points_passed_tell_two_ways_between_the_same_stops_apart()
    {
        var tracks = Find(Positions, [], Run("1", "A 5000 (B) 5000 C"), Run("2", $"A 6157 (N) {OverN - 6157} C"));

        Assert.All(tracks.Values, t => Assert.Equal(TrackCheck.Agrees, t.Check));
        Assert.Equal(10000, tracks["A>B>C"].Route!.Metres, 1.0);
        Assert.InRange(tracks["A>N>C"].Route!.Metres, 12310, 12318);
    }

    [Fact]
    public void A_track_with_another_length_than_the_timetable_gives_is_not_published()
    {
        // The train goes over N, but the timetable names no point there: the shortest track is the wrong line.
        var track = Find(Positions, [], Run("1", $"A {OverN} C"))["A>C"];

        Assert.Equal((TrackCheck.Length, false), (track.Check, track.Published));
        Assert.Equal(10000 - OverN, track.Excess, 1.0);
    }

    [Theory]
    [InlineData(300, 5000, true)]
    [InlineData(-301, 5000, false)]
    [InlineData(999, 100_000, true)]
    [InlineData(1001, 100_000, false)]
    public void A_track_may_differ_by_300_metres_or_one_percent(double excess, double metres, bool within) =>
        Assert.Equal(within, RailTracks.Within(excess, metres));

    [Fact]
    public void A_station_off_along_the_line_is_put_where_the_metres_on_both_sides_agree()
    {
        var positions = Places(("A", 0, 0), ("B", 7000, 0), ("C", 10000, 0));
        RailRun[] runs = [Run("1", "A 5000 B 5000 C")];
        var places = RailPlaces.Find(Graph, runs, positions, []);

        var moved = Assert.Single(places.Moved);
        Assert.Equal(("B", false), (moved.After.Code, moved.ByMap));
        Assert.Equal(2000, moved.Metres, 1.0);
        Assert.Equal(Longitude(5000), places.Positions["B"].Longitude, 0.00001);
        Assert.All(RailTracks.Find(Graph, runs, places), t => Assert.Equal(TrackCheck.Agrees, t.Check));
    }

    [Fact]
    public async Task The_places_are_found_once_for_the_same_trains_and_again_when_anything_they_rest_on_changes()
    {
        var railway = new RailSample().Node("a", 0, 0).Node("b", 5000, 0).Node("c", 10000, 0).Track("a b c").Network();
        var positions = Places(("A", 0, 0), ("B", 7000, 0), ("C", 10000, 0));
        RailRun there = Run("1", "A 5000 B 5000 C"), back = Run("2", "C 5000 B 5000 A");
        Task<RailStationPlaces> Once(string extract, Dictionary<string, RailStopPoint> at, params RailRun[] runs) =>
            RailPlaces.FindOnceAsync(extract, railway, null, runs, at, TestContext.Current.CancellationToken);

        var first = await Once("x", positions, there, back);
        Assert.Equal(RailPlaces.Find(OsmRailSource.MainGraph(railway), [there, back], positions, []).Moved, first.Moved);
        Assert.Same(first, await Once("x", Places(("A", 0, 0), ("B", 7000, 0), ("C", 10000, 0)), back, there));

        Assert.NotSame(first, await Once("y", positions, there, back));
        Assert.Empty((await Once("x", Places(("A", 0, 0), ("B", 5000, 0), ("C", 10000, 0)), there, back)).Moved);
        var metres = await Once("x", positions, Run("1", "A 4000 B 6000 C"), Run("2", "C 6000 B 4000 A"));
        Assert.Equal(Longitude(4000), metres.Positions["B"].Longitude, 0.00001);
    }

    [Fact]
    public void Two_misplaced_stations_in_a_row_are_placed_together()
    {
        // Both 2 km too far on: the metres between them agree, so neither move alone would help.
        var places = RailPlaces.Find(Graph, [Run("1", "A 5000 B 5000 C 5000 D")], Places(("A", 0, 0), ("B", 7000, 0), ("C", 12000, 0), ("D", 15000, 0)), []);

        Assert.Equal(["B", "C"], places.Moved.Select(m => m.After.Code).Order(StringComparer.Ordinal));
        Assert.Equal(Longitude(10000), places.Positions["C"].Longitude, 0.00001);
    }

    [Fact]
    public void The_station_of_the_same_name_in_openstreetmap_comes_before_the_metres()
    {
        // At the end of its line B has metres on one side only: the map alone can tell.
        var places = RailPlaces.Find(Graph, [Run("1", "C 5000 B")], Places(("B", 7000, 0), ("C", 10000, 0)), [Mapped("B", 5010), Mapped("C", 10000)]);

        var moved = Assert.Single(places.Moved);
        Assert.True(moved.ByMap);
        Assert.Equal(Longitude(5010), moved.After.Longitude);
        Assert.Equal(["B", "C"], places.Confirmed.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void A_station_of_the_same_name_on_another_line_is_not_taken()
    {
        var positions = Places(("A", 0, 0), ("B", 5000, 0));
        positions["B"] = positions["B"] with { Name = "Bville h. (700)" };

        var places = RailPlaces.Find(Graph, [Run("1", "A 5000 B")], positions, [new OsmRailStation("Bville (900)", Longitude(5000), 45)]);

        Assert.DoesNotContain("B", places.Confirmed);
    }

    [Theory]
    [InlineData(400, TrackCheck.AgreesWithNeighbours)]
    [InlineData(2000, TrackCheck.Length)]
    public void Metres_given_to_the_wrong_side_of_a_station_two_maps_agree_on_are_accepted_when_few(int shift, TrackCheck check)
    {
        var tracks = Find(Positions, [Mapped("A", 0), Mapped("B", 5000), Mapped("C", 10000)], Run("1", $"A {5000 + shift} B {5000 - shift} C"));

        Assert.All(tracks.Values, t => Assert.Equal(check, t.Check));
    }

    [Fact]
    public void A_misplaced_point_passed_is_left_out_and_its_metres_counted()
    {
        // N stands for a post of the main line whose position is on the other one.
        var positions = Places(("A", 0, 0), ("P", 5000, 3000), ("C", 10000, 0));

        var track = Find(positions, [Mapped("P", 5000)], Run("1", "A 200 (P) 9800 C"))["A>P>C"];

        Assert.True(track.Published);
        Assert.Equal(10000, track.Route!.Metres, 1.0);
    }

    [Fact]
    public void A_stop_without_a_position_and_a_line_that_leads_nowhere_have_no_track()
    {
        var positions = Places(("A", 0, 0), ("B", 5000, 0), ("X", 5000, 90000));

        var tracks = Find(positions, [], Run("1", "A 5000 B 3000 Y"), Run("2", "A 9000 X"));

        Assert.Equal(
            (TrackCheck.Agrees, TrackCheck.NoPosition, TrackCheck.NoTrack), (tracks["A>B"].Check, tracks["B>Y"].Check, tracks["A>X"].Check));
    }

    [Fact]
    public void Legs_name_the_trains_of_the_unusual_way_and_tell_where_the_points_are()
    {
        var tracks = RailTracks.Find(Graph,
            [Run("1", "A 5000 (B) 5000 C"), Run("2", "C 5000 (B) 5000 A"), Run("3", $"A 6157 (N) {OverN - 6157} C")],
            new RailStationPlaces(Positions, new HashSet<string>(), []));

        var legs = RailTrackLegs.Of(Graph, tracks);

        Assert.Equal([null, "3"], legs.Select(l => l.Trains is null ? null : string.Join(' ', l.Trains)));
        Assert.All(legs, l => Assert.Equal(("A", "C"), (l.From, l.To)));
        Assert.Equal((10000, "B"), (legs[0].Metres, Assert.Single(legs[0].Via!).Station));
        Assert.Equal(5000, legs[0].Via![0].Metres, 2.0);
        Assert.Equal([25.0, 45.0], legs[0].Line[0]);
    }

    [Fact]
    public void Where_the_usual_way_has_no_track_every_leg_names_its_trains()
    {
        var tracks = RailTracks.Find(Graph,
            [Run("1", "A 9000 (B) 9000 C"), Run("2", "A 9000 (B) 9000 C"), Run("3", $"A 6157 (N) {OverN - 6157} C")],
            new RailStationPlaces(Positions, new HashSet<string>(), []));

        Assert.Equal(["3"], Assert.Single(RailTrackLegs.Of(Graph, tracks)).Trains!);
    }

    [Fact]
    public void A_long_stretch_is_cut_at_the_points_other_trains_name_on_it()
    {
        CountedTrain[] trains =
        [
            new("fast", "Op1", Run("fast", "A 10000 C").Points, 1), new("slow", "Op2", Run("slow", "C 5000 B 5000 A").Points, 0.5),
            new("north", "Op1", Run("north", $"A {OverN} C").Points, 1),
        ];

        var runs = RailTraffic.Refine(trains, _ => false);

        Assert.Equal(["A", "B", "C"], runs[0].Points.Select(p => p.Code));
        Assert.Equal([0, 5000, 5000], runs[0].Points.Select(p => p.Metres));
        Assert.Equal(["C", "B", "A"], runs[1].Points.Select(p => p.Code));
    }

    [Fact]
    public void Rails_two_pieces_share_are_drawn_once_with_the_trains_of_both()
    {
        // B–C and N–C run on the same rails from q on.
        CountedTrain[] trains = [new("1", "Op1", Run("1", "B 5000 C").Points, 3), new("2", "Op2", Run("2", $"C {OverN - 6157} N").Points, 1.25)];
        var pieces = RailTrafficOverlayBuilder.Pieces(Graph, trains, new RailStationPlaces(Positions, new HashSet<string>(), []));
        var lines = new RailLines(Graph, pieces.Select(p => p.Track.Route!), 2);

        var laid = RailTraffic.Lay(pieces, p => lines.Of(p.Track.Route!));

        Assert.Equal([3, 4.3, 1.3], laid.Select(l => l.TrainsPerWeekday));
        Assert.Equal(["Op1", "Op2"], laid[1].Operators);
        Assert.Equal((4000, 1000), (Math.Round(RailLines.Length(laid[0].Points)), Math.Round(RailLines.Length(laid[1].Points))));
    }

    [Theory]
    [InlineData(0.2, "under-10")]
    [InlineData(9.6, "10-20")]
    [InlineData(80, "80-plus")]
    public void Lines_are_classed_by_their_rounded_trains(double trains, string expected) =>
        Assert.Equal(expected, RailTrafficOverlayBuilder.ClassOf(trains));
}
