using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// A dataset's records behind its counts (ADR-0083), checked against the published values and ready to write: the
/// entries sorted, their bytes for the dataset's version hash.
/// </summary>
public sealed record CheckedItems(IReadOnlyList<ItemEntry> Entries, IReadOnlyList<string> Indicators, int Count, byte[] Json,
    IReadOnlyList<ItemsPart> Parts);

/// <summary>One file of a dataset's records: one indicator's entries in one part (a county, ADR-0083).</summary>
public sealed record ItemsPart(string Indicator, string Part, IReadOnlyList<ItemEntry> Entries);

/// <summary>
/// Checks and writes a dataset's <c>items.json</c> (ADR-0083). A record list is published only when it is exactly what
/// the values count: for every indicator with records, at every level they are given at, each value equals the sum of
/// its records' weights (a place without records counts 0), and no record list names a value that is not published.
/// Otherwise nothing is published and the build report says where they differ (<see cref="IssueCodes.ItemsMismatch"/>):
/// a list that does not add up would be an invented answer to "which ones".
/// </summary>
public sealed class ItemsWriter(IArtifactStore store)
{
    /// <summary>At most this many differences are named in the build report.</summary>
    private const int Shown = 8;

    /// <summary>The path of a dataset's records file.</summary>
    public static string PathOf(string datasetId) => $"datasets/{datasetId}/items/";

    /// <summary>The file of one indicator's records in one part.</summary>
    public static string PartPath(string folder, string indicator, string part) => $"{folder}{indicator}.{part}.json";

    /// <summary>The single file earlier builds wrote, removed when the split files are written.</summary>
    private static string LegacyPath(string datasetId) => $"datasets/{datasetId}/items.json";

    /// <summary>
    /// The records checked against <paramref name="observations"/>; null (with a warning) when they do not add up, or
    /// when there are none.
    /// </summary>
    public static CheckedItems? Check(
        DatasetDraft draft, IReadOnlyList<Observation> observations, IReadOnlyList<ItemEntry>? entries, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        if (entries is null || entries.Count == 0)
        {
            return null;
        }

        var problems = new List<string>();
        var indicatorOrder = draft.Indicators.Select((i, n) => (i.Id, n)).ToDictionary(x => x.Id, x => x.n, StringComparer.Ordinal);
        var sums = new Dictionary<(string Indicator, string Place, string Period), double>();
        var levels = new HashSet<(string Indicator, string Level)>();
        foreach (var entry in entries)
        {
            if (!indicatorOrder.ContainsKey(entry.Indicator))
            {
                problems.Add($"records for '{entry.Indicator}', which the dataset does not publish");
                continue;
            }

            if (geography.Matcher.ById(entry.Place)?.Level is not { } level)
            {
                problems.Add($"records for '{entry.Place}', which is not a place of the geography");
                continue;
            }

            levels.Add((entry.Indicator, level));
            var key = (entry.Indicator, entry.Place, entry.Period);
            if (sums.ContainsKey(key))
            {
                problems.Add($"two record lists for {entry.Indicator} in {entry.Place}, {entry.Period}");
                continue;
            }

            double sum = 0;
            foreach (var item in entry.Items)
            {
                var weight = item.Weight ?? 1;
                if (!double.IsFinite(weight) || weight <= 0)
                {
                    problems.Add($"a record of {entry.Indicator} in {entry.Place}, {entry.Period} weighs {weight.ToString(CultureInfo.InvariantCulture)}");
                }

                foreach (var field in item.Fields?.Keys ?? [])
                {
                    if (!ItemFields.All.Contains(field, StringComparer.Ordinal))
                    {
                        problems.Add($"field '{field}' is not one of ItemFields");
                    }
                }

                sum += weight;
            }

            sums[key] = sum;
        }

        var itemised = sums.Keys.Select(k => k.Indicator).ToHashSet(StringComparer.Ordinal);
        var published = new HashSet<(string, string, string)>();
        foreach (var o in observations)
        {
            if (!itemised.Contains(o.IndicatorId) || geography.Matcher.ById(o.GeoId)?.Level is not { } level || !levels.Contains((o.IndicatorId, level)))
            {
                continue;
            }

            var key = (o.IndicatorId, o.GeoId, o.Period);
            published.Add(key);
            var sum = sums.GetValueOrDefault(key);
            if (Math.Abs(sum - o.Value) > 1e-6 * Math.Max(1, Math.Abs(o.Value)))
            {
                problems.Add($"{o.IndicatorId} in {o.GeoId}, {o.Period}: value {Text(o.Value)}, records {Text(sum)}");
            }
        }

        problems.AddRange(sums.Keys.Where(k => !published.Contains(k)).Select(k => $"records for {k.Indicator} in {k.Place}, {k.Period}, which has no published value"));
        if (problems.Count > 0)
        {
            issues.Warning(IssueCodes.ItemsMismatch,
                $"{problems.Count} differences between the records and the published counts, so no record list was published: {string.Join("; ", problems.Take(Shown))}{(problems.Count > Shown ? "; …" : "")}.",
                PathOf(draft.Id));
            return null;
        }

        var sorted = entries
            .Where(e => e.Items.Count > 0)
            .OrderBy(e => indicatorOrder[e.Indicator])
            .ThenBy(e => e.Place, StringComparer.Ordinal)
            .ThenBy(e => e.Period, StringComparer.Ordinal)
            .ToList();
        var indicators = draft.Indicators.Select(i => i.Id).Where(itemised.Contains).ToList();
        var count = sorted.Sum(e => e.Items.Count);
        return new CheckedItems(sorted, indicators, count, JsonSerializer.SerializeToUtf8Bytes(sorted, PublishedJson.Compact),
            Split(sorted, geography));
    }

    /// <summary>
    /// The entries split by indicator and part: an entry at the finest level its indicator has records at goes to its
    /// place's parent (a town's county); a coarser one to its own place, so a county's file holds its towns' records and
    /// its own.
    /// </summary>
    private static List<ItemsPart> Split(IReadOnlyList<ItemEntry> entries, GeographyReference geography)
    {
        var parts = new List<ItemsPart>();
        foreach (var group in entries.GroupBy(e => e.Indicator))
        {
            var parentLevels = group
                .Select(e => geography.Matcher.ById(e.Place)?.ParentId is { } parent ? geography.Matcher.ById(parent)?.Level : null)
                .OfType<string>().ToHashSet(StringComparer.Ordinal);
            parts.AddRange(group
                .GroupBy(e => geography.Matcher.ById(e.Place) is { ParentId: { } parent } place && !parentLevels.Contains(place.Level) ? parent : e.Place,
                    StringComparer.Ordinal)
                .OrderBy(g => g.Key, StringComparer.Ordinal)
                .Select(g => new ItemsPart(group.Key, g.Key, g.ToList())));
        }

        return parts;
    }

    /// <summary>
    /// Writes the checked records with the dataset's id, version and credits and returns the catalog's entry; with no
    /// records, removes a file an earlier build wrote and returns null.
    /// </summary>
    public DatasetItems? Write(string datasetId, string version, ArtifactCredits credits, CheckedItems? items, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var folder = PathOf(datasetId);
        var stale = store.List(folder.TrimEnd('/')).ToHashSet(StringComparer.Ordinal);
        store.Delete(LegacyPath(datasetId));
        if (items is null)
        {
            foreach (var path in stale)
            {
                store.Delete(path);
            }

            return null;
        }

        long bytes = 0;
        var largest = (Path: "", Bytes: 0);
        foreach (var part in items.Parts)
        {
            var path = PartPath(folder, part.Indicator, part.Part);
            var file = ArtifactJson.Write(PublishedJson.Compact,
                [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("version", version)], credits,
                [("entries", part.Entries)]);
            store.Write(path, file);
            stale.Remove(path);
            bytes += file.Length;
            if (file.Length > largest.Bytes)
            {
                largest = (path, file.Length);
            }
        }

        foreach (var path in stale)
        {
            store.Delete(path);
        }

        issues.Info(IssueCodes.ItemsPublished,
            $"{items.Count.ToString("N0", CultureInfo.InvariantCulture)} records of {string.Join(", ", items.Indicators)} published in {items.Parts.Count.ToString("N0", CultureInfo.InvariantCulture)} files ({Kb(bytes)} KB in all, largest {Kb(largest.Bytes)} KB: {largest.Path}).",
            folder);
        var parts = items.Parts.GroupBy(p => p.Indicator)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<string>)[.. g.Select(p => p.Part)], StringComparer.Ordinal);
        return new DatasetItems(folder, items.Indicators, items.Count, parts);
    }

    private static string Kb(long bytes) => Math.Ceiling(bytes / 1024.0).ToString("N0", CultureInfo.InvariantCulture);

    private static string Text(double value) => value.ToString("0.######", CultureInfo.InvariantCulture);
}
