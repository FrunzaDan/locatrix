namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>A point a route passes: its position, and the metres of railway from the point before it (0 for the first).</summary>
public readonly record struct RoutePoint(double Longitude, double Latitude, double Metres);

/// <summary>A route found along the tracks.</summary>
/// <param name="Points">Where it passes each point asked for.</param>
/// <param name="Lengths">The metres along the track between each two consecutive points.</param>
/// <param name="Edges">The directed edges it runs along, in order: the first from <c>Points[0]</c> on, the last up to the last point.</param>
/// <param name="Nodes">The graph nodes it passes between the first and the last point, in order.</param>
/// <param name="Reversals">How many of the points between the ends the train turns back at.</param>
public sealed record RailRoute(
    IReadOnlyList<TrackPoint> Points, IReadOnlyList<double> Lengths, IReadOnlyList<int> Edges, IReadOnlyList<int> Nodes, int Reversals)
{
    public double Metres => Lengths.Sum();

    /// <summary>The track it takes with every point the map has on it; [longitude, latitude].</summary>
    public IReadOnlyList<double[]> Track(RailGraph graph)
    {
        ArgumentNullException.ThrowIfNull(graph);
        return
        [
            [Points[0].Longitude, Points[0].Latitude],
            .. Nodes.Select(n => graph.Position(n)).Select(p => (double[])[p.Longitude, p.Latitude]),
            [Points[^1].Longitude, Points[^1].Latitude],
        ];
    }
}

/// <summary>
/// Finds the shortest way along the tracks through a list of points in order. A station's position is beside the tracks and
/// often as near to one as to another, so every track near a point is a candidate and the whole route decides which one it
/// passes: one search per stretch, starting from every candidate of the point before with the cost of reaching it.
/// </summary>
public sealed class RailRouter(RailGraph graph)
{
    public RailGraph Graph => graph;

    /// <summary>How far from a point its track may lie, in metres.</summary>
    public double Radius { get; init; } = 500;

    /// <summary>How far the track of a point with none within <see cref="Radius"/> is looked for: its position is wrong, its line is not.</summary>
    public double FarRadius { get; init; } = 2500;

    /// <summary>
    /// What a metre costs on a track an earlier route took (<see cref="Prefer"/>), of its usual cost: on a line with two
    /// tracks side by side every route then follows the same one.
    /// </summary>
    public double PreferredCost { get; init; } = 0.97;

    /// <summary>What a train turning back at a point costs, in metres: more than any detour through a station's tracks.</summary>
    public double ReversalCost { get; init; } = 2000;

    /// <summary>What a metre between a point and its track costs: more than a metre of track, so a nearer track is not left for a short cut.</summary>
    public double OffsetCost { get; init; } = 2;

    private readonly double[] _cost = new double[graph.EdgeCount];
    private readonly int[] _before = new int[graph.EdgeCount];
    private readonly int[] _stamp = new int[graph.EdgeCount];
    private readonly bool[] _preferred = new bool[graph.EdgeCount / 2];
    private int _search;

    /// <summary>A candidate reached in a direction: the cost so far and the way here from the point before.</summary>
    private sealed record State(TrackPoint At, int Edge, double Along, double Cost, State? Before, IReadOnlyList<int> Edges, double Length, bool Reversed);

    /// <summary>The route through the points, or null when no track joins them (or a point has no track near it).</summary>
    public RailRoute? Find(IReadOnlyList<RoutePoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        if (points.Count < 2)
        {
            return null;
        }

        var states = new List<State>();
        foreach (var at in Near(points[0]))
        {
            states.Add(new State(at, at.Edge, at.Along, OffsetCost * at.Offset, null, [], 0, false));
            states.Add(new State(at, RailGraph.Reverse(at.Edge), 1 - at.Along, OffsetCost * at.Offset, null, [], 0, false));
        }

        for (var i = 1; i < points.Count && states.Count > 0; i++)
        {
            states = Next(states, Near(points[i]), points[i].Metres, last: i == points.Count - 1);
        }

        return states.MinBy(s => s.Cost) is { } best ? Route(best) : null;
    }

    /// <summary>Makes the tracks of a route cheaper for the routes found after it.</summary>
    public void Prefer(RailRoute route)
    {
        ArgumentNullException.ThrowIfNull(route);
        foreach (var edge in route.Edges)
        {
            _preferred[edge / 2] = true;
        }
    }

    private IReadOnlyList<TrackPoint> Near(RoutePoint point) =>
        graph.Near(point.Longitude, point.Latitude, Radius) is { Count: > 0 } near
            ? near
            : graph.Near(point.Longitude, point.Latitude, FarRadius) is { Count: > 0 } far
                ? [.. far.TakeWhile(t => t.Offset <= far[0].Offset + Radius)]
                : [];

    private double Cost(int edge) => graph.Cost(edge) * (_preferred[edge / 2] ? PreferredCost : 1);

    /// <summary>The cheapest way from any state to each candidate in each direction; candidates out of reach are left out.</summary>
    private List<State> Next(List<State> sources, IReadOnlyList<TrackPoint> candidates, double metres, bool last)
    {
        // Far enough for a way round a station and for the dearer service tracks; what is longer fails the length check anyway.
        var limit = sources.Min(s => s.Cost) + ReversalCost + (3 * metres) + 5000;
        _search++;
        var queue = new PriorityQueue<int, double>();
        var starts = new Dictionary<int, State>();
        foreach (var source in sources.OrderBy(s => s.Cost))
        {
            var atEnd = source.Cost + (Cost(source.Edge) * (1 - source.Along));
            foreach (var next in graph.Out(graph.To(source.Edge)))
            {
                if (graph.Follows(source.Edge, next) && Better(next, atEnd))
                {
                    Label(next, atEnd, -1, queue);
                    starts[next] = source;
                }
            }
        }

        var wanted = candidates.SelectMany(c => (int[])[c.Edge, RailGraph.Reverse(c.Edge)]).ToHashSet();
        var settled = new HashSet<int>();
        while (wanted.Count > 0 && queue.TryDequeue(out var edge, out var cost) && cost <= limit)
        {
            if (!settled.Add(edge))
            {
                continue;
            }

            wanted.Remove(edge);
            var atEnd = cost + Cost(edge);
            foreach (var next in graph.Out(graph.To(edge)))
            {
                if (!settled.Contains(next) && Better(next, atEnd) && graph.Follows(edge, next))
                {
                    Label(next, atEnd, edge, queue);
                    starts.Remove(next);
                }
            }
        }

        var reached = new List<State>();
        foreach (var candidate in candidates)
        {
            foreach (var (edge, along) in ((int, double)[])[(candidate.Edge, candidate.Along), (RailGraph.Reverse(candidate.Edge), 1 - candidate.Along)])
            {
                if (Reach(sources, starts, settled, candidate, edge, along) is { } state)
                {
                    reached.Add(state);
                }
            }
        }

        if (last)
        {
            return reached;
        }

        // A train may turn back at a point it passes (it changes ends in some stations); never between two points.
        return
        [
            .. reached.Concat(reached.Select(s => s with
            {
                Edge = RailGraph.Reverse(s.Edge), Along = 1 - s.Along, Cost = s.Cost + ReversalCost, Reversed = true,
            })).GroupBy(s => (s.Edge, s.Along)).Select(g => g.MinBy(s => s.Cost)!),
        ];
    }

    private State? Reach(
        List<State> sources, Dictionary<int, State> starts, HashSet<int> settled, TrackPoint candidate, int edge, double along)
    {
        State? best = null;
        var offset = OffsetCost * candidate.Offset;
        foreach (var source in sources)
        {
            // Both on one edge, ahead of each other.
            if (source.Edge == edge && along >= source.Along)
            {
                var cost = source.Cost + (Cost(edge) * (along - source.Along)) + offset;
                if (best is null || cost < best.Cost)
                {
                    best = new State(candidate, edge, along, cost, source, [], graph.Length(edge) * (along - source.Along), false);
                }
            }
        }

        if (!settled.Contains(edge))
        {
            return best;
        }

        var total = _cost[edge] + (Cost(edge) * along) + offset;
        if (best is not null && best.Cost <= total)
        {
            return best;
        }

        var edges = new List<int> { edge };
        while (_before[edges[^1]] is >= 0 and var before)
        {
            edges.Add(before);
        }

        edges.Reverse();
        var start = starts[edges[0]];
        var length = (graph.Length(start.Edge) * (1 - start.Along)) + edges.Take(edges.Count - 1).Sum(graph.Length) + (graph.Length(edge) * along);
        return new State(candidate, edge, along, total, start, edges, length, false);
    }

    private bool Better(int edge, double cost) => _stamp[edge] != _search || cost < _cost[edge];

    private void Label(int edge, double cost, int before, PriorityQueue<int, double> queue)
    {
        _stamp[edge] = _search;
        _cost[edge] = cost;
        _before[edge] = before;
        queue.Enqueue(edge, cost);
    }

    private RailRoute Route(State last)
    {
        var states = new List<State>();
        for (var s = last; s is not null; s = s.Before)
        {
            states.Add(s);
        }

        states.Reverse();
        return new RailRoute(
            [.. states.Select(s => s.At)],
            [.. states.Skip(1).Select(s => s.Length)],
            [states[0].Edge, .. states.SelectMany(s => s.Edges)],
            [.. states.SelectMany(s => s.Edges).Select(graph.From)],
            states.Count(s => s.Reversed));
    }
}
