using System.Collections.Concurrent;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>The lowest-level polygons of a country, for values measured inside every place (km of a line, km² of an area).</summary>
public static class PlacePolygons
{
    /// <summary>One polygon (longitude/latitude) for every lowest-level place; throws when one is missing, since the sums above would be incomplete.</summary>
    public static async Task<(IReadOnlyDictionary<string, Geometry> Polygons, ILowestLevelPolygons Source)> LoadAllAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var source = CountryPacks.LowestLevelPolygonsOf(context.Country);
        var issues = new IssueLog();
        var polygons = await source.LoadAsync(context.Geography, issues, ct);
        if (issues.HasErrors)
        {
            throw new InvalidDataException("The places' polygons could not be loaded: " + string.Join("; ", issues.Issues.Select(i => i.Message)));
        }

        var places = context.Geography.AtLevel(GeoLevels.Lau).Select(u => u.Id).ToHashSet(StringComparer.Ordinal);
        var missing = places.Where(u => !polygons.ContainsKey(u)).Order(StringComparer.Ordinal).ToList();
        return missing.Count == 0
            ? (polygons.Where(p => places.Contains(p.Key)).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal), source)
            : throw new InvalidDataException($"{missing.Count} places have no polygon ({string.Join(", ", missing.Take(10))}); sums over places would be incomplete.");
    }

    /// <summary>
    /// Km² of <paramref name="areas"/> inside each place, all polygons in EPSG:3035 (equal area). Areas over each other count
    /// once. Only places with some.
    /// </summary>
    public static IReadOnlyDictionary<string, double> SquareKmInside(
        IReadOnlyCollection<Geometry> areas, IReadOnlyDictionary<string, Geometry> placesLaea, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(areas);
        ArgumentNullException.ThrowIfNull(placesLaea);
        var tree = new STRtree<Geometry>();
        foreach (var area in areas)
        {
            tree.Insert(area.EnvelopeInternal, area);
        }

        tree.Build();
        var result = new ConcurrentDictionary<string, double>(StringComparer.Ordinal);
        Parallel.ForEach(placesLaea, new ParallelOptions { CancellationToken = ct }, place =>
        {
            // Most areas lie whole inside a place or do not touch it: the costly cut is only for those on its boundary.
            var prepared = PreparedGeometryFactory.Prepare(place.Value);
            var pieces = tree.Query(place.Value.EnvelopeInternal)
                .Where(prepared.Intersects)
                .SelectMany(a => Areas(prepared.ContainsProperly(a) ? a : OverlayNGRobust.Overlay(place.Value, a, SpatialFunction.Intersection)))
                .ToList();
            if (pieces.Count > 0)
            {
                result[place.Key] = Merge(pieces).Area / 1_000_000;
            }
        });
        return result;
    }

    /// <summary>The polygons of a geometry; the lines and points that a repair or an intersection leaves behind are dropped.</summary>
    public static IEnumerable<Polygon> Areas(Geometry geometry)
    {
        ArgumentNullException.ThrowIfNull(geometry);
        return PolygonExtracter.GetPolygons(geometry).OfType<Polygon>().Where(p => p.Area > 0);
    }

    /// <summary>
    /// The areas as one, ground under several of them once. With NTS's robust overlay: the older UnaryUnionOp stops at edges that
    /// nearly touch, which contours cut from a grid have everywhere.
    /// </summary>
    public static Geometry Merge(IReadOnlyCollection<Polygon> areas)
    {
        ArgumentNullException.ThrowIfNull(areas);
        return areas.Count == 1 ? areas.First() : OverlayNGRobust.Union(areas);
    }

    /// <summary>The polygons in EPSG:3035 metres.</summary>
    public static IReadOnlyDictionary<string, Geometry> ToLaea(IReadOnlyDictionary<string, Geometry> polygons)
    {
        ArgumentNullException.ThrowIfNull(polygons);
        return polygons.ToDictionary(p => p.Key, p => Laea3035.Project(p.Value), StringComparer.Ordinal);
    }
}
