using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>One indicator's values at one level and period, by place index (NaN where a place has none).</summary>
public sealed record LatestSeries(string IndicatorId, string Level, string Period, double[] Values, int Count);

/// <summary>What <see cref="LatestValues.Read"/> found in a dataset.</summary>
/// <param name="Series">Each wanted indicator at each level where some period has enough places, at the latest such period.</param>
/// <param name="FilesRead">Files parsed (the dataset file and the yearly parts read).</param>
/// <param name="BytesRead">Their size.</param>
public sealed record LatestRead(IReadOnlyList<LatestSeries> Series, int FilesRead, long BytesRead);

/// <summary>What <see cref="LatestValues.ReadPeriods"/> found: values by (indicator, level, period), and the files read.</summary>
/// <param name="Breaks">The periods read where a value carries a flag the catalog marks as a break in the series (ADR-0106).</param>
public sealed record PeriodRead(
    IReadOnlyDictionary<(string Indicator, string Level, string Period), double[]> Values, int FilesRead, long BytesRead,
    IReadOnlySet<(string Indicator, string Level, string Period)> Breaks);

/// <summary>
/// Reads the published observations of a dataset (ADR-0009) for the links step: only the wanted indicators at the
/// scanned levels, as doubles by place index, and only the latest period with values for at least the minimum places.
/// A dataset published in yearly parts is read newest year first, skipping years where no unresolved indicator has
/// values, and only as far back as an indicator needs (at most <see cref="MaxParts"/> parts holding its values), so a
/// scan reads a small part of the published data.
/// </summary>
public static class LatestValues
{
    /// <summary>The most yearly parts holding an indicator's values read for it before it is given up.</summary>
    public const int MaxParts = 3;

    /// <param name="placeOf">geo id → (level, place index at that level); null for places of a level not scanned.</param>
    /// <param name="placeCounts">level → its number of places (the length of the value arrays).</param>
    /// <param name="skipCoverageGaps">Leave out values the catalog flags as coverage gaps (ADR-0027), as the browser's
    /// Clusters and Stand-outs tabs do; Links keeps them (documented there).</param>
    /// <param name="skipSmallGroups">Leave out values of too few people or firms to be ranked (ADR-0103): the stand-outs.</param>
    public static LatestRead Read(
        IArtifactStore store, DatasetInfo dataset, IReadOnlySet<string> indicators,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts, int minPlaces,
        bool skipCoverageGaps = false, bool skipSmallGroups = false)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var bytes = store.Read(dataset.ObservationsPath) ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        var collected = new Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>>();
        var skip = (dataset.Flags ?? []).Where(f => (skipCoverageGaps && f.CoverageGap == true) || (skipSmallGroups && f.SmallGroup == true))
            .Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var filter = new RowFilter(indicators, null, skip.Count > 0 ? skip : null);
        var root = ReadFile(bytes, dataset.ObservationsPath, filter, placeOf, collected);
        var filesRead = 1;
        long bytesRead = bytes.Length;
        var tried = new Dictionary<(string Indicator, string Level), int>();
        foreach (var (year, path) in (root.Parts ?? []).OrderByDescending(p => p.Year, StringComparer.Ordinal))
        {
            // Read a year only when a wanted indicator has no period with enough places yet, has values that year and
            // has not yet been looked for in MaxParts parts. A year without such an indicator is skipped, not the end:
            // an indicator whose newest values are older than other indicators' is still read.
            var keys = root.Coverage
                .Where(c => indicators.Contains(c.Key.Indicator) && placeCounts.ContainsKey(c.Key.Level))
                .Where(c => !Resolved(collected, c.Key, minPlaces) && tried.GetValueOrDefault(c.Key) < MaxParts)
                .Where(c => c.Value.Any(p => p.StartsWith(year, StringComparison.Ordinal)))
                .Select(c => c.Key)
                .ToList();
            if (keys.Count == 0)
            {
                continue;
            }

            var part = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
            ReadFile(part, path, filter, placeOf, collected);
            filesRead++;
            bytesRead += part.Length;
            foreach (var key in keys)
            {
                tried[key] = tried.GetValueOrDefault(key) + 1;
            }
        }

        var series = new List<LatestSeries>();
        foreach (var ((indicator, level), periods) in collected.OrderBy(c => c.Key.Indicator, StringComparer.Ordinal).ThenBy(c => c.Key.Level, StringComparer.Ordinal))
        {
            if (periods.Where(p => p.Value.Count >= minPlaces).OrderByDescending(p => p.Key, StringComparer.Ordinal).FirstOrDefault() is not { Key: not null } latest)
            {
                continue;
            }

            var values = new double[placeCounts[level]];
            Array.Fill(values, double.NaN);
            foreach (var (index, value) in latest.Value)
            {
                values[index] = value;
            }

            series.Add(new LatestSeries(indicator, level, latest.Key, values, latest.Value.Count));
        }

        return new LatestRead(series, filesRead, bytesRead);
    }

    /// <summary>
    /// Reads every earlier year of the indicators <paramref name="latest"/> holds (ADR-0101): for each year before the
    /// latest period's, the year's last period with values for enough places. Coverage gaps kept, as in the latest values.
    /// </summary>
    /// <param name="indicators">The indicators to read; the others of <paramref name="latest"/> are left alone.</param>
    /// <returns>(indicator, level) → its earlier periods, newest first.</returns>
    public static (IReadOnlyDictionary<(string Indicator, string Level), IReadOnlyList<LinkPeriodValues>> Values, int FilesRead, long BytesRead) ReadEarlier(
        IArtifactStore store, DatasetInfo dataset, IReadOnlySet<string> indicators, LatestRead latest,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(latest);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var newest = latest.Series.Where(s => indicators.Contains(s.IndicatorId))
            .GroupBy(s => (s.IndicatorId, s.Level)).ToDictionary(g => g.Key, g => g.Select(s => s.Period).Max(StringComparer.Ordinal)!);
        var values = new Dictionary<(string Indicator, string Level), IReadOnlyList<LinkPeriodValues>>();
        if (newest.Count == 0)
        {
            return (values, 0, 0);
        }

        var bytes = store.Read(dataset.ObservationsPath) ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        var collected = new Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>>();
        var filter = new RowFilter(newest.Keys.Select(k => k.IndicatorId).ToHashSet(StringComparer.Ordinal), null, null);
        var root = ReadFile(bytes, dataset.ObservationsPath, filter, placeOf, collected);
        var filesRead = 1;
        long bytesRead = bytes.Length;
        var years = root.Coverage.Where(c => newest.ContainsKey(c.Key)).SelectMany(c => c.Value.Select(p => p.Length >= 4 ? p[..4] : p))
            .ToHashSet(StringComparer.Ordinal);
        foreach (var (_, path) in (root.Parts ?? []).Where(p => root.Coverage.Count == 0 || years.Contains(p.Year)))
        {
            var part = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
            ReadFile(part, path, filter, placeOf, collected);
            filesRead++;
            bytesRead += part.Length;
        }

        foreach (var (key, last) in newest)
        {
            if (!collected.TryGetValue(key, out var periods))
            {
                continue;
            }

            values[key] =
            [
                .. periods.Where(p => p.Value.Count >= minPlaces && IndicatorPairs.Year(p.Key) is { } year && year < IndicatorPairs.Year(last))
                    .GroupBy(p => IndicatorPairs.Year(p.Key)).Select(g => g.MaxBy(p => p.Key, StringComparer.Ordinal))
                    .OrderByDescending(p => p.Key, StringComparer.Ordinal)
                    .Select(p => new LinkPeriodValues(p.Key, ByPlace(p.Value, placeCounts[key.Level]))),
            ];
        }

        return (values, filesRead, bytesRead);
    }

    private static double[] ByPlace(List<(int Index, double Value)> rows, int placeCount)
    {
        var array = new double[placeCount];
        Array.Fill(array, double.NaN);
        foreach (var (index, value) in rows)
        {
            array[index] = value;
        }

        return array;
    }

    /// <summary>
    /// Reads the given periods of the given indicators at the scanned levels (the links' change test, ADR-0088): the
    /// dataset file and only the yearly parts of the periods asked for. A value the catalog flags as a coverage gap
    /// (ADR-0027) is left out, as the Correlation tab's change axes leave it out (ADR-0030).
    /// </summary>
    /// <param name="wanted">(indicator, level) → the periods wanted there.</param>
    /// <param name="placeCounts">level → its number of places (the length of the value arrays).</param>
    /// <param name="skipCoverageGaps">Leave out coverage-gap values (the change test); the relations files keep them, as
    /// their latest values do (relations wave).</param>
    /// <returns>(indicator, level, period) → values by place index (NaN where a place has none), for every wanted period with a value.</returns>
    public static PeriodRead ReadPeriods(
        IArtifactStore store, DatasetInfo dataset, IReadOnlyDictionary<(string Indicator, string Level), IReadOnlySet<string>> wanted,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts, bool skipCoverageGaps = true)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(wanted);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var gaps = skipCoverageGaps
            ? (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal)
            : [];
        var filter = new RowFilter(
            wanted.Keys.Select(k => k.Indicator).ToHashSet(StringComparer.Ordinal),
            (indicator, level, period) => wanted.TryGetValue((indicator, level), out var periods) && periods.Contains(period),
            gaps.Count > 0 ? gaps : null,
            (dataset.Flags ?? []).Where(f => f.SeriesBreak == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal));
        var bytes = store.Read(dataset.ObservationsPath) ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        var collected = new Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>>();
        var root = ReadFile(bytes, dataset.ObservationsPath, filter, placeOf, collected);
        var filesRead = 1;
        long bytesRead = bytes.Length;
        // A yearly part is read only when a wanted indicator has a wanted period in it at a wanted level (by the
        // manifest's coverage when it has one).
        var years = new HashSet<string>(StringComparer.Ordinal);
        foreach (var ((indicator, level), periods) in wanted)
        {
            var published = root.Coverage.Count == 0 ? null : root.Coverage.GetValueOrDefault((indicator, level));
            years.UnionWith(periods.Where(p => published is null ? root.Coverage.Count == 0 : published.Contains(p, StringComparer.Ordinal))
                .Select(p => p.Length >= 4 ? p[..4] : p));
        }

        foreach (var (year, path) in (root.Parts ?? []).Where(p => years.Contains(p.Year)).OrderByDescending(p => p.Year, StringComparer.Ordinal))
        {
            var part = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
            ReadFile(part, path, filter, placeOf, collected);
            filesRead++;
            bytesRead += part.Length;
        }

        var values = new Dictionary<(string Indicator, string Level, string Period), double[]>();
        foreach (var ((indicator, level), periods) in collected)
        {
            foreach (var (period, rows) in periods)
            {
                var array = new double[placeCounts[level]];
                Array.Fill(array, double.NaN);
                foreach (var (index, value) in rows)
                {
                    array[index] = value;
                }

                values[(indicator, level, period)] = array;
            }
        }

        return new PeriodRead(values, filesRead, bytesRead, filter.Breaks);
    }

    /// <summary>
    /// Which values a read keeps: the indicators, optionally only some (indicator, level, period), and not the flags listed.
    /// <see cref="Breaks"/> collects where a value read carries one of <paramref name="BreakFlags"/>.
    /// </summary>
    private sealed record RowFilter(
        IReadOnlySet<string> Indicators, Func<string, string, string, bool>? Keep, IReadOnlySet<string>? SkipFlags, IReadOnlySet<string>? BreakFlags = null)
    {
        public HashSet<(string Indicator, string Level, string Period)> Breaks { get; } = [];
    }

    private static bool Resolved(
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected, (string, string) key, int minPlaces) =>
        collected.TryGetValue(key, out var periods) && periods.Values.Any(v => v.Count >= minPlaces);

    /// <summary>Collects the wanted values of one file; returns its parts and coverage when it is a manifest.</summary>
    private static ObservationFile ReadFile(
        byte[] bytes, string file, RowFilter filter, Func<string, (string Level, int Index)?> placeOf,
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected) =>
        ObservationDecoder.Read(bytes, file, (indicator, _) => filter.Indicators.Contains(indicator), block =>
        {
            for (var i = 0; i < block.Count; i++)
            {
                if (placeOf(block.Place(i)) is not { } place
                    || (filter.Keep is { } keep && !keep(block.Indicator, place.Level, block.Period))
                    || (filter.SkipFlags is { } skip && block.Flag(i) is { } flag && skip.Contains(flag)))
                {
                    continue;
                }

                if (filter.BreakFlags is { Count: > 0 } breaks && block.Flag(i) is { } code && breaks.Contains(code))
                {
                    filter.Breaks.Add((block.Indicator, place.Level, block.Period));
                }

                if (!collected.TryGetValue((block.Indicator, place.Level), out var periods))
                {
                    collected[(block.Indicator, place.Level)] = periods = new Dictionary<string, List<(int, double)>>(StringComparer.Ordinal);
                }

                if (!periods.TryGetValue(block.Period, out var values))
                {
                    periods[block.Period] = values = [];
                }

                values.Add((place.Index, block.Value(i)));
            }
        });
}
