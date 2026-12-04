using System.Globalization;
using System.Text.Json;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Publishing;

/// <summary>
/// The changelog of the published data (<c>changelog.json</c>, ADR-0034 2026-12-04 amendment): before a catalog is
/// written, it is compared with the one it replaces, and every dataset or overlay whose version changed, or that was
/// added or removed, gets an entry dated with the build. A stale or failed step keeps its version and adds nothing; an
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
    public static byte[]? UpdateFile(byte[]? existing, PublishedCatalog? previous, PublishedCatalog current)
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
        }

        return Update(log, previous, current) is { } updated ? JsonSerializer.SerializeToUtf8Bytes(updated, Indented) : null;
    }

    /// <returns>The changelog with this build's entries first, or null when it has none (and the file exists).</returns>
    public static ChangelogArtifact? Update(ChangelogArtifact? existing, PublishedCatalog? previous, PublishedCatalog current)
    {
        if (existing is null)
        {
            return new ChangelogArtifact(ChangelogArtifact.CurrentSchemaVersion, Seed(current));
        }

        var entries = Changes(previous, current, current.GeneratedAt.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        return entries.Count == 0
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
    public static IReadOnlyList<ChangelogEntry> Changes(PublishedCatalog? previous, PublishedCatalog current, string date)
    {
        var before = (previous is null ? [] : Entries(previous)).ToDictionary(e => (e.Kind, e.Id));
        var after = Entries(current).ToDictionary(e => (e.Kind, e.Id));
        var changes = new List<ChangelogEntry>();
        foreach (var (key, now) in after)
        {
            if (!before.TryGetValue(key, out var then))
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

    private sealed record Entry(string Kind, string Id, string Version, int? Observations, int? Features);

    private static IEnumerable<Entry> Entries(PublishedCatalog catalog) =>
        catalog.Datasets.Select(d => new Entry(ChangelogKinds.Dataset, d.Id, d.Version, d.ObservationCount, null))
            .Concat((catalog.Overlays ?? []).Select(o => new Entry(ChangelogKinds.Overlay, o.Id, o.Version, null, o.FeatureCount)));
}
