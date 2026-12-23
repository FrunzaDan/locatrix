using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The files of a renamed dataset or overlay under its former id (ADR-0063): <c>datasets/&lt;former id&gt;/</c> (and its
/// <c>years/</c>) and <c>overlays/&lt;former id&gt;/</c>. Deleted once the published catalog lists the entry under its new
/// id with the former one in <c>formerIds</c>, so a rename leaves no orphan folder; a folder a catalog entry still points
/// into is never touched. Runs on every build, so a run stopped between the catalog and the deletion is finished by the
/// next one. The files of an entry the pack withdrew (ADR-0102) go the same way.
/// </summary>
public sealed class FormerFolders(IArtifactStore store)
{
    /// <returns>The files deleted, relative to the publish root.</returns>
    public IReadOnlyList<string> Delete(PublishedCatalog catalog, IEnumerable<string>? withdrawn = null)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        var used = catalog.Datasets.Select(d => d.ObservationsPath)
            .Concat((catalog.Overlays ?? []).SelectMany(o => o.Tiles is { } t ? new[] { o.Path, t.Path } : [o.Path]))
            .ToList();
        // A former id that is again a current dataset's id is never cleared (its records folder is not in `used`).
        var current = catalog.Datasets.Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        var folders = catalog.Datasets.SelectMany(d => (d.FormerIds ?? []).Where(f => !current.Contains(f))
                .SelectMany(f => new[] { $"datasets/{f}/years", $"datasets/{f}/items", $"datasets/{f}" }))
            .Concat((catalog.Overlays ?? []).SelectMany(o => (o.FormerIds ?? []).Select(f => $"overlays/{f}")))
            .Concat((withdrawn ?? []).SelectMany(w => new[] { $"datasets/{w}/years", $"datasets/{w}/items", $"datasets/{w}", $"overlays/{w}" }))
            .Where(folder => !used.Any(path => path.StartsWith(folder + "/", StringComparison.Ordinal)));
        var deleted = new List<string>();
        foreach (var file in folders.SelectMany(store.List).Distinct(StringComparer.Ordinal).ToList())
        {
            store.Delete(file);
            deleted.Add(file);
        }

        return deleted;
    }
}
