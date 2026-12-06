using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// Where a sheet's table is: the anchor row (column numbers "1", "2" … or, when a sheet has none, the budget-code row
/// "00.01…"), the first amount column, the first heading row (the one naming "VENITURI"), the unit the sheet states
/// and its code row. Every heading is checked against the layout.
/// </summary>
internal sealed record LocalBudgetTable(int Row, int First, int Count, int HeadingStart, string? Unit, string CodeRow)
{
    /// <summary>Amounts read back from date-formatted cells.</summary>
    public int DateCells { get; set; }

    /// <summary>Columns of the layout the sheet leaves blank (no heading, no amount): no value.</summary>
    public HashSet<int> Blank { get; } = [];

    /// <summary>Cells holding only a punctuation mark, read as empty.</summary>
    public int MarkCells { get; set; }

    /// <summary>Columns accepted by their budget code where the heading names another line (a copying slip in the sheet).</summary>
    public List<string> CodeOnly { get; } = [];

    public static LocalBudgetTable Find(IReadOnlyList<string[]> rows, BudgetLayout layout, string sheet)
    {
        var (anchor, first, numbered) = Anchor(rows, sheet);
        var start = -1;
        for (var i = 0; i < anchor && start < 0; i++)
        {
            if (rows[i].Any(c => NameNormalizer.Key(c) == "VENITURI" || NameNormalizer.Key(c).StartsWith("VENITURI ", StringComparison.Ordinal)))
            {
                start = i;
            }
        }

        if (start < 0)
        {
            throw new InvalidDataException($"Local budgets sheet '{sheet}': no \"VENITURI\" heading above the table.");
        }

        // Some sheets put headings of later columns on a row above the one naming "VENITURI" (Timiș 2013): the
        // headings start right after the title lines ("SITUAȚIA …", "privind …", "Perioada: …").
        for (var i = start - 1; i >= 0; i--)
        {
            if (rows[i].Select(NameNormalizer.Key).Any(k => TitleStarts.Any(t => k.StartsWith(t, StringComparison.Ordinal))))
            {
                start = i + 1;
                break;
            }
        }

        var headingRows = Enumerable.Range(start, (numbered ? anchor : anchor + 1) - start).ToList();
        var codeRow = numbered ? anchor - 1 : anchor;
        var failures = new List<string>();
        var codeOnly = new List<string>();
        var blank = new HashSet<int>();
        for (var c = 0; c < layout.Columns.Count; c++)
        {
            var text = string.Join(" ", headingRows.Select(r => NameNormalizer.Key(LocalBudgetReader.Cell(rows[r], first + c))).Where(k => k.Length > 0));
            var line = layout.Columns[c];
            var missing = MissingWords(line, text);
            if (missing.Count == 0)
            {
                continue;
            }

            if (text.Length == 0 && LocalBudgetReader.Cell(rows[codeRow], first + c).Length == 0 && rows.Skip(anchor + 1).All(r => LocalBudgetReader.Cell(r, first + c).Length == 0))
            {
                blank.Add(c);
                codeOnly.Add($"column {c + 1}, where the table has {line.Id} ({line.Heading}), has no heading and no amounts; no value is published for that line in this county");
                continue;
            }

            var code = new string(LocalBudgetReader.Cell(rows[codeRow], first + c).Where(char.IsAsciiDigit).ToArray());
            var expected = line.Code is null ? "" : new string(line.Code.TakeWhile(ch => ch != '(').Where(char.IsAsciiDigit).ToArray());
            if (code.Length > 0 && code == expected && c > 0 && MissingWords(layout.Columns[c - 1], PreviousText(c)).Count == 0)
            {
                codeOnly.Add($"column {c + 1} is headed '{text}' but carries code {LocalBudgetReader.Cell(rows[codeRow], first + c)} of {line.Id} ({line.Heading}) at that line's place in the table; it is read as {line.Id}");
                continue;
            }

            failures.Add($"column {c + 1} ('{text}') is not {line.Id} (lacks {string.Join(", ", missing)})");
        }

        string PreviousText(int c) => string.Join(" ", headingRows.Select(r => NameNormalizer.Key(LocalBudgetReader.Cell(rows[r], first + c - 1))).Where(k => k.Length > 0));

        if (failures.Count > 0)
        {
            throw new InvalidDataException($"Local budgets sheet '{sheet}': headings differ from the {layout.Name} table: {string.Join("; ", failures.Take(4))}.");
        }

        string? unit = null;
        foreach (var key in rows.Take(anchor).SelectMany(r => r).Select(NameNormalizer.Key))
        {
            if (key.Contains("MILIOANE LEI", StringComparison.Ordinal))
            {
                unit = "milioane lei";
            }
            else if (key == "LEI" && unit is null)
            {
                unit = "lei";
            }
        }

        var codes = string.Join("|", Enumerable.Range(first, layout.Columns.Count).Select(c => LocalBudgetReader.Cell(rows[codeRow], c)));
        var table = new LocalBudgetTable(anchor, first, layout.Columns.Count, start, unit, codes);
        table.CodeOnly.AddRange(codeOnly);
        table.Blank.UnionWith(blank);
        return table;
    }

    private static readonly string[] TitleStarts = ["SITUATIA", "S I T U A T I A", "PRIVIND", "PERIOADA", "PE UNITATI"];

    /// <summary>
    /// The words of a line a heading lacks. A word matches as written or, without spaces, within the heading without
    /// spaces (headings break words across lines: "IMPRUMU TURI"). Words starting with a space (" 60") match as written.
    /// </summary>
    private static List<string> MissingWords(BudgetLine line, string text)
    {
        var compact = text.Replace(" ", "", StringComparison.Ordinal);
        return line.Words.Split(';')
            .Where(w => !w.Split('|').Any(a => text.Contains(a, StringComparison.Ordinal)
                || (!a.StartsWith(' ') && compact.Contains(a.Replace(" ", "", StringComparison.Ordinal), StringComparison.Ordinal))))
            .ToList();
    }

    private static (int Row, int First, bool Numbered) Anchor(IReadOnlyList<string[]> rows, string sheet)
    {
        for (var i = 0; i < Math.Min(rows.Count, 40); i++)
        {
            for (var c = 1; c <= 5; c++)
            {
                if (LocalBudgetReader.Cell(rows[i], c).TrimEnd('.') == "1" && LocalBudgetReader.Cell(rows[i], c + 1).TrimEnd('.') == "2")
                {
                    return (i, c, true);
                }
            }
        }

        for (var i = 0; i < Math.Min(rows.Count, 40); i++)
        {
            for (var c = 1; c <= 5; c++)
            {
                if (LocalBudgetReader.Cell(rows[i], c).StartsWith("00.01", StringComparison.Ordinal))
                {
                    return (i, c, false);
                }
            }
        }

        throw new InvalidDataException($"Local budgets sheet '{sheet}': no row numbering the columns (1, 2 …) and no budget-code row (00.01 …).");
    }
}
