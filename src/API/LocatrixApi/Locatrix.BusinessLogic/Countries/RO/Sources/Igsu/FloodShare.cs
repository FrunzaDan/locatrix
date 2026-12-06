using NetTopologySuite.Algorithm;
using NetTopologySuite.Algorithm.Locate;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.Noding;
using NetTopologySuite.Operation.Distance;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>
/// Flood areas inside one municipality (UAT), in the units of the coordinates (square degrees for longitude/latitude).
/// <paramref name="ByDepth"/> is indexed by depth code (1–3; index 0 unused). <paramref name="Merged"/> says the pieces
/// could overlap and were merged before measuring; <paramref name="Repaired"/> counts source polygons repaired first.
/// </summary>
public sealed record FloodMeasure(double[] ByDepth, double Any, bool Merged, int Repaired);

/// <summary>
/// Measures the flood areas of one UAT at full resolution. Every flood polygon is intersected with the UAT. IGSU's depth
/// classes are a partition (a place has one depth class, and areas of one class do not overlap), so the pieces' areas are
/// summed; that is only done after checking it for the UAT: no two piece boundaries cross away from the UAT border, and no
/// piece's interior point lies inside another piece. When either check fails, the pieces of each class, and of all
/// classes together, are merged (unioned) first, so an overlap is counted once.
/// </summary>
public static class FloodShare
{
    /// <summary>Crossings closer than this to the UAT border come from cutting the pieces at it (0.1 mm in degrees).</summary>
    private const double BorderTolerance = 1e-9;

    /// <summary>
    /// Areas with more points than this (the Danube's largest has 1.5 M) skip the prepared tests, which index the whole
    /// area for every UAT it touches; the overlay clips them to the UAT's box first.
    /// </summary>
    private const int LargeArea = 10_000;

    public static FloodMeasure Measure(Geometry uat, IEnumerable<(byte Depth, Geometry Area)> candidates)
    {
        var prepared = PreparedGeometryFactory.Prepare(uat);
        var envelope = uat.EnvelopeInternal;
        var pieces = new List<(byte Depth, Geometry Piece)>();
        var repaired = 0;
        foreach (var (depth, area) in candidates)
        {
            if (!envelope.Intersects(area.EnvelopeInternal))
            {
                continue;
            }

            Geometry? piece;
            if (area.NumPoints <= LargeArea && prepared.Contains(area))
            {
                piece = area;
            }
            else if (area.NumPoints <= LargeArea && !prepared.Intersects(area))
            {
                continue;
            }
            else
            {
                (piece, var fixedSource) = Intersect(uat, area);
                repaired += fixedSource ? 1 : 0;
            }

            if (piece is not null)
            {
                pieces.Add((depth, piece));
            }
        }

        var byDepth = new double[FloodZonesSource.Depths.Count + 1];
        if (!MayOverlap(uat, pieces))
        {
            foreach (var (depth, piece) in pieces)
            {
                byDepth[depth] += piece.Area;
            }

            return new FloodMeasure(byDepth, byDepth.Sum(), false, repaired);
        }

        var unions = new List<Geometry>();
        foreach (var group in pieces.GroupBy(p => p.Depth))
        {
            var union = Union(uat.Factory, group.Select(p => p.Piece));
            byDepth[group.Key] = union.Area;
            unions.Add(union);
        }

        return new FloodMeasure(byDepth, Union(uat.Factory, unions).Area, true, repaired);
    }

    /// <summary>
    /// Whether any two pieces might share area: a boundary crossing (or T-junction) inside the UAT, or a piece whose
    /// interior point lies inside another piece (containment or a duplicate, which cross nowhere).
    /// </summary>
    public static bool MayOverlap(Geometry uat, IReadOnlyList<(byte Depth, Geometry Piece)> pieces)
    {
        var polygons = pieces.SelectMany(p => PolygonsOf(p.Piece)).ToList();
        if (polygons.Count < 2)
        {
            return false;
        }

        var segments = new List<ISegmentString>();
        foreach (var polygon in polygons)
        {
            segments.Add(new NodedSegmentString(polygon.ExteriorRing.Coordinates, null));
            foreach (var hole in polygon.InteriorRings)
            {
                segments.Add(new NodedSegmentString(hole.Coordinates, null));
            }
        }

        var finder = new InteriorIntersectionFinderAdder(new RobustLineIntersector());
        new MCIndexNoder(finder).ComputeNodes(segments);
        if (finder.InteriorIntersections.Count > 0)
        {
            var border = new IndexedFacetDistance(uat.Boundary);
            if (finder.InteriorIntersections.Any(c => border.Distance(uat.Factory.CreatePoint(c)) > BorderTolerance))
            {
                return true;
            }
        }

        var tree = new STRtree<int>();
        for (var i = 0; i < polygons.Count; i++)
        {
            tree.Insert(polygons[i].EnvelopeInternal, i);
        }

        var locators = new Dictionary<int, IPointOnGeometryLocator>();
        for (var i = 0; i < polygons.Count; i++)
        {
            Coordinate inside;
            try
            {
                inside = polygons[i].InteriorPoint.Coordinate;
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or TopologyException)
            {
                return true;
            }

            foreach (var j in tree.Query(new Envelope(inside)))
            {
                if (j == i)
                {
                    continue;
                }

                if (!locators.TryGetValue(j, out var locator))
                {
                    locators[j] = locator = polygons[j].NumPoints > 64
                        ? new IndexedPointInAreaLocator(polygons[j])
                        : new SimplePointInAreaLocator(polygons[j]);
                }

                if (locator.Locate(inside) == Location.Interior)
                {
                    return true;
                }
            }
        }

        return false;
    }

    /// <summary>The polygonal part of the intersection, or null; a source polygon OverlayNG rejects is repaired first.</summary>
    private static (Geometry? Piece, bool Repaired) Intersect(Geometry uat, Geometry area)
    {
        Geometry result;
        var repaired = false;
        try
        {
            result = OverlayNGRobust.Overlay(uat, area, SpatialFunction.Intersection);
        }
        catch (TopologyException)
        {
            result = OverlayNGRobust.Overlay(uat, GeometryFixer.Fix(area), SpatialFunction.Intersection);
            repaired = true;
        }

        var polygons = PolygonsOf(result).ToArray();
        return (polygons.Length switch
        {
            0 => null,
            1 => polygons[0],
            _ => uat.Factory.CreateMultiPolygon(polygons),
        }, repaired);
    }

    private static Geometry Union(GeometryFactory factory, IEnumerable<Geometry> parts)
    {
        var list = parts.Select(p => p.IsValid ? p : GeometryFixer.Fix(p)).ToList();
        return list.Count switch
        {
            0 => factory.CreatePolygon(),
            1 => list[0],
            _ => OverlayNGRobust.Union(factory.BuildGeometry(list)),
        };
    }

    public static IEnumerable<Polygon> PolygonsOf(Geometry geometry)
    {
        for (var i = 0; i < geometry.NumGeometries; i++)
        {
            switch (geometry.GetGeometryN(i))
            {
                case Polygon { IsEmpty: false } p:
                    yield return p;
                    break;
                case MultiPolygon or GeometryCollection when geometry.GetGeometryN(i) != geometry:
                    foreach (var inner in PolygonsOf(geometry.GetGeometryN(i)))
                    {
                        yield return inner;
                    }

                    break;
            }
        }
    }
}
