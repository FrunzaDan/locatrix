using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Sources.Osm;

namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>A piece of railway as mapped: its nodes in order and what kind of track it is.</summary>
/// <param name="Railway">The <c>railway</c> tag: one of <see cref="OsmRailNetwork.Kinds"/>.</param>
/// <param name="Service">The <c>service</c> tag (<c>siding</c>, <c>yard</c>, <c>spur</c>, <c>crossover</c>); null on a running line.</param>
public sealed record OsmRailWay(long Id, string Railway, string? Service, IReadOnlyList<long> Nodes);

/// <summary>A station, halt or named post of the railway as mapped.</summary>
public sealed record OsmRailStation(string Name, double Longitude, double Latitude);

/// <summary>
/// The railways of an extract: every way of <see cref="Kinds"/> with the positions of its nodes, in the form kept on disk
/// between builds (<see cref="ReducedCache"/>). Two ways that share a node are joined there; tracks that only cross on the
/// map (a bridge) share none.
/// </summary>
/// <param name="NodeIds">The nodes the ways use, ascending; <paramref name="Longitudes"/> and <paramref name="Latitudes"/> in the same order.</param>
/// <param name="MissingNodes">Nodes the ways name that the extract does not hold (a way cut at the border): left out of their ways.</param>
/// <param name="Stations">The named places of <see cref="StationKinds"/>, by node id.</param>
public sealed record OsmRailNetwork(
    OsmPbfHeader Header, IReadOnlyList<OsmRailWay> Ways, IReadOnlyList<long> NodeIds, IReadOnlyList<double> Longitudes,
    IReadOnlyList<double> Latitudes, int MissingNodes, IReadOnlyList<OsmRailStation> Stations)
{
    /// <summary>
    /// The <c>railway</c> values read: the ones that mean a track in use. <c>disused</c>, <c>abandoned</c>, <c>razed</c>,
    /// <c>construction</c> and <c>proposed</c> are other values of the same tag and so are left out.
    /// </summary>
    public static readonly IReadOnlySet<string> Kinds = new HashSet<string>(StringComparer.Ordinal) { "rail", "narrow_gauge", "light_rail" };

    /// <summary>The <c>railway</c> values of a node that name a place trains are timed at.</summary>
    public static readonly IReadOnlySet<string> StationKinds =
        new HashSet<string>(StringComparer.Ordinal) { "station", "halt", "stop", "junction", "yard", "site", "service_station" };

    /// <summary>
    /// The extraction's version in its cache key (ADR-0071): bump it in the same change as anything outside this folder
    /// that may change what is found.
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The code whose edit reads the extract again: this file and the PBF reader.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Sources/OsmRail/OsmRailNetwork.cs",
        "Locatrix.BusinessLogic/Sources/Osm/OsmPbfReader.cs",
        "Locatrix.BusinessLogic/Sources/Osm/OsmElements.cs",
        "Locatrix.BusinessLogic/Sources/Osm/ProtoReader.cs",
    ];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, []);

    /// <summary>The disk cache's area: one entry per country.</summary>
    public static string CacheArea(string countryCode)
    {
        ArgumentNullException.ThrowIfNull(countryCode);
        return $"{countryCode.ToLowerInvariant()}-osm-rail";
    }

    /// <summary>The cache key: the code and the extract.</summary>
    public static string CacheKey(string extractSha256) => ReducedCache.Key(CodeHash, [extractSha256]);

    /// <summary>Reads the railways in two passes: the ways with their node ids, then the positions of those nodes and the stations.</summary>
    public static OsmRailNetwork Extract(Func<Stream> open)
    {
        ArgumentNullException.ThrowIfNull(open);
        var ways = new WayPass();
        OsmPbfSummary summary;
        using (var stream = open())
        {
            summary = OsmPbfReader.Read(stream, ways);
        }

        var nodes = new NodePass(ways.Ways.SelectMany(w => w.Nodes).ToHashSet());
        using (var stream = open())
        {
            OsmPbfReader.Read(stream, nodes);
        }

        var ids = nodes.Positions.Keys.Order().ToArray();
        return new OsmRailNetwork(
            summary.Header,
            [.. ways.Ways.OrderBy(w => w.Id)],
            ids, [.. ids.Select(id => nodes.Positions[id].Longitude)], [.. ids.Select(id => nodes.Positions[id].Latitude)],
            nodes.Wanted.Count - ids.Length,
            [.. nodes.Stations.OrderBy(s => s.Id).Select(s => s.Station)]);
    }

    private sealed class WayPass : OsmHandler
    {
        public readonly List<OsmRailWay> Ways = [];

        public override bool WantsNodes => false;

        public override bool WantsRelations => false;

        public override void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags)
        {
            if (tags["railway"] is { } railway && Kinds.Contains(railway))
            {
                Ways.Add(new OsmRailWay(id, railway, tags["service"], [.. nodeIds]));
            }
        }
    }

    private sealed class NodePass(HashSet<long> wanted) : OsmHandler
    {
        public readonly HashSet<long> Wanted = wanted;

        public readonly Dictionary<long, (double Longitude, double Latitude)> Positions = new(wanted.Count);

        public readonly List<(long Id, OsmRailStation Station)> Stations = [];

        public override bool WantsWays => false;

        public override bool WantsRelations => false;

        public override void Node(long id, double latitude, double longitude, OsmTags tags)
        {
            if (Wanted.Contains(id))
            {
                Positions[id] = (longitude, latitude);
            }

            if (tags["railway"] is { } railway && StationKinds.Contains(railway) && tags["name"] is { Length: > 0 } name)
            {
                Stations.Add((id, new OsmRailStation(name, longitude, latitude)));
            }
        }
    }
}
