using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>One row (CSV) or feature (GeoJSON) of a points file, as text, numbered from 1 after the header.</summary>
/// <param name="Problem">Why the row cannot be a point (wrong number of fields, no point geometry), or null.</param>
public sealed record PointsRow(int Number, double? Longitude, double? Latitude, IReadOnlyDictionary<string, string?> Cells, string? Problem = null);

/// <summary>
/// Reads the rows of a <c>points</c> file (ADR-0061) without interpreting them: cells stay text, coordinates are read as
/// numbers where they can be. The file is UTF-8 (a byte-order mark is skipped); bytes that are not UTF-8 become U+FFFD,
/// which the builder reports. A declared column the file lacks stops the step: the format has changed.
/// </summary>
public static class PointsReader
{
    private static readonly UTF8Encoding Utf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: false);

    public static IReadOnlyList<PointsRow> Read(byte[] bytes, PointsFormatSpecFile format, IReadOnlyCollection<string> columns)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        ArgumentNullException.ThrowIfNull(format);
        ArgumentNullException.ThrowIfNull(columns);
        var text = Utf8.GetString(bytes).TrimStart('﻿');
        return format.Type == PointsKind.Csv ? Csv(text, format, columns) : GeoJson(text, columns);
    }

    private static List<PointsRow> Csv(string text, PointsFormatSpecFile format, IReadOnlyCollection<string> columns)
    {
        var records = CsvReader.Parse(text, format.Delimiter?[0] ?? ',');
        if (records.Count == 0)
        {
            throw new InvalidDataException("The file is empty.");
        }

        var header = records[0].Select(h => h.Trim()).ToList();
        var missing = columns.Concat([format.Latitude!, format.Longitude!]).Distinct(StringComparer.Ordinal).Where(c => !header.Contains(c)).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"The header has no column {string.Join(", ", missing.Select(m => $"'{m}'"))}; it has: {string.Join(", ", header)}.");
        }

        var rows = new List<PointsRow>();
        foreach (var (record, index) in records.Skip(1).Select((r, i) => (r, i + 1)))
        {
            if (record.Length == 1 && record[0].Length == 0)
            {
                continue;
            }

            if (record.Length != header.Count)
            {
                rows.Add(new PointsRow(index, null, null, new Dictionary<string, string?>(), $"{record.Length} fields, the header has {header.Count}"));
                continue;
            }

            var cells = header.Select((h, i) => (h, record[i])).DistinctBy(c => c.h).ToDictionary(c => c.h, c => (string?)c.Item2, StringComparer.Ordinal);
            rows.Add(new PointsRow(index, Number(cells[format.Longitude!], format), Number(cells[format.Latitude!], format), cells));
        }

        return rows;
    }

    private static List<PointsRow> GeoJson(string text, IReadOnlyCollection<string> columns)
    {
        using var document = JsonDocument.Parse(text);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("features", out var features) || features.ValueKind != JsonValueKind.Array)
        {
            throw new InvalidDataException("The file is not a GeoJSON FeatureCollection.");
        }

        var rows = new List<PointsRow>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (feature, index) in features.EnumerateArray().Select((f, i) => (f, i + 1)))
        {
            var cells = new Dictionary<string, string?>(StringComparer.Ordinal);
            if (feature.TryGetProperty("properties", out var properties) && properties.ValueKind == JsonValueKind.Object)
            {
                foreach (var p in properties.EnumerateObject())
                {
                    cells[p.Name] = p.Value.ValueKind switch
                    {
                        JsonValueKind.Null => null,
                        JsonValueKind.String => p.Value.GetString(),
                        _ => p.Value.GetRawText(),
                    };
                    seen.Add(p.Name);
                }
            }

            var (lon, lat, problem) = Point(feature);
            rows.Add(new PointsRow(index, lon, lat, cells, problem));
        }

        var missing = columns.Where(c => !seen.Contains(c)).ToList();
        if (rows.Count > 0 && missing.Count > 0)
        {
            throw new InvalidDataException($"No feature has the property {string.Join(", ", missing.Select(m => $"'{m}'"))}.");
        }

        return rows;
    }

    private static (double? Lon, double? Lat, string? Problem) Point(JsonElement feature)
    {
        if (!feature.TryGetProperty("geometry", out var geometry) || geometry.ValueKind != JsonValueKind.Object
            || !geometry.TryGetProperty("type", out var type) || type.GetString() != "Point"
            || !geometry.TryGetProperty("coordinates", out var c) || c.ValueKind != JsonValueKind.Array || c.GetArrayLength() < 2)
        {
            return (null, null, "no Point geometry");
        }

        return (Number(c[0].GetRawText(), null), Number(c[1].GetRawText(), null), null);
    }

    /// <summary>
    /// A cell as a number, or null when it is not one. Without <see cref="PointsFormatSpecFile.DecimalSeparator"/> and
    /// <see cref="PointsFormatSpecFile.ThousandsSeparator"/> (or without a format: GeoJSON's JSON numbers) it is read as
    /// <see cref="Numbers.TryParseFinite(string?, out double)"/> reads it ("12.5", "1e3"). With either, it must be digits
    /// with an optional sign, groups of three after the first one to three digits when it has separators, and decimals
    /// after the decimal mark ("1.234,5", "44,4268", "20,599"); "12,34" with ',' for thousands, or "1e3", is not a number.
    /// </summary>
    public static double? Number(string? text, PointsFormatSpecFile? format)
    {
        var trimmed = text?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }

        if (format is not { DecimalSeparator: not null } and not { ThousandsSeparator: not null })
        {
            return Numbers.TryParseFinite(trimmed, out var plain) ? plain : null;
        }

        var (point, thousands) = (format.DecimalSeparator ?? ".", format.ThousandsSeparator);
        var grouped = thousands is null ? "" : $@"\d{{1,3}}(?:{Regex.Escape(thousands)}\d{{3}})+|";
        if (!Regex.IsMatch(trimmed, $@"^[+-]?(?:{grouped}\d+)(?:{Regex.Escape(point)}\d+)?$", RegexOptions.CultureInvariant))
        {
            return null;
        }

        var invariant = (thousands is null ? trimmed : trimmed.Replace(thousands, "", StringComparison.Ordinal)).Replace(point, ".", StringComparison.Ordinal);
        return Numbers.TryParseFinite(invariant, out var value) ? value : null;
    }
}
