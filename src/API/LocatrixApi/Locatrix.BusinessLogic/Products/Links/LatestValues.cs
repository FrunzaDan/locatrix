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

/// <summary>
/// Reads the published observations of a dataset (ADR-0009) for the links step: only the wanted indicators at the
/// scanned levels, as doubles by place index, and only the latest period with values for at least the minimum places.
/// A dataset published in yearly parts is read newest year first, and only as far back as an indicator needs (at most
/// <see cref="MaxParts"/> parts), so a scan reads a small part of the published data.
/// </summary>
public static class LatestValues
{
    /// <summary>The most yearly parts read for one dataset.</summary>
    public const int MaxParts = 3;

    /// <param name="placeOf">geo id → (level, place index at that level); null for places of a level not scanned.</param>
    /// <param name="placeCounts">level → its number of places (the length of the value arrays).</param>
    public static LatestRead Read(
        IArtifactStore store, DatasetInfo dataset, IReadOnlySet<string> indicators,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var bytes = store.Read(dataset.ObservationsPath) ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        var collected = new Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>>();
        var root = ParseFile(bytes, indicators, placeOf, collected);
        var filesRead = 1;
        long bytesRead = bytes.Length;
        if (root.Parts.Count > 0)
        {
            var partsRead = 0;
            foreach (var (year, path) in root.Parts.OrderByDescending(p => p.Year, StringComparer.Ordinal))
            {
                // Read a year only while a wanted indicator has no period with enough places yet and has values that year.
                var unresolved = root.Coverage
                    .Where(c => indicators.Contains(c.Key.Indicator) && placeCounts.ContainsKey(c.Key.Level))
                    .Where(c => !Resolved(collected, c.Key, minPlaces))
                    .Any(c => c.Value.Any(p => p.StartsWith(year, StringComparison.Ordinal)));
                if (!unresolved || partsRead == MaxParts)
                {
                    break;
                }

                var part = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
                ParseFile(part, indicators, placeOf, collected);
                partsRead++;
                filesRead++;
                bytesRead += part.Length;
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

    private static bool Resolved(
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected, (string, string) key, int minPlaces) =>
        collected.TryGetValue(key, out var periods) && periods.Values.Any(v => v.Count >= minPlaces);

    private sealed record Root(IReadOnlyList<(string Year, string Path)> Parts, IReadOnlyDictionary<(string Indicator, string Level), IReadOnlyList<string>> Coverage);

    /// <summary>Collects the wanted rows of one file; returns its parts and coverage when it is a manifest.</summary>
    private static Root ParseFile(
        byte[] bytes, IReadOnlySet<string> indicators, Func<string, (string Level, int Index)?> placeOf,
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
                    ReadRows(ref reader, columns, indicators, placeOf, collected);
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
        ref Utf8JsonReader reader, string[] columns, IReadOnlySet<string> indicators, Func<string, (string Level, int Index)?> placeOf,
        Dictionary<(string Indicator, string Level), Dictionary<string, List<(int Index, double Value)>>> collected)
    {
        var indicatorAt = Array.IndexOf(columns, "indicator");
        var geoAt = Array.IndexOf(columns, "geo");
        var periodAt = Array.IndexOf(columns, "period");
        var valueAt = Array.IndexOf(columns, "value");
        Expect(indicatorAt >= 0 && geoAt >= 0 && periodAt >= 0 && valueAt >= 0, "columns lack indicator, geo, period or value");
        var cells = new string?[columns.Length];
        while (reader.Read() && reader.TokenType == JsonTokenType.StartArray)
        {
            double? value = null;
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

            if (value is not { } v || !double.IsFinite(v) || cells[indicatorAt] is not { } indicator || !indicators.Contains(indicator)
                || cells[geoAt] is not { } geo || placeOf(geo) is not { } place || cells[periodAt] is not { } period)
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
