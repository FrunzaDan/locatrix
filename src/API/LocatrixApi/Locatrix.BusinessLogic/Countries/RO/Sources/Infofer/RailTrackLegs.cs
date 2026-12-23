using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Timetables;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>Writes the tracks found as the legs of <c>timetables/&lt;CC&gt;.tracks.json</c> (<see cref="TimetableLeg"/>).</summary>
public static class RailTrackLegs
{
    /// <summary>
    /// How far a line may lie from the track it is made from, in metres: about a pixel at zoom 15, the closest the basemap
    /// is drawn from its own data.
    /// </summary>
    public const double LineTolerance = 2;

    /// <summary>
    /// The legs of the published tracks, by their stations. Ways between the same two stations that run on the same line are
    /// one leg; of several, the one most trains take is the usual one and has no trains listed. Where that one has no track,
    /// every leg of the pair names its trains, so that no train is drawn on another's way.
    /// </summary>
    public static IReadOnlyList<TimetableLeg> Of(RailGraph graph, IReadOnlyList<RailWayTrack> tracks)
    {
        ArgumentNullException.ThrowIfNull(tracks);
        var published = tracks.Where(t => t.Published).ToList();
        var lines = new RailLines(graph, published.Select(t => t.Route!), LineTolerance);
        var legs = new List<TimetableLeg>();
        foreach (var pair in tracks.GroupBy(t => (t.Way.From, t.Way.To)).OrderBy(p => p.Key.From, StringComparer.Ordinal).ThenBy(p => p.Key.To, StringComparer.Ordinal))
        {
            var ways = pair.OrderByDescending(t => t.Trains.Count).ThenBy(t => t.Way.Key, StringComparer.Ordinal).ToList();
            var routes = new List<(RailWayTrack Main, IReadOnlyList<double[]> Line, List<RailWayTrack> Ways)>();
            foreach (var way in ways.Where(w => w.Published))
            {
                var line = lines.Of(way.Route!);
                if (routes.FirstOrDefault(r => SameRoute(r.Line, line)) is { Ways: { } same })
                {
                    same.Add(way);
                }
                else
                {
                    routes.Add((way, line, [way]));
                }
            }

            foreach (var (main, line, same) in routes)
            {
                var via = Via(same, line);
                legs.Add(new TimetableLeg(
                    main.Way.From, main.Way.To, main.Way.Length, line,
                    main == ways[0] ? null : [.. same.SelectMany(w => w.Trains).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)],
                    via.Count == 0 ? null : via));
            }
        }

        return legs;
    }

    /// <summary>Whether two lines never lie further than <see cref="RailTracks.SameRouteMetres"/> from each other.</summary>
    public static bool SameRoute(IReadOnlyList<double[]> a, IReadOnlyList<double[]> b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        return Near(a, b) && Near(b, a);

        static bool Near(IReadOnlyList<double[]> points, IReadOnlyList<double[]> line) => points.All(p =>
            line.Zip(line.Skip(1)).Any(s =>
                Geodesy.MetresToSegment(p[0], p[1], s.First[0], s.First[1], s.Second[0], s.Second[1]).Metres <= RailTracks.SameRouteMetres));
    }

    /// <summary>
    /// The points passed by the ways that share a line, with their metres along it. A point is where its position puts it when
    /// that agrees with the timetable's metres, else at its share of them: the timetable knows better how far along the line a
    /// halt is than a position that contradicts it.
    /// </summary>
    private static List<TimetableVia> Via(IReadOnlyList<RailWayTrack> ways, IReadOnlyList<double[]> line)
    {
        var length = RailLines.Length(line);
        var places = new Dictionary<string, double>(StringComparer.Ordinal);
        foreach (var track in ways)
        {
            var way = track.Way;
            var route = track.Route!;
            var placed = new Dictionary<string, double>(StringComparer.Ordinal);
            var along = 0.0;
            for (var i = 0; i < track.Passed.Count; i++)
            {
                along += i == 0 ? 0 : route.Lengths[i - 1];
                placed.TryAdd(track.Passed[i], along / route.Metres);
            }

            double timetable = 0;
            var shares = new List<(string Code, double Share, double Place)>();
            for (var i = 1; i < way.Codes.Count - 1; i++)
            {
                timetable += way.Metres[i];
                var share = way.Length == 0 ? 0 : timetable / way.Length;
                var agrees = placed.TryGetValue(way.Codes[i], out var place) && Math.Abs(place - share) * length <= RailTracks.ToleranceMetres;
                shares.Add((way.Codes[i], share, agrees ? place : share));
            }

            // Mixed places must stay in the order the train passes them.
            var ordered = shares.Zip(shares.Skip(1), (a, b) => a.Place <= b.Place).All(o => o);
            foreach (var (code, share, place) in shares)
            {
                places.TryAdd(code, ordered ? place : share);
            }
        }

        return [.. places.Select(p => new TimetableVia(p.Key, (int)Math.Round(p.Value * length)))
            .OrderBy(v => v.Metres).ThenBy(v => v.Station, StringComparer.Ordinal)];
    }
}
