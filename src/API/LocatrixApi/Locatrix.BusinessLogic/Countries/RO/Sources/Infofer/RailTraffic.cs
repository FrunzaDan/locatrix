namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>A train to count on the lines: its points and what it counts for on an average weekday.</summary>
public sealed record CountedTrain(string Id, string Operator, IReadOnlyList<RailPoint> Points, double PerWeekday);

/// <summary>
/// The piece of railway between two neighbouring timing points with the trains that use it, both directions together.
/// </summary>
/// <param name="TrainsPerWeekday">The trains that pass on an average weekday; a train that passes twice counts twice.</param>
public sealed record RailPiece(RailWayTrack Track, double TrainsPerWeekday, IReadOnlyList<string> Operators);

/// <summary>A line on the map with the pieces of railway that lie on it, the busiest first, and all their trains.</summary>
public sealed record RailTrafficLine(IReadOnlyList<RailPiece> Pieces, IReadOnlyList<double[]> Points)
{
    public double TrainsPerWeekday { get; } = Math.Round(Pieces.Sum(p => p.TrainsPerWeekday), 1, MidpointRounding.AwayFromZero);

    public IReadOnlyList<string> Operators { get; } =
        [.. Pieces.SelectMany(p => p.Operators).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)];
}

/// <summary>
/// Counts the trains on every piece of railway. Trains do not list the same points: a fast one leaves out halts a slow one
/// names, so its stretch A–C and the other's A–B and B–C are the same rails. A stretch is therefore cut at the points other
/// trains name on it, found by the timetable's own metres: the shorter stretches that add up to it.
/// </summary>
public static class RailTraffic
{
    /// <summary>How many metres a stretch may differ from the sum of the shorter ones it is cut into (their metres are rounded).</summary>
    public const int SameMetres = 10;

    /// <summary>
    /// The trains with every point as a stop: without the points left out (no position, or a misplaced one), and with the
    /// points of other trains on their stretches.
    /// </summary>
    public static IReadOnlyList<RailRun> Refine(IReadOnlyList<CountedTrain> trains, Func<string, bool> leftOut)
    {
        ArgumentNullException.ThrowIfNull(trains);
        ArgumentNullException.ThrowIfNull(leftOut);
        var runs = trains.Select(t => (t.Id, t.PerWeekday, Points: Merge(t.Points, leftOut))).ToList();
        var stretches = new Dictionary<(string, string), int>();
        foreach (var points in runs.Select(r => r.Points))
        {
            for (var i = 1; i < points.Count; i++)
            {
                stretches.TryAdd(Pair(points[i - 1].Code, points[i].Code), points[i].Metres);
            }
        }

        var neighbours = stretches.SelectMany(s => ((string From, string To, int Metres)[])[(s.Key.Item1, s.Key.Item2, s.Value), (s.Key.Item2, s.Key.Item1, s.Value)])
            .OrderBy(s => s.To, StringComparer.Ordinal).ToLookup(s => s.From, StringComparer.Ordinal);

        // From the shortest up, so that the pieces a stretch is cut into are cut already.
        var pieces = new Dictionary<(string, string), IReadOnlyList<(string Code, int Metres)>>();
        foreach (var (pair, metres) in stretches.OrderBy(s => s.Value).ThenBy(s => s.Key.Item1, StringComparer.Ordinal).ThenBy(s => s.Key.Item2, StringComparer.Ordinal))
        {
            pieces[pair] = Cut(pair.Item1, pair.Item2, metres) is { } cut
                ? [.. cut.SelectMany(c => Between(c.From, c.To))]
                : [(pair.Item2, metres)];
        }

        return
        [
            .. runs.Where(r => r.Points.Count > 1).Select(r => new RailRun(r.Id,
                [
                    Stop(r.Points[0].Code, 0),
                    .. Enumerable.Range(1, r.Points.Count - 1).SelectMany(i => Between(r.Points[i - 1].Code, r.Points[i].Code)).Select(p => Stop(p.Code, p.Metres)),
                ], r.PerWeekday)),
        ];

        // The points after `from` up to `to`, with the metres from the one before.
        IReadOnlyList<(string Code, int Metres)> Between(string from, string to)
        {
            var pair = Pair(from, to);
            var forward = pieces[pair];
            if (pair.Item1 == from)
            {
                return forward;
            }

            var codes = forward.Select(p => p.Code).Prepend(to).ToList();
            return [.. Enumerable.Range(0, forward.Count).Reverse().Select(i => (codes[i], forward[i].Metres))];
        }

        // The shortest way from one end to the other over shorter stretches, when it is as long as the stretch.
        List<(string From, string To)>? Cut(string from, string to, int metres)
        {
            var best = new Dictionary<string, (int Metres, string Before)>(StringComparer.Ordinal) { [from] = (0, "") };
            var queue = new PriorityQueue<string, int>([(from, 0)]);
            while (queue.TryDequeue(out var at, out var far))
            {
                if (at == to)
                {
                    break;
                }

                foreach (var next in neighbours[at])
                {
                    var total = far + next.Metres;
                    if (next.Metres < metres && total <= metres + SameMetres && (!best.TryGetValue(next.To, out var known) || total < known.Metres))
                    {
                        best[next.To] = (total, at);
                        queue.Enqueue(next.To, total);
                    }
                }
            }

            if (!best.TryGetValue(to, out var end) || Math.Abs(end.Metres - metres) > SameMetres)
            {
                return null;
            }

            var path = new List<(string, string)>();
            for (var at = to; at != from; at = best[at].Before)
            {
                path.Add((best[at].Before, at));
            }

            path.Reverse();
            return path;
        }
    }

    /// <summary>Each piece the runs use with its trains; <paramref name="tracks"/>: the track of each way of the runs.</summary>
    public static IReadOnlyList<RailPiece> Count(
        IReadOnlyList<RailRun> runs, IReadOnlyList<RailWayTrack> tracks, IReadOnlyDictionary<string, string> operatorOf)
    {
        ArgumentNullException.ThrowIfNull(runs);
        ArgumentNullException.ThrowIfNull(tracks);
        ArgumentNullException.ThrowIfNull(operatorOf);
        var passes = runs.SelectMany(r => r.Ways.Select(w => (w.Key, r.Weight))).GroupBy(p => p.Key, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Sum(p => p.Weight), StringComparer.Ordinal);
        return
        [
            .. tracks.Select(t => new RailPiece(t, passes[t.Way.Key],
                [.. t.Trains.Select(id => operatorOf[id]).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)])),
        ];
    }

    /// <summary>
    /// The pieces laid on the map. Lines that part at a junction share the rails before it, though the timetable measures each
    /// from the station: every stretch of rails is drawn once, with the trains of all the pieces on it.
    /// </summary>
    /// <param name="lineOf">The line of a piece; pieces on the same rails have the same points (<c>RailLines</c>).</param>
    public static IReadOnlyList<RailTrafficLine> Lay(IReadOnlyList<RailPiece> pieces, Func<RailPiece, IReadOnlyList<double[]>> lineOf)
    {
        ArgumentNullException.ThrowIfNull(pieces);
        ArgumentNullException.ThrowIfNull(lineOf);
        var ordered = pieces.OrderByDescending(p => p.TrainsPerWeekday).ThenBy(p => p.Track.Way.Key, StringComparer.Ordinal)
            .Select(p => (Piece: p, Line: lineOf(p))).ToList();
        var users = new Dictionary<((double, double), (double, double)), List<int>>();
        for (var i = 0; i < ordered.Count; i++)
        {
            foreach (var segment in ordered[i].Line.Zip(ordered[i].Line.Skip(1), Segment).Distinct())
            {
                if (!users.TryGetValue(segment, out var list))
                {
                    users[segment] = list = [];
                }

                list.Add(i);
            }
        }

        var laid = new List<RailTrafficLine>();
        foreach (var (_, line) in ordered)
        {
            List<int>? current = null;
            var points = new List<double[]>();
            for (var k = 1; k < line.Count; k++)
            {
                // The busiest piece comes first and takes the rails it shares; what is taken is not drawn again.
                var on = users.Remove(Segment(line[k - 1], line[k]), out var list) ? list : null;
                if (current is not null && (on is null || !on.SequenceEqual(current)))
                {
                    laid.Add(new RailTrafficLine([.. current.Select(u => ordered[u].Piece)], points));
                    points = [];
                }

                if (on is not null)
                {
                    points.AddRange(points.Count == 0 ? [line[k - 1], line[k]] : [line[k]]);
                }

                current = on;
            }

            if (current is not null)
            {
                laid.Add(new RailTrafficLine([.. current.Select(u => ordered[u].Piece)], points));
            }
        }

        return laid;
    }

    private static ((double, double), (double, double)) Segment(double[] a, double[] b)
    {
        var (from, to) = ((a[0], a[1]), (b[0], b[1]));
        return from.CompareTo(to) < 0 ? (from, to) : (to, from);
    }

    private static RailPoint Stop(string code, int metres) => new(code, "", null, null, true, metres);

    private static (string, string) Pair(string a, string b) => string.CompareOrdinal(a, b) < 0 ? (a, b) : (b, a);

    /// <summary>The points kept, each with the metres from the one kept before it; a point repeated in a row once.</summary>
    public static IReadOnlyList<RailPoint> Merge(IReadOnlyList<RailPoint> points, Func<string, bool> leftOut)
    {
        ArgumentNullException.ThrowIfNull(points);
        ArgumentNullException.ThrowIfNull(leftOut);
        var kept = new List<RailPoint>();
        var metres = 0;
        foreach (var point in points)
        {
            metres += kept.Count == 0 ? 0 : point.Metres;
            if (!leftOut(point.Code) && (kept.Count == 0 || kept[^1].Code != point.Code))
            {
                kept.Add(point with { Metres = metres });
                metres = 0;
            }
        }

        return kept;
    }
}
