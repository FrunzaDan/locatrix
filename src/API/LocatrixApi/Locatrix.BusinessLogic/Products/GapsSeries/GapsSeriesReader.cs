using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>One indicator's values at one level and period, by place index: NaN where a place has none, its flag or null.</summary>
public sealed class PeriodValues(int places)
{
    public double[] Values { get; } = Enumerable.Repeat(double.NaN, places).ToArray();

    public string?[] Flags { get; } = new string?[places];
}

/// <summary>What <see cref="GapsSeriesReader.Read"/> found in a dataset published per year.</summary>
/// <param name="Coverage">(indicator, level) → the periods the manifest lists, as the web app's outline reads them.</param>
/// <param name="Values">(indicator, level, period) → the values of the places of the level.</param>
public sealed record GapsSeriesRead(
    IReadOnlyDictionary<(string Indicator, string Level), IReadOnlyList<string>> Coverage,
    IReadOnlyDictionary<(string Indicator, string Level, string Period), PeriodValues> Values,
    int FilesRead,
    long BytesRead);

/// <summary>
/// Reads every row of the wanted indicators of a dataset published per year (ADR-0009, 2026-12-03 amendment) with its
/// flag: the manifest's coverage and every yearly file. A dataset published as one file is not read (null): the web app
/// loads it whole for any period, so a series file would save nothing. A row repeated for the same place and period keeps
/// the last, as the web app's index does.
/// </summary>
public static class GapsSeriesReader
{
    /// <param name="placeOf">geo id → (level, place index at that level); null for places of a level not read.</param>
    /// <param name="placeCounts">level → its number of places.</param>
    public static GapsSeriesRead? Read(
        IArtifactStore store, string observationsPath, IReadOnlySet<string> indicators,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(observationsPath);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var bytes = store.Read(observationsPath) ?? throw new FileNotFoundException($"Published observations not found: {observationsPath}");
        using var manifest = JsonDocument.Parse(bytes);
        var root = manifest.RootElement;
        PublishedFileVersion.Check(root, observationsPath);
        if (!root.TryGetProperty("parts", out var parts) || parts.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        var coverage = new Dictionary<(string, string), IReadOnlyList<string>>();
        if (root.TryGetProperty("coverage", out var byIndicator) && byIndicator.ValueKind == JsonValueKind.Object)
        {
            foreach (var indicator in byIndicator.EnumerateObject().Where(i => indicators.Contains(i.Name)))
            {
                foreach (var level in indicator.Value.EnumerateObject().Where(l => placeCounts.ContainsKey(l.Name)))
                {
                    coverage[(indicator.Name, level.Name)] = [.. level.Value.EnumerateArray().Select(p => p.GetString()!)];
                }
            }
        }

        var values = new Dictionary<(string, string, string), PeriodValues>();
        var filesRead = 1;
        long bytesRead = bytes.Length;
        foreach (var part in parts.EnumerateArray())
        {
            var path = part.GetProperty("path").GetString()!;
            var partBytes = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
            ReadRows(partBytes, path, indicators, placeOf, placeCounts, values);
            filesRead++;
            bytesRead += partBytes.Length;
        }

        return new GapsSeriesRead(coverage, values, filesRead, bytesRead);
    }

    private static void ReadRows(
        byte[] bytes, string file, IReadOnlySet<string> indicators, Func<string, (string Level, int Index)?> placeOf,
        IReadOnlyDictionary<string, int> placeCounts, Dictionary<(string, string, string), PeriodValues> collected)
    {
        var columns = new[] { "indicator", "geo", "period", "value" };
        var reader = new Utf8JsonReader(bytes, new JsonReaderOptions { MaxDepth = 16 });
        Expect(reader.Read() && reader.TokenType == JsonTokenType.StartObject, file, "not a JSON object");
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
                    Rows(ref reader, file, columns, indicators, placeOf, placeCounts, collected);
                    break;
                case PublishedFileVersion.Member:
                    PublishedFileVersion.Check(ref reader, file);
                    break;
                default:
                    reader.Skip();
                    break;
            }
        }
    }

    private static void Rows(
        ref Utf8JsonReader reader, string file, string[] columns, IReadOnlySet<string> indicators,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts,
        Dictionary<(string, string, string), PeriodValues> collected)
    {
        var indicatorAt = Array.IndexOf(columns, "indicator");
        var geoAt = Array.IndexOf(columns, "geo");
        var periodAt = Array.IndexOf(columns, "period");
        var valueAt = Array.IndexOf(columns, "value");
        var flagAt = Array.IndexOf(columns, "flag");
        Expect(indicatorAt >= 0 && geoAt >= 0 && periodAt >= 0 && valueAt >= 0, file, "columns lack indicator, geo, period or value");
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

            if (value is not { } v || !double.IsFinite(v) || cells[indicatorAt] is not { } indicator || !indicators.Contains(indicator)
                || cells[geoAt] is not { } geo || placeOf(geo) is not { } place || cells[periodAt] is not { } period)
            {
                continue;
            }

            var key = (indicator, place.Level, period);
            if (!collected.TryGetValue(key, out var at))
            {
                collected[key] = at = new PeriodValues(placeCounts[place.Level]);
            }

            at.Values[place.Index] = v;
            at.Flags[place.Index] = flagAt >= 0 ? cells[flagAt] : null;
        }
    }

    private static void Expect(bool condition, string file, string what)
    {
        if (!condition)
        {
            throw new InvalidDataException($"{file}: published observations unreadable: {what}.");
        }
    }
}
