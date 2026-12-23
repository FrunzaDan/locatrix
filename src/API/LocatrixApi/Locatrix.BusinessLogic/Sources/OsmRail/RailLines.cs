namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>
/// Turns routes into lines with few points. The points kept are chosen once for all the routes together: every place where
/// the tracks they use meet or end, and between two such places the points Douglas and Peucker's method keeps. Routes on
/// the same track so share their points exactly, and a line lies on the track within <c>tolerance</c> metres.
/// </summary>
public sealed class RailLines
{
    private readonly RailGraph _graph;
    private readonly HashSet<int> _kept = [];

    public RailLines(RailGraph graph, IEnumerable<RailRoute> routes, double tolerance)
    {
        ArgumentNullException.ThrowIfNull(graph);
        ArgumentNullException.ThrowIfNull(routes);
        _graph = graph;

        // The neighbours of each node over the pieces of track used, whole edges at the routes' ends included.
        var neighbours = new SortedDictionary<int, SortedSet<int>>();
        foreach (var edge in routes.SelectMany(r => r.Edges))
        {
            Add(graph.From(edge), graph.To(edge));
            Add(graph.To(edge), graph.From(edge));
        }

        foreach (var (node, next) in neighbours)
        {
            if (next.Count != 2)
            {
                _kept.Add(node);
            }
        }

        var done = new HashSet<(int, int)>();
        foreach (var node in _kept.Order().ToList())
        {
            foreach (var next in neighbours[node])
            {
                Simplify(Chain(node, next));
            }
        }

        // What is left are rings without a meeting place: they start at their first node.
        foreach (var (node, next) in neighbours)
        {
            if (!done.Contains((node, next.Min)))
            {
                _kept.Add(node);
                Simplify(Chain(node, next.Min));
            }
        }

        void Add(int from, int to)
        {
            if (!neighbours.TryGetValue(from, out var set))
            {
                neighbours[from] = set = [];
            }

            set.Add(to);
        }

        List<int> Chain(int start, int next)
        {
            List<int> chain = [start];
            if (done.Contains((start, next)))
            {
                return chain;
            }

            var previous = start;
            while (true)
            {
                chain.Add(next);
                done.Add((previous, next));
                done.Add((next, previous));
                if (_kept.Contains(next))
                {
                    return chain;
                }

                var onward = neighbours[next].First(n => n != previous);
                (previous, next) = (next, onward);
            }
        }

        void Simplify(List<int> chain)
        {
            var pending = new Stack<(int First, int Last)>([(0, chain.Count - 1)]);
            while (pending.TryPop(out var part))
            {
                var farthest = -1;
                var distance = tolerance;
                for (var i = part.First + 1; i < part.Last; i++)
                {
                    if (Distance(chain[i], chain[part.First], chain[part.Last]) is var d && d > distance)
                    {
                        (farthest, distance) = (i, d);
                    }
                }

                if (farthest > 0)
                {
                    _kept.Add(chain[farthest]);
                    pending.Push((part.First, farthest));
                    pending.Push((farthest, part.Last));
                }
            }
        }
    }

    /// <summary>A route's line: its first point, the kept points it passes, its last point; [longitude, latitude] with 5 decimals (about 1 m).</summary>
    public IReadOnlyList<double[]> Of(RailRoute route)
    {
        ArgumentNullException.ThrowIfNull(route);
        var line = new List<double[]>();
        Add(route.Points[0].Longitude, route.Points[0].Latitude);
        foreach (var node in route.Nodes.Where(_kept.Contains))
        {
            var (longitude, latitude) = _graph.Position(node);
            Add(longitude, latitude);
        }

        Add(route.Points[^1].Longitude, route.Points[^1].Latitude);
        return line;

        void Add(double longitude, double latitude)
        {
            double[] point = [Math.Round(longitude, 5), Math.Round(latitude, 5)];
            if (line.Count == 0 || line[^1][0] != point[0] || line[^1][1] != point[1])
            {
                line.Add(point);
            }
        }
    }

    /// <summary>The metres along a line.</summary>
    public static double Length(IReadOnlyList<double[]> line)
    {
        ArgumentNullException.ThrowIfNull(line);
        return line.Zip(line.Skip(1), (a, b) => Geodesy.Metres(a[0], a[1], b[0], b[1])).Sum();
    }

    /// <summary>The place at a share (0 to 1) of a line's length.</summary>
    public static (double Longitude, double Latitude) PlaceAt(IReadOnlyList<double[]> line, double share)
    {
        ArgumentNullException.ThrowIfNull(line);
        var left = Length(line) * Math.Clamp(share, 0, 1);
        foreach (var (a, b) in line.Zip(line.Skip(1)))
        {
            var metres = Geodesy.Metres(a[0], a[1], b[0], b[1]);
            if (left <= metres && metres > 0)
            {
                return (a[0] + ((b[0] - a[0]) * left / metres), a[1] + ((b[1] - a[1]) * left / metres));
            }

            left -= metres;
        }

        return (line[^1][0], line[^1][1]);
    }

    /// <summary>Metres from a node to the straight piece between two others (to the point, when they are one and the same).</summary>
    private double Distance(int node, int from, int to)
    {
        var (x, y) = _graph.Position(node);
        var (ax, ay) = _graph.Position(from);
        var (bx, by) = _graph.Position(to);
        return Geodesy.MetresToSegment(x, y, ax, ay, bx, by).Metres;
    }
}
