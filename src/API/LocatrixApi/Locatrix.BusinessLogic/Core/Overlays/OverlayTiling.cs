using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Overlays;

/// <summary>Publishes an overlay as a PMTiles archive of one MVT layer (ADR-0016).</summary>
public static class OverlayTiling
{
    /// <summary>Above this size the build report warns (archives are committed with the published data).</summary>
    public const long WarnBytes = 10L * 1024 * 1024;

    /// <summary>The MVT layer name: the overlay id.</summary>
    public static string LayerName(OverlayDraft draft) => draft.Id;

    public static byte[] Archive(OverlayBuildOutput output) =>
        Archive(output.Overlay, Cut(output.Overlay, output.Features), Bounds(output.Features));

    /// <summary>The features' vector tiles (uncompressed MVT by z, x, y), from their detail geometry when they have one.</summary>
    public static Dictionary<(int Z, int X, int Y), byte[]> Cut(OverlayDraft draft, IReadOnlyList<OverlayFeature> features)
    {
        var spec = draft.Tiles ?? throw new InvalidOperationException($"Overlay {draft.Id} does not ask for tiles.");
        return VectorTiler.Tile([.. features.Select(f => new VectorFeature(f.DetailGeometry ?? f.Geometry, Properties(f)))], LayerName(draft), spec.MinZoom, spec.MaxZoom);
    }

    /// <summary>The box [west, south, east, north] around the geometries the tiles are cut from.</summary>
    public static double[] Bounds(IReadOnlyList<OverlayFeature> features)
    {
        var bounds = new Envelope();
        foreach (var f in features)
        {
            bounds.ExpandToInclude((f.DetailGeometry ?? f.Geometry).EnvelopeInternal);
        }

        return [bounds.MinX, bounds.MinY, bounds.MaxX, bounds.MaxY];
    }

    /// <summary>
    /// An archive of tiles cut before: by <see cref="Cut"/>, or by the builder itself (a layer too large to hold as features).
    /// </summary>
    public static byte[] Archive(OverlayDraft draft, IReadOnlyDictionary<(int Z, int X, int Y), byte[]> tiles, double[] bounds)
    {
        var spec = draft.Tiles ?? throw new InvalidOperationException($"Overlay {draft.Id} does not ask for tiles.");
        var fields = new Dictionary<string, string> { ["id"] = "String", ["name"] = "String" };
        foreach (var p in draft.Properties)
        {
            fields[p.Id] = p.Kind == OverlayPropertyKind.Number ? "Number" : "String";
        }

        var metadata = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["name"] = draft.Title,
            ["description"] = draft.Description,
            ["attribution"] = Attribution(draft),
            ["type"] = "overlay",
            ["vector_layers"] = new[]
            {
                new Dictionary<string, object>
                {
                    ["id"] = LayerName(draft), ["fields"] = fields, ["minzoom"] = spec.MinZoom, ["maxzoom"] = spec.MaxZoom,
                },
            },
        });
        return PmTilesWriter.Write(tiles, new PmTilesInfo(spec.MinZoom, spec.MaxZoom, bounds, metadata));
    }

    /// <summary>
    /// The metadata's <c>attribution</c> (ADR-0025 amendment): the overlay's sources' required attributions, as its
    /// GeoJSON credits join them.
    /// </summary>
    public static string Attribution(OverlayDraft draft)
    {
        ArgumentNullException.ThrowIfNull(draft);
        return PublishedCredits.AttributionOf(draft.SourceIds, SourceRegistry.All);
    }

    /// <summary><c>id</c>, <c>name</c> and every declared property with a value (MVT has no null).</summary>
    private static List<KeyValuePair<string, object>> Properties(OverlayFeature feature)
    {
        var properties = new List<KeyValuePair<string, object>> { new("id", feature.Id), new("name", feature.Name) };
        properties.AddRange(feature.Properties
            .Where(p => p.Value is not null)
            .Select(p => new KeyValuePair<string, object>(p.Key, p.Value!)));
        return properties;
    }
}
