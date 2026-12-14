using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>
/// One row of a SITUR list: its cells by the header's column names, compared as name keys (case, diacritics and
/// punctuation ignored: "Județ" with ț or ţ). Read in memory only, never published.
/// </summary>
public sealed class SiturRow(IReadOnlyDictionary<string, string> cellsByKey, int line)
{
    /// <summary>The row's line in the sheet (1-based), for issue texts.</summary>
    public int Line { get; } = line;

    /// <summary>The trimmed cell of a column; empty when the column is missing or the cell is blank.</summary>
    public string this[string column] => cellsByKey.TryGetValue(NameNormalizer.Key(column), out var value) ? value : "";

    /// <summary>A row of the given cells, keyed like a parsed sheet's (for tests).</summary>
    public static SiturRow Of(IEnumerable<KeyValuePair<string, string>> cells, int line = 0)
    {
        ArgumentNullException.ThrowIfNull(cells);
        var byKey = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (name, value) in cells)
        {
            byKey.TryAdd(NameNormalizer.Key(name), value);
        }

        return new SiturRow(byKey, line);
    }
}

/// <summary>
/// A SITUR list as its daily export gives it (<c>ExportToExcel?type=…</c>, one XLSX sheet): a title row "LISTA … -
/// ACTUALIZATĂ LA 08.12.2026", the header row, then one row per entry. Columns are found by their header text, so a
/// moved column is read; a missing one is the caller's to report.
/// </summary>
/// <param name="Title">The title row as published.</param>
/// <param name="UpdatedOn">The date after "ACTUALIZATĂ LA", or null when the title has none.</param>
/// <param name="Columns">The header's column names, trimmed, in sheet order.</param>
/// <param name="Rows">The data rows (blank rows skipped).</param>
public sealed partial record SiturSheet(string Title, DateOnly? UpdatedOn, IReadOnlyList<string> Columns, IReadOnlyList<SiturRow> Rows)
{
    /// <summary>
    /// Reads the first sheet of a SITUR export: the first non-blank row is the title, the next non-blank row the header.
    /// Cells are trimmed; numbers come back as the invariant text <see cref="XlsReader"/> writes. Throws
    /// <see cref="InvalidDataException"/> when the sheet has no header.
    /// </summary>
    public static SiturSheet Parse(byte[] xlsx)
    {
        ArgumentNullException.ThrowIfNull(xlsx);
        var sheets = XlsReader.ReadSheets(xlsx);
        var sheet = sheets.Count > 0 ? sheets[0] : throw new InvalidDataException("The SITUR export has no sheet.");
        var lines = sheet.Rows.Select((cells, i) => (Cells: cells.Select(c => Collapse(c)).ToArray(), Line: i + 1))
            .Where(r => r.Cells.Any(c => c.Length > 0))
            .ToList();
        if (lines.Count < 2)
        {
            throw new InvalidDataException("The SITUR export has no title and header rows.");
        }

        var title = string.Join(' ', lines[0].Cells.Where(c => c.Length > 0));
        var header = lines[1].Cells;
        var columns = header.Select((name, i) => (name, i)).Where(c => c.name.Length > 0).ToList();
        if (columns.Count < 2)
        {
            throw new InvalidDataException($"The SITUR export's second row is not a header: '{string.Join(" | ", header)}'.");
        }

        var rows = new List<SiturRow>(lines.Count - 2);
        foreach (var (cells, line) in lines.Skip(2))
        {
            rows.Add(SiturRow.Of(columns.Select(c => new KeyValuePair<string, string>(c.name, c.i < cells.Length ? cells[c.i] : "")), line));
        }

        return new SiturSheet(title, DateIn(title), [.. columns.Select(c => c.name)], rows);
    }

    /// <summary>The date after "ACTUALIZATĂ LA" (any case, with or without diacritics) in a list's title, or null.</summary>
    public static DateOnly? DateIn(string title)
    {
        ArgumentNullException.ThrowIfNull(title);
        var match = UpdatedRegex().Match(NameNormalizer.Key(title));
        return match.Success && DateOnly.TryParseExact(match.Groups["date"].Value.Replace(' ', '.'), "d.M.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : null;
    }

    /// <summary>True when the header has every one of <paramref name="names"/>.</summary>
    public bool Has(params string[] names) => names.All(n => FirstColumn(n) is not null);

    /// <summary>The first of <paramref name="names"/> the header has (compared as name keys), or null (lists name one column differently).</summary>
    public string? FirstColumn(params string[] names) =>
        names.FirstOrDefault(n => Columns.Any(c => NameNormalizer.Key(c) == NameNormalizer.Key(n)));

    private static string Collapse(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    // NameNormalizer.Key upper-cases, drops diacritics and turns punctuation into spaces: "actualizată la 08.12.2026" → "ACTUALIZATA LA 08 12 2026".
    [GeneratedRegex(@"ACTUALIZATA LA (?<date>\d{1,2} \d{1,2} \d{4})", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex UpdatedRegex();
}
