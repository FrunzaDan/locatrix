using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Polygonize;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>How an element was mapped in OSM, and so how its point was found.</summary>
public enum OsmShape
{
    /// <summary>A node: its own position.</summary>
    Point,

    /// <summary>A closed way or a multipolygon relation: a point inside the area (NTS interior point).</summary>
    Area,

    /// <summary>An open way (for example a platform drawn as a line): the vertex nearest the line's centre.</summary>
    Line,
}

/// <summary>One element of interest, reduced to a point. <paramref name="Tags"/> are all the element's tags.</summary>
/// <param name="Area">The area itself (longitude/latitude) when <paramref name="Shape"/> is <see cref="OsmShape.Area"/>: to tell
/// whether another element lies inside it (ADR-0036).</param>
public sealed record OsmPoi(OsmElementType Type, long Id, Point Location, OsmShape Shape, IReadOnlyDictionary<string, string> Tags, Geometry? Area = null)
{
    /// <summary>"node/123", "way/456", "relation/789", as in openstreetmap.org URLs.</summary>
    public string Key => $"{Type.ToString().ToLowerInvariant()}/{Id}";

    public string Url => $"https://www.openstreetmap.org/{Key}";
}

/// <summary>Elements that matched but could not be placed (missing nodes or members, relations of other types).</summary>
public sealed record OsmUnplaced(OsmElementType Type, long Id, string Reason, IReadOnlyDictionary<string, string> Tags);

public sealed record OsmPoiResult(OsmPbfHeader Header, IReadOnlyList<OsmPoi> Pois, IReadOnlyList<OsmUnplaced> Unplaced, long NodesRead, long WaysRead, long RelationsRead);

/// <summary>
/// Finds the nodes, ways and multipolygon relations whose tags match a filter in an OSM PBF file and reduces each to
/// one point. Up to three passes: (1) every element: matching nodes with their position, matching ways with their node
/// ids, matching relations with their member ways; (2) only when relations matched: the member ways' node ids; (3) the
/// positions of all those nodes. Memory holds only the matches, not the file.
/// </summary>
public static class OsmPoiExtract
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    public static OsmPoiResult Extract(Func<Stream> open, Func<OsmTags, bool> matches)
    {
        var first = new MatchPass(matches);
        OsmPbfSummary summary;
        using (var stream = open())
        {
            summary = OsmPbfReader.Read(stream, first);
        }

        var unplaced = new List<OsmUnplaced>(first.Unplaced);

        // Member ways of the matched relations.
        var memberWays = first.Relations.SelectMany(r => r.Value.Ways).ToHashSet();
        var memberRefs = new Dictionary<long, long[]>();
        if (memberWays.Count > 0)
        {
            using var stream = open();
            OsmPbfReader.Read(stream, new WayPass(memberWays, memberRefs));
        }

        // Node positions for every way.
        var needed = first.Ways.Values.SelectMany(w => w.Refs).Concat(memberRefs.Values.SelectMany(r => r)).ToHashSet();
        var positions = new Dictionary<long, Coordinate>(needed.Count);
        if (needed.Count > 0)
        {
            using var stream = open();
            OsmPbfReader.Read(stream, new NodePass(needed, positions));
        }

        var pois = new List<OsmPoi>(first.Nodes);
        foreach (var (id, way) in first.Ways)
        {
            if (WayGeometry(way.Refs, positions) is { } geometry)
            {
                pois.Add(geometry is Polygon
                    ? new OsmPoi(OsmElementType.Way, id, InteriorPoint(geometry), OsmShape.Area, way.Tags, geometry)
                    : new OsmPoi(OsmElementType.Way, id, InteriorPoint(geometry), OsmShape.Line, way.Tags));
            }
            else
            {
                unplaced.Add(new OsmUnplaced(OsmElementType.Way, id, "nodes missing from the extract", way.Tags));
            }
        }

        foreach (var (id, relation) in first.Relations)
        {
            var lines = new List<LineString>();
            var missing = false;
            foreach (var wayId in relation.Ways)
            {
                if (memberRefs.TryGetValue(wayId, out var refs) && Coordinates(refs, positions) is { Length: >= 2 } coordinates)
                {
                    lines.Add(Factory.CreateLineString(coordinates));
                }
                else
                {
                    missing = true;
                }
            }

            var area = Polygonize(lines);
            if (area is null || missing)
            {
                unplaced.Add(new OsmUnplaced(OsmElementType.Relation, id,
                    missing ? "member ways or their nodes missing from the extract" : "member ways do not close into an area", relation.Tags));
                continue;
            }

            pois.Add(new OsmPoi(OsmElementType.Relation, id, InteriorPoint(area), OsmShape.Area, relation.Tags, area));
        }

        pois.Sort((a, b) => a.Type != b.Type ? a.Type.CompareTo(b.Type) : a.Id.CompareTo(b.Id));
        return new OsmPoiResult(summary.Header, pois, unplaced, summary.Nodes, summary.Ways, summary.Relations);
    }

    /// <summary>A closed way of at least four nodes is an area; any other way of two or more nodes a line.</summary>
    public static Geometry? WayGeometry(IReadOnlyList<long> refs, IReadOnlyDictionary<long, Coordinate> positions)
    {
        if (Coordinates(refs, positions) is not { Length: >= 2 } coordinates)
        {
            return null;
        }

        if (refs.Count >= 4 && refs[0] == refs[^1])
        {
            var polygon = Factory.CreatePolygon(coordinates);
            if (polygon.IsValid && polygon.Area > 0)
            {
                return polygon;
            }
        }

        return Factory.CreateLineString(coordinates);
    }

    private static Coordinate[]? Coordinates(IReadOnlyList<long> refs, IReadOnlyDictionary<long, Coordinate> positions)
    {
        var coordinates = new Coordinate[refs.Count];
        for (var i = 0; i < refs.Count; i++)
        {
            if (!positions.TryGetValue(refs[i], out var c))
            {
                return null;
            }

            coordinates[i] = c.Copy();
        }

        return coordinates;
    }

    private static Geometry? Polygonize(List<LineString> lines)
    {
        if (lines.Count == 0)
        {
            return null;
        }

        var polygonizer = new Polygonizer(extractOnlyPolygonal: true);
        polygonizer.Add(lines.Cast<Geometry>().ToList());
        var polygons = polygonizer.GetPolygons();
        return polygons.Count == 0 ? null : Factory.BuildGeometry(polygons).Union();
    }

    /// <summary>A point on the geometry: inside an area (never in a hole or outside a concave shape), on a line.</summary>
    private static Point InteriorPoint(Geometry geometry)
    {
        var point = geometry.InteriorPoint;
        return Factory.CreatePoint(new Coordinate(point.X, point.Y));
    }

    private sealed record WayMatch(long[] Refs, IReadOnlyDictionary<string, string> Tags);

    private sealed record RelationMatch(long[] Ways, IReadOnlyDictionary<string, string> Tags);

    private sealed class MatchPass(Func<OsmTags, bool> matches) : OsmHandler
    {
        public readonly List<OsmPoi> Nodes = [];
        public readonly Dictionary<long, WayMatch> Ways = [];
        public readonly Dictionary<long, RelationMatch> Relations = [];
        public readonly List<OsmUnplaced> Unplaced = [];

        public override void Node(long id, double latitude, double longitude, OsmTags tags)
        {
            if (tags.Count > 0 && matches(tags))
            {
                Nodes.Add(new OsmPoi(OsmElementType.Node, id, Factory.CreatePoint(new Coordinate(longitude, latitude)), OsmShape.Point, tags.ToDictionary()));
            }
        }

        public override void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags)
        {
            if (tags.Count > 0 && matches(tags))
            {
                Ways[id] = new WayMatch([.. nodeIds], tags.ToDictionary());
            }
        }

        public override void Relation(long id, IReadOnlyList<OsmMember> members, OsmTags tags)
        {
            if (tags.Count == 0 || !matches(tags))
            {
                return;
            }

            if (tags["type"] != "multipolygon")
            {
                Unplaced.Add(new OsmUnplaced(OsmElementType.Relation, id, $"relation of type '{tags["type"] ?? "(none)"}', not an area", tags.ToDictionary()));
                return;
            }

            // Outer and inner rings are polygonized together; the interior point then avoids the holes.
            Relations[id] = new RelationMatch(
                members.Where(m => m.Type == OsmElementType.Way).Select(m => m.Id).ToArray(), tags.ToDictionary());
        }
    }

    private sealed class WayPass(HashSet<long> wanted, Dictionary<long, long[]> refs) : OsmHandler
    {
        public override bool WantsNodes => false;

        public override bool WantsRelations => false;

        public override void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags)
        {
            if (wanted.Contains(id))
            {
                refs[id] = [.. nodeIds];
            }
        }
    }

    private sealed class NodePass(HashSet<long> wanted, Dictionary<long, Coordinate> positions) : OsmHandler
    {
        public override bool WantsWays => false;

        public override bool WantsRelations => false;

        public override void Node(long id, double latitude, double longitude, OsmTags tags)
        {
            if (wanted.Contains(id))
            {
                positions[id] = new Coordinate(longitude, latitude);
            }
        }
    }
}
