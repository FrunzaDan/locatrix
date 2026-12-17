using System.Text.Json;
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
public sealed record PeriodRead(IReadOnlyDictionary<(string Indicator, string Level, string Period), double[]> Values, int FilesRead, long BytesRead);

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
    public static LatestRead Read(
        IArtifactStore store, DatasetInfo dataset, IReadOnlySet<string> indicators,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts, int minPlaces,
        bool skipCoverageGaps = false)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var bytes = store.Read(dataset.ObservationsPath) ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        var collected = new Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>>();
        var gaps = skipCoverageGaps
            ? (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal)
            : [];
        var filter = new RowFilter(indicators, null, gaps.Count > 0 ? gaps : null);
        var root = ParseFile(bytes, filter, placeOf, collected);
        var filesRead = 1;
        long bytesRead = bytes.Length;
        var tried = new Dictionary<(string Indicator, string Level), int>();
        foreach (var (year, path) in root.Parts.OrderByDescending(p => p.Year, StringComparer.Ordinal))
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
            ParseFile(part, filter, placeOf, collected);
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
            gaps.Count > 0 ? gaps : null);
        var bytes = store.Read(dataset.ObservationsPath) ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        var collected = new Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>>();
        var root = ParseFile(bytes, filter, placeOf, collected);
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

        foreach (var (year, path) in root.Parts.Where(p => years.Contains(p.Year)).OrderByDescending(p => p.Year, StringComparer.Ordinal))
        {
            var part = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
            ParseFile(part, filter, placeOf, collected);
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

        return new PeriodRead(values, filesRead, bytesRead);
    }

    /// <summary>Which rows a parse keeps: the indicators, optionally only some (indicator, level, period), and not the flags listed.</summary>
    private sealed record RowFilter(IReadOnlySet<string> Indicators, Func<string, string, string, bool>? Keep, IReadOnlySet<string>? SkipFlags);

    private static bool Resolved(
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected, (string, string) key, int minPlaces) =>
        collected.TryGetValue(key, out var periods) && periods.Values.Any(v => v.Count >= minPlaces);

    private sealed record Root(IReadOnlyList<(string Year, string Path)> Parts, IReadOnlyDictionary<(string Indicator, string Level), IReadOnlyList<string>> Coverage);

    /// <summary>Collects the wanted rows of one file; returns its parts and coverage when it is a manifest.</summary>
    private static Root ParseFile(
        byte[] bytes, RowFilter filter, Func<string, (string Level, int Index)?> placeOf,
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected)
    {
        var parts = new List<(string Year, string Path)>();
        var coverage = new Dictionary<(string, string), IReadOnlyList<string>>();
        var columns = new[] { "indicator", "geo", "period", "value" };
        var reader = new Utf8JsonReader(bytes, new JsonReaderOptions { MaxDepth = 16 });
        Expect(reader.Read() && reader.TokenType == JsonTokenType.StartObject, "not a JSON object");
        while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
        {
            var name = reader.GetString();
            reader.Read();
            switch (name)
            {
                case "columns" when reader.TokenType == JsonTokenType.StartArray:
                    var list = new List<string>();
                    while (reader.Read() && reader.TokenType == JsonTokenType.String)
                    {
                        list.Add(reader.GetString()!);
                    }

                    columns = [.. list];
                    break;
                case "rows" when reader.TokenType == JsonTokenType.StartArray:
                    ReadRows(ref reader, columns, filter, placeOf, collected);
                    break;
                case "parts" when reader.TokenType == JsonTokenType.StartArray:
                    using (var doc = JsonDocument.ParseValue(ref reader))
                    {
                        parts.AddRange(doc.RootElement.EnumerateArray()
                            .Select(p => (p.GetProperty("year").GetString()!, p.GetProperty("path").GetString()!)));
                    }

                    break;
                case "coverage" when reader.TokenType == JsonTokenType.StartObject:
                    using (var doc = JsonDocument.ParseValue(ref reader))
                    {
                        foreach (var indicator in doc.RootElement.EnumerateObject())
                        {
                            foreach (var level in indicator.Value.EnumerateObject())
                            {
                                coverage[(indicator.Name, level.Name)] = [.. level.Value.EnumerateArray().Select(p => p.GetString()!)];
                            }
                        }
                    }

                    break;
                case PublishedFileVersion.Member:
                    PublishedFileVersion.Check(ref reader, "an observations file");
                    break;
                default:
                    reader.Skip();
                    break;
            }
        }

        return new Root(parts, coverage);
    }

    private static void ReadRows(
        ref Utf8JsonReader reader, string[] columns, RowFilter filter, Func<string, (string Level, int Index)?> placeOf,
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected)
    {
        var indicatorAt = Array.IndexOf(columns, "indicator");
        var geoAt = Array.IndexOf(columns, "geo");
        var periodAt = Array.IndexOf(columns, "period");
        var valueAt = Array.IndexOf(columns, "value");
        var flagAt = filter.SkipFlags is null ? -1 : Array.IndexOf(columns, "flag");
        Expect(indicatorAt >= 0 && geoAt >= 0 && periodAt >= 0 && valueAt >= 0, "columns lack indicator, geo, period or value");
        var cells = new string?[columns.Length];
        while (reader.Read() && reader.TokenType == JsonTokenType.StartArray)
        {
            double? value = null;
            Array.Clear(cells);
            var column = 0;
            while (reader.Read() && reader.TokenType != JsonTokenType.EndArray)
            {
                if (column == valueAt)
                {
                    value = reader.TokenType == JsonTokenType.Number ? reader.GetDouble() : null;
                }
                else if (column < cells.Length)
                {
                    cells[column] = reader.TokenType == JsonTokenType.String ? reader.GetString() : null;
                }

                column++;
            }

            if (value is not { } v || !double.IsFinite(v) || cells[indicatorAt] is not { } indicator || !filter.Indicators.Contains(indicator)
                || cells[geoAt] is not { } geo || placeOf(geo) is not { } place || cells[periodAt] is not { } period
                || (filter.Keep is { } keep && !keep(indicator, place.Level, period))
                || (flagAt >= 0 && cells[flagAt] is { } flag && filter.SkipFlags!.Contains(flag)))
            {
                continue;
            }

            if (!collected.TryGetValue((indicator, place.Level), out var periods))
            {
                collected[(indicator, place.Level)] = periods = new Dictionary<string, List<(int, double)>>(StringComparer.Ordinal);
            }

            if (!periods.TryGetValue(period, out var values))
            {
                periods[period] = values = [];
            }

            values.Add((place.Index, v));
        }
    }

    private static void Expect(bool condition, string what)
    {
        if (!condition)
        {
            throw new InvalidDataException($"Published observations unreadable: {what}.");
        }
    }
}
