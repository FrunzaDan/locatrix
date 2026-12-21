using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Overlays;

/// <summary>Everything an overlay builder needs. Builders never write files themselves.</summary>
/// <param name="Bbox">The country's bounding box [west, south, east, north] from the county boundaries, when known.</param>
/// <param name="country">The pack the builder runs against; tests of builders that do not read it may leave it out.</param>
public sealed class OverlayContext(
    IRawStore raw, GeographyReference geography, IssueLog issues, double[]? bbox, DateTimeOffset buildTime, ICountryPack? country = null)
{
    public IRawStore Raw { get; } = raw;

    public GeographyReference Geography { get; } = geography;

    /// <summary>The country the builder runs against (see <see cref="BuildContext.Country"/>).</summary>
    public ICountryPack Country => country ?? throw new InvalidOperationException("This overlay context was made without a country pack.");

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
/// <param name="Licence">
/// The layer's own licence when a share-alike source requires one (ADR-0018): published in the catalog and, with the
/// sources' attribution, in the GeoJSON file itself. Null for the other overlays, whose files stay as they were.
/// </param>
/// <param name="Time">The layer is shown one period at a time by this date property (ADR-0045); null: every feature at once.</param>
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
    OverlayTileSpec? Tiles = null,
    Licence? Licence = null,
    OverlayTime? Time = null);

/// <param name="Archive">
/// A PMTiles archive the builder made itself (<see cref="OverlayTiling.Archive(OverlayDraft, IReadOnlyDictionary{ValueTuple{int, int, int}, byte[]}, double[])"/>),
/// for a layer too large to hold as features (the flood zones, ADR-0017); null: cut from <paramref name="Features"/>.
/// </param>
/// <param name="FeatureCount">The source areas drawn in that archive, when the GeoJSON only holds an overview of them.</param>
/// <param name="FilePeriod">
/// The one period ("2025") <paramref name="Features"/> hold, and hold whole, when the layer is by period
/// (<see cref="OverlayDraft.Time"/>) and its other periods are in the archive only (<see cref="OverlayInfo.FilePeriod"/>).
/// </param>
public sealed record OverlayBuildOutput(
    OverlayDraft Overlay, IReadOnlyList<OverlayFeature> Features, byte[]? Archive = null, int? FeatureCount = null, string? FilePeriod = null);

/// <summary>
/// Thrown by an overlay builder that has nothing to build for its country (its pack lacks a member the layer needs): the
/// step ends as published with no features and <see cref="Code"/> / the message as an info issue, not as a failure.
/// </summary>
public sealed class OverlaySkippedException(string code, string message) : Exception(message)
{
    /// <summary>The info issue's code.</summary>
    public string Code => code;
}

/// <summary>Builds one map overlay (ADR-0013). Implementations are registered in DI.</summary>
public interface IOverlayBuilder
{
    string OverlayId { get; }

    Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct);
}

/// <summary>Writes overlay features as a compact RFC 7946 FeatureCollection.</summary>
public static class OverlayGeoJson
{
    private static readonly JsonSerializerOptions CreditOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>
    /// The layer as GeoJSON with its <paramref name="credits"/> (sources, attributions, licences, disclaimer) as RFC 7946
    /// foreign members before the features (ADR-0025, 2026-12-04 amendment; the own licence of an OSM layer, ADR-0018).
    /// </summary>
    public static byte[] Write(OverlayBuildOutput output, ArtifactCredits credits)
    {
        ArgumentNullException.ThrowIfNull(output);
        ArgumentNullException.ThrowIfNull(credits);
        var declared = output.Overlay.Properties.Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteString("type", "FeatureCollection");
            w.WriteNumber("schemaVersion", ContractVersion.Current);
            PublishedCredits.WriteMembers(w, credits, CreditOptions);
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
