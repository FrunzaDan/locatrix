using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Publishes an overlay build (ADR-0013): checks its style (<see cref="OverlayStyleChecks"/>), writes its GeoJSON with
/// the credits as foreign members and, for a tiled overlay, its vector tiles (ADR-0016), and returns its catalog entry.
/// A failed or empty build keeps the previous entry, marked stale (<see cref="StaleEntries"/>).
/// </summary>
/// <param name="sources">The source registry, for the credits.</param>
public sealed class OverlayPublisher(IArtifactStore store, IReadOnlyList<SourceInfo> sources)
{
    /// <returns>The catalog entry, or null when the overlay failed and nothing was published before.</returns>
    public OverlayInfo? Publish(
        string overlayId, OverlayBuildOutput? output, IssueLog issues, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(geography);
        var previousEntry = previous?.Overlays?.FirstOrDefault(o => o.Id == overlayId);
        if (output is not null && output.Features.Count == 0)
        {
            StaleEntries.ReportEmpty(issues, "features", previousKept: previousEntry is not null);
        }

        if (output is null || output.Features.Count == 0 || issues.HasErrors)
        {
            return StaleEntries.Keep(previousEntry);
        }

        var duplicates = output.Features.GroupBy(f => f.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"Overlay {overlayId} has duplicate feature ids: {string.Join(", ", duplicates.Take(10))}");
        }

        var draft = output.Overlay;
        OverlayStyleChecks.Validate(draft);
        CheckFilePeriod(output);
        // Credits as RFC 7946 foreign members (ADR-0025, 2026-12-04 amendment); hashed with the rest of the file.
        var bytes = OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(draft, sources, issues));
        var archive = draft.Tiles is null ? null : output.Archive ?? OverlayTiling.Archive(output);
        var version = ArtifactVersion.Next(previousEntry?.Version, ArtifactVersion.OverlayHash(bytes, archive), buildTime);

        var relative = $"overlays/{draft.Id}/features.geojson";
        store.Write(relative, bytes);
        issues.Info("overlay.size", $"{output.Features.Count} features, {bytes.Length / 1024} KB.");
        var tiles = archive is not null && draft.Tiles is { } spec ? WriteTiles(draft, spec, archive, issues) : null;

        return new OverlayInfo(
            draft.Id, draft.Title, draft.Description, draft.Category, geography.CountryCode, draft.Geometry, draft.SourceIds, draft.Period,
            output.FeatureCount ?? output.Features.Count, issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published, version, relative,
            draft.Properties, draft.Style,
            CatalogProvenance.Of(draft.SourceUrls, draft.RetrievedAt, draft.SourceUpdatedAt, geography.Edition, draft.Notes),
            tiles,
            draft.Licence,
            draft.Time,
            ByteSize: bytes.LongLength,
            FilePeriod: output.FilePeriod,
            FileFeatureCount: tiles is null ? null : output.Features.Count);
    }

    /// <summary>A period said of the file must be true of every feature written: the web app draws the file for that period.</summary>
    private static void CheckFilePeriod(OverlayBuildOutput output)
    {
        if (output.FilePeriod is not { } period)
        {
            return;
        }

        var time = output.Overlay.Time
            ?? throw new InvalidDataException($"Overlay {output.Overlay.Id} says its file holds {period}, but it is not shown by period.");
        var other = output.Features.FirstOrDefault(f => f.Properties.GetValueOrDefault(time.Property) is not string date || !date.StartsWith(period, StringComparison.Ordinal));
        if (period.Length == 0 || other is not null)
        {
            throw new InvalidDataException($"Overlay {output.Overlay.Id} says its file holds {period} only, but feature {other?.Id} is not of it.");
        }
    }

    /// <summary>Writes the tile archive next to the GeoJSON; its size goes to the report, a warning above <see cref="OverlayTiling.WarnBytes"/>.</summary>
    private OverlayTiles WriteTiles(OverlayDraft draft, OverlayTileSpec spec, byte[] archive, IssueLog issues)
    {
        var tiles = new OverlayTiles($"overlays/{draft.Id}/tiles.pmtiles", OverlayTiling.LayerName(draft), spec.MinZoom, spec.MaxZoom, archive.LongLength);
        store.Write(tiles.Path, archive);
        issues.Info("overlay.tiles", $"Vector tiles, zoom {spec.MinZoom}–{spec.MaxZoom}: {archive.Length / 1024} KB.");
        if (archive.Length > OverlayTiling.WarnBytes)
        {
            issues.Warning("overlay.tiles.size",
                string.Create(CultureInfo.InvariantCulture, $"The tile archive is {archive.Length / (1024.0 * 1024):0.0} MB, above {OverlayTiling.WarnBytes / (1024 * 1024)} MB: reconsider the zooms or the hosting (ADR-0016)."));
        }

        return tiles;
    }
}
