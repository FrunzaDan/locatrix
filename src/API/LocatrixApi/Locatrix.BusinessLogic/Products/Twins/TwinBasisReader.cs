using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Twins;

/// <summary>
/// Reads the basis values of the twins step from the published observations (ADR-0009) and picks each indicator's
/// period nearest the start year (ADR-0066). Only the rows of the wanted indicator, places and years are kept, and of a
/// dataset published in yearly parts only the parts of the years within the tolerance are read.
/// </summary>
public sealed class TwinBasisReader(IArtifactStore store)
{
    private readonly Dictionary<string, byte[]> _files = new(StringComparer.Ordinal);

    /// <summary>Rows kept so far (for the report).</summary>
    public int ValuesRead { get; private set; }

    /// <summary>
    /// The indicator's values for <paramref name="places"/> at its period nearest the start year, or null when no period
    /// within the tolerance has values for at least <paramref name="minShare"/> of them. Throws when the dataset cannot
    /// be read.
    /// </summary>
    public (string Period, IReadOnlyDictionary<string, double> Values)? Nearest(
        DatasetInfo dataset, string indicatorId, TwinBasisLevel basis, IReadOnlyList<string> places, double minShare)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(basis);
        ArgumentNullException.ThrowIfNull(places);
        var wanted = places.ToHashSet(StringComparer.Ordinal);
        bool InWindow(string year) =>
            int.TryParse(year.AsSpan(0, Math.Min(4, year.Length)), NumberStyles.None, CultureInfo.InvariantCulture, out var y)
            && Math.Abs(y - basis.StartYear) <= basis.ToleranceYears;
        var byPeriod = new Dictionary<string, Dictionary<string, double>>(StringComparer.Ordinal);
        var parts = Collect(File(dataset.ObservationsPath), dataset.ObservationsPath, indicatorId, wanted, InWindow, byPeriod);
        foreach (var path in parts.Where(p => InWindow(p.Year)).Select(p => p.Path))
        {
            Collect(File(path), path, indicatorId, wanted, InWindow, byPeriod);
        }

        ValuesRead += byPeriod.Values.Sum(v => v.Count);
        var period = NearestPeriod(
            byPeriod.Select(p => (p.Key, p.Value.Count)), basis.StartYear, basis.ToleranceYears, (int)Math.Ceiling(minShare * places.Count));
        return period is null ? null : (period, byPeriod[period]);
    }

    /// <summary>
    /// The period nearest <paramref name="startYear"/> (by its year, the first four characters) within
    /// <paramref name="tolerance"/> years with at least <paramref name="minPlaces"/> places; ties go to the period before
    /// the start (it describes the start), then to the one with more places, then the earlier. Null when none.
    /// </summary>
    public static string? NearestPeriod(IEnumerable<(string Period, int Places)> periods, int startYear, int tolerance, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(periods);
        return periods
            .Select(p => (p.Period, p.Places, Year: YearOf(p.Period)))
            .Where(p => p.Year is { } y && Math.Abs(y - startYear) <= tolerance && p.Places >= minPlaces)
            .OrderBy(p => Math.Abs(p.Year!.Value - startYear))
            .ThenBy(p => p.Year > startYear)
            .ThenByDescending(p => p.Places)
            .ThenBy(p => p.Period, StringComparer.Ordinal)
            .Select(p => p.Period)
            .FirstOrDefault();
    }

    private static int? YearOf(string period) =>
        period.Length >= 4 && int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var y) ? y : null;

    private byte[] File(string path)
    {
        if (!_files.TryGetValue(path, out var bytes))
        {
            bytes = store.Read(path) ?? throw new FileNotFoundException($"Published observations not found: {path}");
            _files[path] = bytes;
        }

        return bytes;
    }

    /// <summary>Keeps the wanted rows of one file (period → place → value); returns its yearly parts when it is a manifest.</summary>
    private static List<(string Year, string Path)> Collect(
        byte[] bytes, string file, string indicatorId, HashSet<string> places, Func<string, bool> inWindow,
        Dictionary<string, Dictionary<string, double>> byPeriod)
    {
        var parts = new List<(string Year, string Path)>();
        string[] columns = ["indicator", "geo", "period", "value"];
        var reader = new Utf8JsonReader(bytes, new JsonReaderOptions { MaxDepth = 16 });
        if (!reader.Read() || reader.TokenType != JsonTokenType.StartObject)
        {
            throw new InvalidDataException($"{file}: not a JSON object.");
        }

        while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
        {
            var name = reader.GetString();
            reader.Read();
            switch (name)
            {
                case PublishedFileVersion.Member:
                    PublishedFileVersion.Check(ref reader, file);
                    break;
                case "columns" when reader.TokenType == JsonTokenType.StartArray:
                    var list = new List<string>();
                    while (reader.Read() && reader.TokenType == JsonTokenType.String)
                    {
                        list.Add(reader.GetString()!);
                    }

                    columns = [.. list];
                    break;
                case "parts" when reader.TokenType == JsonTokenType.StartArray:
                    using (var doc = JsonDocument.ParseValue(ref reader))
                    {
                        parts.AddRange(doc.RootElement.EnumerateArray().Select(p => (p.GetProperty("year").GetString()!, p.GetProperty("path").GetString()!)));
                    }

                    break;
                case "rows" when reader.TokenType == JsonTokenType.StartArray:
                    Rows(ref reader, file, columns, indicatorId, places, inWindow, byPeriod);
                    break;
                default:
                    reader.Skip();
                    break;
            }
        }

        return parts;
    }

    private static void Rows(
        ref Utf8JsonReader reader, string file, string[] columns, string indicatorId, HashSet<string> places, Func<string, bool> inWindow,
        Dictionary<string, Dictionary<string, double>> byPeriod)
    {
        var (indicatorAt, geoAt, periodAt, valueAt) = (Array.IndexOf(columns, "indicator"), Array.IndexOf(columns, "geo"), Array.IndexOf(columns, "period"), Array.IndexOf(columns, "value"));
        if (indicatorAt < 0 || geoAt < 0 || periodAt < 0 || valueAt < 0)
        {
            throw new InvalidDataException($"{file}: the columns lack indicator, geo, period or value.");
        }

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

            if (value is not { } v || !double.IsFinite(v) || cells[indicatorAt] != indicatorId || cells[geoAt] is not { } geo || !places.Contains(geo)
                || cells[periodAt] is not { } period || !inWindow(period))
            {
                continue;
            }

            if (!byPeriod.TryGetValue(period, out var values))
            {
                byPeriod[period] = values = new Dictionary<string, double>(StringComparer.Ordinal);
            }

            values.TryAdd(geo, v);
        }
    }
}
