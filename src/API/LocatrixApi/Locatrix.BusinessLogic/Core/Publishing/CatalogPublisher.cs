using Locatrix.BusinessLogic.Core.Abstractions;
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
    /// <returns>Whether the catalog's files were written.</returns>
    public bool Publish(PublishedCatalog catalog, IReadOnlySet<(string Kind, string Id)>? retired = null)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        var previous = Read();
        // The changelog compares with the catalog still on disk, so it goes first (ADR-0034, 2026-12-04 amendment).
        var changelog = PublishedChangelog.UpdateFile(store.Read(PublishedChangelog.FileName), previous, catalog, retired);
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
}
