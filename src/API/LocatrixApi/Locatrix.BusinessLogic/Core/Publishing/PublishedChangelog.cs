using System.Globalization;
using System.Text.Json;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The changelog of the published data (<c>changelog.json</c>, ADR-0034 2026-12-04 amendment): before a catalog is
/// written, it is compared with the one it replaces, and every dataset or overlay whose version changed, or that was
/// added or removed, gets an entry dated with the build; a renamed entry (its former id in <c>formerIds</c>, ADR-0063)
/// is "changed" from its version under the former id. A stale or failed step keeps its version and adds nothing; an
/// unchanged rebuild keeps its version too. When the file does not exist yet it is seeded from the versions' dates.
/// </summary>
public static class PublishedChangelog
{
    public const string FileName = "changelog.json";

    private static readonly JsonSerializerOptions Indented = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>
    /// The changelog's new bytes, or null when nothing changed and the file keeps its bytes.
    /// </summary>
    /// <param name="existing">The changelog file as published, or null when there is none yet (it is then seeded).</param>
    /// <param name="previous">The catalog being replaced (null when there is none).</param>
    /// <param name="current">The catalog about to be published.</param>
    /// <exception cref="InvalidDataException">The existing file is not a changelog.</exception>
    /// <param name="retired">Entries of <paramref name="current"/> whose builder is gone (the catalog keeps them, ADR-0034): each is reported as removed once.</param>
    public static byte[]? UpdateFile(byte[]? existing, PublishedCatalog? previous, PublishedCatalog current, IReadOnlySet<(string Kind, string Id)>? retired = null)
    {
        ChangelogArtifact? log = null;
        if (existing is not null)
        {
            try
            {
                log = JsonSerializer.Deserialize<ChangelogArtifact>(existing, Indented);
            }
            catch (JsonException ex)
            {
                throw new InvalidDataException($"{FileName} is not a changelog ({ex.Message}); fix it, or delete it to seed it again from the versions' dates.", ex);
            }

            if (log?.Entries is null)
            {
                throw new InvalidDataException($"{FileName} has no entries; fix it, or delete it to seed it again from the versions' dates.");
            }

            // Version 1 (the contract before ADR-0063) has the same shape and is rewritten as the current one.
            ContractVersion.Check(log.SchemaVersion, ContractVersion.PreviousOwn, FileName);
        }

        return Update(log, previous, current, retired) is { } updated ? JsonSerializer.SerializeToUtf8Bytes(updated, Indented) : null;
    }

    /// <returns>
    /// The changelog with this build's entries first, or null when it has none (and the file exists in the current
    /// version; a file of the version before is written again in the current one).
    /// </returns>
    public static ChangelogArtifact? Update(
        ChangelogArtifact? existing, PublishedCatalog? previous, PublishedCatalog current, IReadOnlySet<(string Kind, string Id)>? retired = null)
    {
        if (existing is null)
        {
            return new ChangelogArtifact(ChangelogArtifact.CurrentSchemaVersion, Seed(current));
        }

        // A retired entry stays in the catalog, so it is reported once: not again while its newest entry is the removal.
        var recorded = existing.Entries.GroupBy(e => (e.Kind, e.Id)).Where(g => g.First().Change == ChangelogChanges.Removed)
            .Select(g => g.Key).ToHashSet();
        var entries = Changes(previous, current, current.GeneratedAt.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), retired, recorded);
        return entries.Count == 0 && existing.SchemaVersion == ChangelogArtifact.CurrentSchemaVersion
            ? null
            : new ChangelogArtifact(ChangelogArtifact.CurrentSchemaVersion, [.. entries, .. existing.Entries]);
    }

    /// <summary>
    /// The first changelog: one "added" entry per dataset and overlay, dated from its version's <c>yyyyMMdd</c> prefix
    /// (the day its current content was first published), newest first. It is not a record of when each was added.
    /// </summary>
    public static IReadOnlyList<ChangelogEntry> Seed(PublishedCatalog catalog) =>
    [
        .. Entries(catalog)
            .Select(e => new ChangelogEntry(DateOf(e.Version, e.Id), e.Kind, e.Id, ChangelogChanges.Added, e.Version,
                ObservationCount: e.Observations, FeatureCount: e.Features, Seeded: true))
            .OrderByDescending(e => e.Date, StringComparer.Ordinal)
            .ThenBy(e => e.Kind, StringComparer.Ordinal)
            .ThenBy(e => e.Id, StringComparer.Ordinal),
    ];

    /// <summary>The entries of one build: what was added, got a new version or was removed, by kind and then id.</summary>
    /// <param name="retired">Entries still in <paramref name="current"/> whose builder is gone: removed, not added or changed.</param>
    /// <param name="alreadyRemoved">Retired entries whose removal the changelog already records.</param>
    public static IReadOnlyList<ChangelogEntry> Changes(
        PublishedCatalog? previous, PublishedCatalog current, string date,
        IReadOnlySet<(string Kind, string Id)>? retired = null, IReadOnlySet<(string Kind, string Id)>? alreadyRemoved = null)
    {
        var before = (previous is null ? [] : Entries(previous)).ToDictionary(e => (e.Kind, e.Id));
        var after = Entries(current).ToDictionary(e => (e.Kind, e.Id));
        // A renamed entry (ADR-0063) is its former entry under a new id: a change of version, not a removal and an addition.
        foreach (var now in after.Values.Where(n => !before.ContainsKey((n.Kind, n.Id))))
        {
            var former = now.FormerIds.FirstOrDefault(f => before.ContainsKey((now.Kind, f)) && !after.ContainsKey((now.Kind, f)));
            if (former is not null)
            {
                before[(now.Kind, now.Id)] = before[(now.Kind, former)] with { Id = now.Id };
                before.Remove((now.Kind, former));
            }
        }

        var changes = new List<ChangelogEntry>();
        foreach (var (key, now) in after)
        {
            if (retired?.Contains(key) == true)
            {
                if (alreadyRemoved?.Contains(key) != true)
                {
                    changes.Add(new ChangelogEntry(date, now.Kind, now.Id, ChangelogChanges.Removed, now.Version,
                        ObservationCount: now.Observations, FeatureCount: now.Features));
                }
            }
            else if (!before.TryGetValue(key, out var then))
            {
                changes.Add(new ChangelogEntry(date, now.Kind, now.Id, ChangelogChanges.Added, now.Version,
                    ObservationCount: now.Observations, FeatureCount: now.Features));
            }
            else if (!string.Equals(then.Version, now.Version, StringComparison.Ordinal))
            {
                changes.Add(new ChangelogEntry(date, now.Kind, now.Id, ChangelogChanges.Changed, now.Version, then.Version,
                    now.Observations, then.Observations, now.Features, then.Features));
            }
        }

        changes.AddRange(before.Where(b => !after.ContainsKey(b.Key)).Select(b => new ChangelogEntry(
            date, b.Value.Kind, b.Value.Id, ChangelogChanges.Removed, b.Value.Version,
            ObservationCount: b.Value.Observations, FeatureCount: b.Value.Features)));
        return [.. changes.OrderBy(e => e.Kind, StringComparer.Ordinal).ThenBy(e => e.Id, StringComparer.Ordinal)];
    }

    /// <summary>A version's date, <c>yyyyMMdd</c> → <c>yyyy-MM-dd</c>.</summary>
    /// <exception cref="InvalidDataException">The version does not start with a valid date.</exception>
    public static string DateOf(string version, string id) =>
        version.Length > 8 && version[8] == '-'
        && DateOnly.TryParseExact(version[..8], "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : throw new InvalidDataException($"{id}: version '{version}' does not start with a yyyyMMdd date.");

    private sealed record Entry(string Kind, string Id, string Version, int? Observations, int? Features, IReadOnlyList<string> FormerIds);

    private static IEnumerable<Entry> Entries(PublishedCatalog catalog) =>
        catalog.Datasets.Select(d => new Entry(ChangelogKinds.Dataset, d.Id, d.Version, d.ObservationCount, null, d.FormerIds ?? []))
            .Concat((catalog.Overlays ?? []).Select(o => new Entry(ChangelogKinds.Overlay, o.Id, o.Version, null, o.FeatureCount, o.FormerIds ?? [])));
}
