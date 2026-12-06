using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Overlays;

/// <summary>Publishes an overlay as a PMTiles archive of one MVT layer (ADR-0016).</summary>
public static class OverlayTiling
{
    /// <summary>Above this size the build report warns (archives are committed with the published data).</summary>
    public const long WarnBytes = 10L * 1024 * 1024;

    /// <summary>The MVT layer name: the overlay id.</summary>
    public static string LayerName(OverlayDraft draft) => draft.Id;

    public static byte[] Archive(OverlayBuildOutput output)
    {
        var draft = output.Overlay;
        var spec = draft.Tiles ?? throw new InvalidOperationException($"Overlay {draft.Id} does not ask for tiles.");
        var features = output.Features.Select(f => new VectorFeature(f.DetailGeometry ?? f.Geometry, Properties(f))).ToList();
        var tiles = VectorTiler.Tile(features, LayerName(draft), spec.MinZoom, spec.MaxZoom);

        var bounds = features.Select(f => f.Geometry.EnvelopeInternal).Aggregate((a, b) =>
        {
            var e = a.Copy();
            e.ExpandToInclude(b);
            return e;
        });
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

        return PmTilesWriter.Write(tiles, new PmTilesInfo(
            spec.MinZoom, spec.MaxZoom, [bounds.MinX, bounds.MinY, bounds.MaxX, bounds.MaxY], metadata));
    }

    /// <summary>
    /// An archive of tiles the builder cut itself (a layer too large for <see cref="Archive(OverlayBuildOutput)"/>), with the
    /// same metadata.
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
