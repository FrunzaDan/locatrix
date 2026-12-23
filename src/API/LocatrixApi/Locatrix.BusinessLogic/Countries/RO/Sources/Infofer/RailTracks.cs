using Locatrix.BusinessLogic.Sources.OsmRail;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>Whether a way's track is published, and on what ground.</summary>
public enum TrackCheck
{
    /// <summary>The track is as long as the timetable says.</summary>
    Agrees,

    /// <summary>
    /// It is not, but together with the ways beside it, it is, and OpenStreetMap has both its stations where the route puts
    /// them: the timetable gives metres of one side of a halt to the other.
    /// </summary>
    AgreesWithNeighbours,

    /// <summary>The track found is longer or shorter than the timetable says.</summary>
    Length,

    /// <summary>No track joins its points.</summary>
    NoTrack,

    /// <summary>One of its two stations has no position.</summary>
    NoPosition,
}

/// <summary>A way of the timetable with the track found for it.</summary>
/// <param name="Route">The track; null when none was found.</param>
/// <param name="Passed">The codes of <see cref="RailWay.Codes"/> the route was made to pass; the others have no position or a wrong one.</param>
/// <param name="Trains">The trains that take the way.</param>
public sealed record RailWayTrack(RailWay Way, RailRoute? Route, IReadOnlyList<string> Passed, IReadOnlyList<string> Trains, TrackCheck Check)
{
    /// <summary>Metres the track is longer than the timetable says (negative: shorter).</summary>
    public double Excess => Route is { } route ? route.Metres - Way.Length : double.NaN;

    public bool Published => Check is TrackCheck.Agrees or TrackCheck.AgreesWithNeighbours;
}

/// <summary>
/// Finds the track of every way the trains go (ADR-0110). The timetable names the points a train passes and the metres
/// between them; the route is the shortest track through those points, and it is accepted only when it is as long as the
/// timetable says. What that means was read from the 2,328 ways of 2026-27 that have a track, with the misplaced stations put
/// right (<see cref="RailPlaces"/>): half of them differ by less than 66 m, 90% by less than 263 m. A way that differs by a
/// little more is accepted when it agrees together with the ways beside it and two maps have its stations at the same place.
/// </summary>
public static class RailTracks
{
    /// <summary>
    /// The metres a track may differ from the timetable's: a station is a point on the map and a few hundred metres of
    /// platforms and switches on the ground, at both ends. A wrong line between two points differs by more.
    /// </summary>
    public const double ToleranceMetres = 300;

    /// <summary>The same as a share of the way, for the long ones: two measurements of 100 km of curves.</summary>
    public const double ToleranceShare = 0.01;

    /// <summary>
    /// The same for a way right together with the ways beside it, between two stations OpenStreetMap confirms. Beyond it the
    /// timetable and the maps contradict each other, and nothing is drawn.
    /// </summary>
    public const double ConfirmedToleranceMetres = 500;

    /// <summary>How many ways on either side may explain a station's misplaced position.</summary>
    public const int Neighbours = 3;

    /// <summary>Two routes between the same stops are one when they stay this close (metres): two tracks of one line.</summary>
    public const double SameRouteMetres = 30;

    /// <summary>At most this many pairs of points are tried when leaving out one is not enough.</summary>
    private const int MaxPairs = 2000;

    /// <summary>Whether a difference of metres is within what two measurements of a way of that length may differ by.</summary>
    public static bool Within(double excess, double metres) => Math.Abs(excess) <= Math.Max(ToleranceMetres, ToleranceShare * metres);

    /// <summary>The track of each way the runs take, the way most trains take first.</summary>
    /// <param name="places">Where the stations are (<see cref="RailPlaces"/>).</param>
    public static IReadOnlyList<RailWayTrack> Find(
        RailGraph graph, IReadOnlyList<RailRun> runs, RailStationPlaces places)
    {
        ArgumentNullException.ThrowIfNull(graph);
        ArgumentNullException.ThrowIfNull(runs);
        ArgumentNullException.ThrowIfNull(places);
        var router = new RailRouter(graph);
        var tracks = new Dictionary<string, RailWayTrack>(StringComparer.Ordinal);
        foreach (var group in runs.SelectMany(r => r.Ways.Select(w => (Way: w, r.Id))).GroupBy(w => w.Way.Key, StringComparer.Ordinal)
                     .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal))
        {
            var track = Route(router, group.First().Way, [.. group.Select(g => g.Id).Distinct(StringComparer.Ordinal)], places.Positions);
            tracks[group.Key] = track;
            if (track is { Check: TrackCheck.Agrees, Route: { } route })
            {
                router.Prefer(route);
            }
        }

        foreach (var key in runs.SelectMany(r => ExplainedByNeighbours(r, tracks, places.Confirmed)).ToHashSet(StringComparer.Ordinal))
        {
            tracks[key] = tracks[key] with { Check = TrackCheck.AgreesWithNeighbours };
        }

        return [.. tracks.Values];
    }

    private static RailWayTrack Route(
        RailRouter router, RailWay way, IReadOnlyList<string> trains, IReadOnlyDictionary<string, RailStopPoint> positions)
    {
        if (!positions.ContainsKey(way.From) || !positions.ContainsKey(way.To))
        {
            return new RailWayTrack(way, null, [], trains, TrackCheck.NoPosition);
        }

        var passed = way.Codes.Where(positions.ContainsKey).ToList();
        var best = Through(passed);
        if (best.Check != TrackCheck.Agrees)
        {
            // A misplaced point sends the route astray: leave out one, then two, and take the track that agrees best.
            var inner = Enumerable.Range(1, passed.Count - 2).ToList();
            var pairs = inner.SelectMany(a => inner.Where(b => b > a).Select(b => (int[])[a, b]));
            foreach (var tries in (IEnumerable<int[]>[])[inner.Select(i => (int[])[i]), pairs.Take(MaxPairs)])
            {
                var without = tries.Select(left => Through([.. passed.Where((_, i) => !left.Contains(i))]))
                    .Where(t => t.Route is not null).MinBy(t => Math.Abs(t.Excess));
                if (without is not null && (without.Check == TrackCheck.Agrees || best.Route is null))
                {
                    best = without;
                }

                if (best.Check == TrackCheck.Agrees)
                {
                    break;
                }
            }
        }

        return best;

        RailWayTrack Through(IReadOnlyList<string> codes)
        {
            var points = new List<RoutePoint>();
            double metres = 0;
            for (int i = 0, next = 0; i < way.Codes.Count; i++)
            {
                metres += way.Metres[i];
                if (next < codes.Count && way.Codes[i] == codes[next])
                {
                    var position = positions[codes[next++]];
                    points.Add(new RoutePoint(position.Longitude, position.Latitude, metres));
                    metres = 0;
                }
            }

            var route = router.Find(points);
            return new RailWayTrack(way, route, codes, trains,
                route is null ? TrackCheck.NoTrack : Within(route.Metres - way.Length, way.Length) ? TrackCheck.Agrees : TrackCheck.Length);
        }
    }

    /// <summary>
    /// The ways of a run that are too long or too short alone but right together with up to <see cref="Neighbours"/> ways on
    /// either side: then the line is the train's and only a station's place on it is off. The sum may differ by what the way
    /// itself may, not by more for being longer.
    /// </summary>
    private static IEnumerable<string> ExplainedByNeighbours(RailRun run, Dictionary<string, RailWayTrack> tracks, IReadOnlySet<string> confirmed)
    {
        var ways = run.Ways.Select(w => tracks[w.Key]).ToList();
        for (var i = 0; i < ways.Count; i++)
        {
            if (ways[i].Check == TrackCheck.Length && Math.Abs(ways[i].Excess) <= ConfirmedToleranceMetres && confirmed.Contains(ways[i].Way.From) && confirmed.Contains(ways[i].Way.To) && Explained(i))
            {
                yield return ways[i].Way.Key;
            }
        }

        bool Explained(int i)
        {
            for (var first = i; first >= Math.Max(0, i - Neighbours); first--)
            {
                for (var last = i; last <= Math.Min(ways.Count - 1, i + Neighbours); last++)
                {
                    // A way without a track gives NaN, which agrees with nothing.
                    if (last > first && Within(ways.Skip(first).Take(last - first + 1).Sum(w => w.Excess), ways[i].Way.Length))
                    {
                        return true;
                    }
                }
            }

            return false;
        }
    }
}
