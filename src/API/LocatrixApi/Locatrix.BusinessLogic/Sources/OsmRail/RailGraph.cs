namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>
/// The place on a piece of track nearest to a point: the directed edge it lies on, how far along it (0 to 1) and how far
/// from the point (metres).
/// </summary>
public readonly record struct TrackPoint(int Edge, double Along, double Offset, double Longitude, double Latitude);

/// <summary>
/// The railways as a graph: every two consecutive nodes of a way are joined by two directed edges (2k and 2k + 1, one per
/// direction). A train follows an edge with another only without turning back (<see cref="Follows"/>), so it can take a
/// switch from its foot but cannot jump from one of its branches to the other.
/// </summary>
public sealed class RailGraph
{
    /// <summary>
    /// The cosine of the sharpest change of direction between two edges a train passes (90°). Tracks bend by a few degrees
    /// per node and a switch branches by less than 20°, while the way from one branch to the other turns by about 170°:
    /// anything between the two separates them.
    /// </summary>
    private const double SharpestTurn = 0;

    /// <summary>The grid's cell size in degrees (about 1.1 km north to south).</summary>
    private const double Cell = 0.01;

    private readonly double[] _longitudes;
    private readonly double[] _latitudes;
    private readonly int[] _from;
    private readonly int[] _to;
    private readonly double[] _length;
    private readonly double[] _cost;
    private readonly int[] _firstOut;
    private readonly int[] _out;
    private readonly Dictionary<(int X, int Y), List<int>> _cells = [];

    /// <param name="costOf">What a metre of a way costs a route (1 on a running line, more on a track trains avoid); null: the way is left out.</param>
    public RailGraph(OsmRailNetwork network, Func<OsmRailWay, double?> costOf)
    {
        ArgumentNullException.ThrowIfNull(network);
        ArgumentNullException.ThrowIfNull(costOf);
        _longitudes = [.. network.Longitudes];
        _latitudes = [.. network.Latitudes];
        var index = new Dictionary<long, int>(network.NodeIds.Count);
        for (var i = 0; i < network.NodeIds.Count; i++)
        {
            index[network.NodeIds[i]] = i;
        }

        List<int> from = [], to = [];
        List<double> length = [], cost = [];
        foreach (var way in network.Ways)
        {
            if (costOf(way) is not { } perMetre)
            {
                continue;
            }

            int? previous = null;
            foreach (var id in way.Nodes)
            {
                // A node outside the extract cuts the way in two: nothing is drawn across the gap.
                int? node = index.TryGetValue(id, out var found) ? found : null;
                if (previous is { } a && node is { } b && a != b)
                {
                    var metres = Geodesy.Metres(_longitudes[a], _latitudes[a], _longitudes[b], _latitudes[b]);
                    from.AddRange([a, b]);
                    to.AddRange([b, a]);
                    length.AddRange([metres, metres]);
                    cost.AddRange([metres * perMetre, metres * perMetre]);
                }

                previous = node;
            }
        }

        _from = [.. from];
        _to = [.. to];
        _length = [.. length];
        _cost = [.. cost];
        _firstOut = new int[_longitudes.Length + 1];
        foreach (var node in _from)
        {
            _firstOut[node + 1]++;
        }

        for (var i = 0; i < _longitudes.Length; i++)
        {
            _firstOut[i + 1] += _firstOut[i];
        }

        _out = new int[_from.Length];
        var next = _firstOut.ToArray();
        for (var e = 0; e < _from.Length; e++)
        {
            _out[next[_from[e]]++] = e;
        }

        for (var e = 0; e < _from.Length; e += 2)
        {
            foreach (var cell in CellsOf(e))
            {
                if (!_cells.TryGetValue(cell, out var edges))
                {
                    _cells[cell] = edges = [];
                }

                edges.Add(e);
            }
        }
    }

    /// <summary>The number of directed edges.</summary>
    public int EdgeCount => _from.Length;

    public int NodeCount => _longitudes.Length;

    public int From(int edge) => _from[edge];

    public int To(int edge) => _to[edge];

    /// <summary>Metres along the ground.</summary>
    public double Length(int edge) => _length[edge];

    /// <summary>What passing the edge costs a route: its length, more on a track trains avoid.</summary>
    public double Cost(int edge) => _cost[edge];

    /// <summary>The same piece of track in the other direction.</summary>
    public static int Reverse(int edge) => edge ^ 1;

    public (double Longitude, double Latitude) Position(int node) => (_longitudes[node], _latitudes[node]);

    /// <summary>The directed edges that leave a node.</summary>
    public ReadOnlySpan<int> Out(int node) => _out.AsSpan(_firstOut[node], _firstOut[node + 1] - _firstOut[node]);

    /// <summary>Whether a train running along <paramref name="edge"/> can go on along <paramref name="next"/> without turning back.</summary>
    public bool Follows(int edge, int next)
    {
        if (_to[edge] != _from[next] || next == Reverse(edge))
        {
            return false;
        }

        var scale = Math.Cos(_latitudes[_to[edge]] * Math.PI / 180);
        var x1 = (_longitudes[_to[edge]] - _longitudes[_from[edge]]) * scale;
        var y1 = _latitudes[_to[edge]] - _latitudes[_from[edge]];
        var x2 = (_longitudes[_to[next]] - _longitudes[_from[next]]) * scale;
        var y2 = _latitudes[_to[next]] - _latitudes[_from[next]];
        return (x1 * x2) + (y1 * y2) > SharpestTurn * Math.Sqrt(((x1 * x1) + (y1 * y1)) * ((x2 * x2) + (y2 * y2)));
    }

    /// <summary>
    /// The places on the tracks around a point where the track is nearer than just before and just after: one per track that
    /// passes by within <paramref name="radius"/> metres, nearest first. Edges are given in their even direction.
    /// </summary>
    public IReadOnlyList<TrackPoint> Near(double longitude, double latitude, double radius)
    {
        var latitudeSpan = radius / Geodesy.MetresPerDegree;
        var longitudeSpan = latitudeSpan / Math.Cos(latitude * Math.PI / 180);
        var seen = new HashSet<int>();
        var ends = new Dictionary<int, TrackPoint>();
        var endBeaten = new HashSet<int>();
        var found = new List<TrackPoint>();
        for (var x = CellOf(longitude - longitudeSpan); x <= CellOf(longitude + longitudeSpan); x++)
        {
            for (var y = CellOf(latitude - latitudeSpan); y <= CellOf(latitude + latitudeSpan); y++)
            {
                foreach (var edge in _cells.GetValueOrDefault((x, y)) ?? [])
                {
                    if (!seen.Add(edge))
                    {
                        continue;
                    }

                    var point = Project(edge, longitude, latitude);
                    if (point.Along is > 0 and < 1)
                    {
                        // The track comes nearer inside this edge than at its ends, so neither end is a nearest place.
                        endBeaten.Add(_from[edge]);
                        endBeaten.Add(_to[edge]);
                        if (point.Offset <= radius)
                        {
                            found.Add(point);
                        }
                    }
                    else
                    {
                        var (near, far) = point.Along <= 0 ? (_from[edge], _to[edge]) : (_to[edge], _from[edge]);
                        endBeaten.Add(far);
                        if (point.Offset <= radius)
                        {
                            ends.TryAdd(near, point);
                        }
                    }
                }
            }
        }

        found.AddRange(ends.Where(e => !endBeaten.Contains(e.Key)).Select(e => e.Value));
        return [.. found.OrderBy(p => p.Offset).ThenBy(p => p.Edge)];
    }

    private TrackPoint Project(int edge, double longitude, double latitude)
    {
        var (ax, ay) = Position(_from[edge]);
        var (bx, by) = Position(_to[edge]);
        var (metres, along) = Geodesy.MetresToSegment(longitude, latitude, ax, ay, bx, by);
        return new TrackPoint(edge, along, metres, ax + ((bx - ax) * along), ay + ((by - ay) * along));
    }

    private IEnumerable<(int X, int Y)> CellsOf(int edge)
    {
        var (ax, ay) = Position(_from[edge]);
        var (bx, by) = Position(_to[edge]);
        for (var x = CellOf(Math.Min(ax, bx)); x <= CellOf(Math.Max(ax, bx)); x++)
        {
            for (var y = CellOf(Math.Min(ay, by)); y <= CellOf(Math.Max(ay, by)); y++)
            {
                yield return (x, y);
            }
        }
    }

    private static int CellOf(double degrees) => (int)Math.Floor(degrees / Cell);
}
