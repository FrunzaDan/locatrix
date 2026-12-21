using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>Reads and writes the catalog's files (<see cref="CatalogFiles"/>, ADR-0044) and its changelog (ADR-0034 amendment).</summary>
public sealed class CatalogPublisher(IArtifactStore store)
{
    /// <summary>The published catalog as one (its core, details and texts files, ADR-0044); null when there is none.</summary>
    public PublishedCatalog? Read() => CatalogFiles.Read(store.Read, store.List);

    /// <summary>
    /// Writes the catalog's files and its changelog entries. A catalog whose files all equal the ones on disk apart from
    /// <c>generatedAt</c> (every step kept or rebuilt to the same files, ADR-0038) keeps the files' bytes, their time
    /// included: <c>generatedAt</c> says when the catalog's content last changed. Otherwise every file is written with the
    /// new time, and a texts or descriptions file the catalog no longer has (a language or a dataset gone) is deleted, so
    /// the files on disk are always of one build.
    /// </summary>
    /// <param name="retired">Catalog entries whose builder no longer exists: they stay, and the changelog reports each as removed once.</param>
    /// <param name="issues">Where the changelog's entries under an unknown id are reported; null: not reported.</param>
    /// <returns>Whether the catalog's files were written.</returns>
    public bool Publish(PublishedCatalog catalog, IReadOnlySet<(string Kind, string Id)>? retired = null, IssueLog? issues = null)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        catalog = WithOverlaySizes(catalog, store);
        var previous = Read();
        // The changelog compares with the catalog still on disk, so it goes first (ADR-0034, 2026-12-04 amendment).
        var changelog = PublishedChangelog.UpdateFile(store.Read(PublishedChangelog.FileName), previous, catalog, retired, issues);
        if (changelog is not null)
        {
            store.Write(PublishedChangelog.FileName, changelog);
        }

        var stale = store.List(CatalogFiles.TextsFolder).Concat(store.List(CatalogFiles.DescriptionsFolder))
            .Where(p => p.EndsWith(".json", StringComparison.Ordinal)).ToHashSet(StringComparer.Ordinal);
        if (previous is not null && store.Exists(PublishedChangelog.FileName)
            && CatalogFiles.Serialize(catalog with { GeneratedAt = previous.GeneratedAt }) is var same
            && same.Count == stale.Count + 2
            && same.All(f => store.Read(f.Path) is { } stored && stored.AsSpan().SequenceEqual(f.Bytes)))
        {
            return false;
        }

        foreach (var (path, bytes) in CatalogFiles.Serialize(catalog))
        {
            store.Write(path, bytes);
            stale.Remove(path);
        }

        foreach (var path in stale)
        {
            store.Delete(path);
        }

        return true;
    }

    /// <summary>
    /// The catalog with every overlay's byte sizes (<see cref="OverlayInfo.ByteSize"/>, <see cref="OverlayTiles.ByteSize"/>):
    /// an entry the overlay's publisher measured keeps its sizes; one kept from a catalog written without them (or a size
    /// that is missing) is measured from the file as stored; so is how many features the file of a tiled overlay holds
    /// (<see cref="OverlayInfo.FileFeatureCount"/>). A file that is not there leaves them absent.
    /// </summary>
    public static PublishedCatalog WithOverlaySizes(PublishedCatalog catalog, IArtifactStore store)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(store);
        if (catalog.Overlays is not { } overlays || overlays.All(o => o.ByteSize is not null && o.Tiles is not { ByteSize: null } && (o.Tiles is null || o.FileFeatureCount is not null)))
        {
            return catalog;
        }

        long? Size(string path) => store.Read(path)?.LongLength;
        return catalog with
        {
            Overlays = [.. overlays.Select(o => o with
            {
                ByteSize = o.ByteSize ?? Size(o.Path),
                Tiles = o.Tiles is { ByteSize: null } tiles ? tiles with { ByteSize = Size(tiles.Path) } : o.Tiles,
                FileFeatureCount = o.Tiles is null ? null : o.FileFeatureCount ?? FeaturesIn(store.Read(o.Path)),
            })],
        };
    }

    /// <summary>How many features a stored GeoJSON holds; null when there is none or it cannot be read.</summary>
    private static int? FeaturesIn(byte[]? geoJson)
    {
        if (geoJson is null)
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(geoJson);
            return document.RootElement.ValueKind == JsonValueKind.Object && document.RootElement.TryGetProperty("features", out var features)
                && features.ValueKind == JsonValueKind.Array ? features.GetArrayLength() : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
