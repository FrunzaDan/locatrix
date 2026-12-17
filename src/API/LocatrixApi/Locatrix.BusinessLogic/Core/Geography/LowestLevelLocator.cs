using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// Point-in-polygon over the lowest-level polygons: an STR-tree of their envelopes, each polygon tested with a
/// <see cref="PointInAreaIndex"/> (what a prepared geometry's <c>Covers</c> gives, in a few bytes a segment).
/// </summary>
public sealed class LowestLevelLocator
{
    private readonly STRtree<(GeoEntity Place, PointInAreaIndex Polygon)> index = new();

    /// <param name="polygons">Place id → polygon; ids the geography does not know are left out.</param>
    public LowestLevelLocator(IReadOnlyDictionary<string, Geometry> polygons, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(polygons);
        ArgumentNullException.ThrowIfNull(geography);
        foreach (var (id, polygon) in polygons.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            if (geography.Matcher.ById(id) is { } place)
            {
                index.Insert(polygon.EnvelopeInternal, (place, new PointInAreaIndex(polygon)));
            }
        }

        index.Build();
    }

    /// <summary>The place whose polygon covers the point (the lowest id on a shared border); null outside every polygon.</summary>
    public GeoEntity? Find(Point point)
    {
        ArgumentNullException.ThrowIfNull(point);
        if (point.IsEmpty)
        {
            return null;
        }

        return index.Query(point.EnvelopeInternal)
            .Where(c => c.Polygon.Covers(point.Coordinate))
            .Select(c => c.Place)
            .OrderBy(p => p.Id, StringComparer.Ordinal)
            .FirstOrDefault();
    }
}
