using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;

/// <summary>
/// Protected natural areas as a polygon overlay: Natura 2000 sites, national designations (parks, reserves, natural
/// monuments) and Ramsar/UNESCO sites. Each site is simplified on its own (sites overlap; they are not a coverage).
/// </summary>
public sealed class ProtectedAreasOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public string OverlayId => "ro-protected-areas";

    /// <summary>
    /// Highest tile zoom: one tile unit is 4.8 m in Web Mercator, about 3.3 m on the ground in Romania; the map over-zooms
    /// beyond it. Zoom 12 would double the archive (10 MB) for detail finer than the source needs (ADR-0016).
    /// </summary>
    public const int MaxTileZoom = 11;

    /// <summary>GeoJSON simplification tolerance in degrees (~50 m). Small natural monuments keep their shape.</summary>
    public double ToleranceDegrees { get; init; } = 0.0005;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var source = await ProtectedAreasSource.LoadAsync(context.Raw, context.Issues, n => context.RowsRead = n, ct);

        // Larger sites first, so smaller ones are drawn on top of them.
        var features = source.Sites
            .OrderByDescending(s => s.Geometry.Area)
            .ThenBy(s => s.Code, StringComparer.Ordinal)
            .Select(s => new OverlayFeature(s.Code, s.Name, Simplify(s.Geometry), new Dictionary<string, object?>
            {
                ["code"] = s.Code,
                ["designation"] = s.Designation,
                ["group"] = s.Group,
                ["designatedOn"] = s.DesignatedOn,
            }, DetailGeometry: s.Geometry))
            .ToList();

        var counts = features.GroupBy(f => (string)f.Properties["group"]!).ToDictionary(g => g.Key, g => g.Count());
        context.Issues.Info("overlay.groups", string.Join(", ",
            ProtectedAreasSource.Groups.Select(g => $"{g.Label}: {counts.GetValueOrDefault(g.Value)}")));

        var draft = new OverlayDraft(
            OverlayId,
            "Protected natural areas",
            "Natura 2000 sites, national parks, natural parks, reserves and natural monuments, and Ramsar and UNESCO sites, as published by the Ministry of Environment. Sites of different designations overlap.",
            Categories.Environment,
            OverlayGeometry.Polygon,
            [SourceRegistry.ProtectedAreas.Id],
            source.SourceUpdatedAt is { Length: >= 10 } updated ? $"as of {updated[..10]}" : "current",
            [
                new OverlayProperty("code", "Site code", OverlayPropertyKind.Text),
                new OverlayProperty("designation", "Designation", OverlayPropertyKind.Text),
                new OverlayProperty("group", "Group", OverlayPropertyKind.Text),
                new OverlayProperty("designatedOn", "Legal designation date", OverlayPropertyKind.Date),
            ],
            new OverlayStyle(ColorBy: "group", Categories: ProtectedAreasSource.Groups, Hue: OverlayHue.Green),
            [source.SourceUrl],
            source.RetrievedAt,
            source.SourceUpdatedAt,
            [
                "The map draws vector tiles cut from the source polygons, simplified by Locatrix to one tile unit (about 3 m on the ground at zoom 11, the most detailed level; coarser when zoomed out). The downloadable GeoJSON is simplified to about 50 m; use the source for exact borders.",
                "A place can be inside several sites at once (for example a national park that is also a Natura 2000 site).",
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));

        return new OverlayBuildOutput(draft, features);
    }

    private Geometry Simplify(Geometry geometry)
    {
        var simplified = TopologyPreservingSimplifier.Simplify(geometry, ToleranceDegrees);
        if (!simplified.IsValid)
        {
            simplified = GeometryFixer.Fix(simplified);
        }

        return simplified is Polygon or MultiPolygon ? simplified : geometry;
    }
}
