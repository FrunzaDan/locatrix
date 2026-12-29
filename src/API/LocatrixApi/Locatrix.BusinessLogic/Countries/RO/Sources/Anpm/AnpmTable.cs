namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>
/// A sheet exported from ANPM's register: a title row, a header somewhere below it with empty spacer columns, then the rows, whose
/// cells are read by the header's names.
/// </summary>
public sealed class AnpmTable
{
    private AnpmTable(IReadOnlyList<AnpmRow> rows) => Rows = rows;

    public IReadOnlyList<AnpmRow> Rows { get; }

    /// <param name="key">A column every row of the table must fill; the row that names it is the header.</param>
    public static AnpmTable Of(IReadOnlyList<string[]> sheet, string key, string what)
    {
        ArgumentNullException.ThrowIfNull(sheet);
        var at = sheet.Select((r, i) => (r, i)).FirstOrDefault(r => r.r.Any(c => c?.Trim() == key), (r: [], i: -1)).i;
        if (at < 0)
        {
            throw new InvalidDataException($"{what}: no column '{key}'; the layout changed.");
        }

        var columns = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < sheet[at].Length; i++)
        {
            if (sheet[at][i]?.Trim() is { Length: > 0 } name)
            {
                columns.TryAdd(name, i);
            }
        }

        return new AnpmTable([.. sheet.Skip(at + 1).Select(r => new AnpmRow(r, columns, what)).Where(r => r[key].Length > 0)]);
    }
}

/// <summary>A row read by column name; a column the header does not have stops the step, an empty cell is "".</summary>
public sealed class AnpmRow(string[] cells, IReadOnlyDictionary<string, int> columns, string what)
{
    public string this[string column] =>
        columns.TryGetValue(column, out var i) ? i < cells.Length ? (cells[i] ?? "").Trim() : ""
        : throw new InvalidDataException($"{what}: no column '{column}'; the layout changed.");

    /// <summary>All cells, to tell a row that is in the file twice.</summary>
    public string Whole => string.Join('\u001F', cells.Select(c => c?.Trim()));
}
