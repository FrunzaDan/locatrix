using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>Everything an overlay builder needs. Builders never write files themselves.</summary>
/// <param name="Bbox">The country's bounding box [west, south, east, north] from the county boundaries, when known.</param>
public sealed class OverlayContext(IRawStore raw, GeographyReference geography, IssueLog issues, double[]? bbox, DateTimeOffset buildTime)
{
    public IRawStore Raw { get; } = raw;

    public GeographyReference Geography { get; } = geography;

    public IssueLog Issues { get; } = issues;

    public double[]? Bbox { get; } = bbox;

    public DateTimeOffset BuildTime { get; } = buildTime;

    /// <summary>Source records read, used for the build report.</summary>
    public int RowsRead { get; set; }
}

/// <summary>
/// One feature of an overlay. <paramref name="Properties"/> values are strings, numbers or null; keys must be
/// declared in <see cref="OverlayDraft.Properties"/>. <paramref name="DetailGeometry"/> is the full-resolution
/// geometry for vector tiles when <paramref name="Geometry"/> is simplified for the GeoJSON file (ADR-0016).
/// </summary>
public sealed record OverlayFeature(
    string Id, string Name, Geometry Geometry, IReadOnlyDictionary<string, object?> Properties, Geometry? DetailGeometry = null);

/// <summary>Publish the overlay as vector tiles too, for zooms <paramref name="MinZoom"/> to <paramref name="MaxZoom"/> (ADR-0016).</summary>
public sealed record OverlayTileSpec(int MinZoom, int MaxZoom);

/// <summary>Overlay metadata as known to the builder (version, path and counts are filled by the publisher).</summary>
public sealed record OverlayDraft(
    string Id,
    string Title,
    string Description,
    string Category,
    string Geometry,
    IReadOnlyList<string> SourceIds,
    string Period,
    IReadOnlyList<OverlayProperty> Properties,
    OverlayStyle Style,
    IReadOnlyList<string> SourceUrls,
    DateTimeOffset RetrievedAt,
    string? SourceUpdatedAt,
    IReadOnlyList<string> Notes,
    int Decimals,
    OverlayTileSpec? Tiles = null);

public sealed record OverlayBuildOutput(OverlayDraft Overlay, IReadOnlyList<OverlayFeature> Features);

/// <summary>Builds one map overlay (ADR-0013). Implementations are registered in DI.</summary>
public interface IOverlayBuilder
{
    string OverlayId { get; }

    Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct);
}

/// <summary>Writes overlay features as a compact RFC 7946 FeatureCollection.</summary>
public static class OverlayGeoJson
{
    public static byte[] Write(OverlayBuildOutput output)
    {
        var declared = output.Overlay.Properties.Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteString("type", "FeatureCollection");
            w.WriteStartArray("features");
            foreach (var f in output.Features)
            {
                w.WriteStartObject();
                w.WriteString("type", "Feature");
                w.WriteString("id", f.Id);
                w.WriteStartObject("properties");
                w.WriteString("id", f.Id);
                w.WriteString("name", f.Name);
                foreach (var (key, value) in f.Properties)
                {
                    if (!declared.Contains(key))
                    {
                        throw new InvalidOperationException($"Overlay {output.Overlay.Id}: property '{key}' is not declared.");
                    }

                    w.WritePropertyName(key);
                    switch (value)
                    {
                        case null:
                            w.WriteNullValue();
                            break;
                        case string s:
                            w.WriteStringValue(s);
                            break;
                        case int i:
                            w.WriteNumberValue(i);
                            break;
                        case long l:
                            w.WriteNumberValue(l);
                            break;
                        case double d when double.IsFinite(d):
                            w.WriteNumberValue(d);
                            break;
                        default:
                            throw new InvalidOperationException($"Overlay {output.Overlay.Id}: unsupported value for '{key}'.");
                    }
                }

                w.WriteEndObject();
                GeoJsonGeometry.Write(w, f.Geometry, output.Overlay.Decimals);
                w.WriteEndObject();
            }

            w.WriteEndArray();
            w.WriteEndObject();
        }

        return buffer.ToArray();
    }
}
