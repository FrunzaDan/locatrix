using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Sources.OsmRail;

namespace Locatrix.Tests.Sources.OsmRail;

/// <summary>Draws small railways on a plane of metres around 45° N, 25° E, each track a list of node names.</summary>
internal sealed class RailSample
{
    private readonly SortedDictionary<long, (double X, double Y)> _nodes = [];
    private readonly Dictionary<string, long> _ids = new(StringComparer.Ordinal);
    private readonly List<OsmRailWay> _ways = [];

    public static double Longitude(double x) => 25 + (x / (Geodesy.MetresPerDegree * Math.Cos(45 * Math.PI / 180)));

    public static double Latitude(double y) => 45 + (y / Geodesy.MetresPerDegree);

    public RailSample Node(string name, double x, double y)
    {
        _ids[name] = _ids.Count + 1;
        _nodes[_ids[name]] = (x, y);
        return this;
    }

    /// <summary>A track through named nodes ("a b c"); a service other than null makes it a siding, a yard track…</summary>
    public RailSample Track(string nodes, string? service = null)
    {
        _ways.Add(new OsmRailWay(_ways.Count + 1, "rail", service, [.. nodes.Split(' ').Select(n => _ids[n])]));
        return this;
    }

    public OsmRailNetwork Network() => new(
        new OsmPbfHeader([], [], null, null, OsmPbfTimestamp, null, null, null), _ways, [.. _nodes.Keys],
        [.. _nodes.Values.Select(n => Longitude(n.X))], [.. _nodes.Values.Select(n => Latitude(n.Y))], 0, []);

    public RailGraph Graph() => OsmRailSource.MainGraph(Network());

    /// <summary>The names of the nodes a route passes.</summary>
    public string Names(RailRoute? route) =>
        route is null ? "none" : string.Join(' ', route.Nodes.Select(n => _ids.Single(i => i.Value == _nodes.Keys.ElementAt(n)).Key));

    public static RoutePoint At(double x, double y, double metres = 0) => new(Longitude(x), Latitude(y), metres);

    private static readonly DateTimeOffset OsmPbfTimestamp = new(2026, 12, 1, 20, 58, 13, TimeSpan.Zero);
}
