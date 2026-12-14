using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// The workbook form of 2025 ("Anexa24_2025.xlsx", dpfbl.mdrap.ro): six sheets ("Sheet1" … "Sheet6") that each stack the
/// 42 counties one below the other ("Judetul: Alba", "-lei-", the headings, the budget-code row, the column numbers, the
/// rows) and each hold one part of the table: revenue (columns 1–21), expenditure by economic title (22–37) or by
/// functional chapter (22 and 38–50), either per UAT ("Detaliere pe consiliu, municipii, orase, comune") or as the county's
/// subtotals only ("La nivel de judet", "Total judet"). Rows name the UAT after the town hall's fiscal code
/// ("4562923 - MUNICIPIUL ALBA IULIA"), not a SIRUTA code. This class puts each county's three parts side by side, by the
/// column numbers, into one sheet of the form the reader knows (numbering row 1–50, a name column), so every heading, row
/// and identity is checked as in the other years; the per-county subtotal sheets become five summaries (T, A–D) that the
/// UAT sheets are checked against. Parts whose rows differ, a column numbered twice with different amounts, or numbers
/// that do not run 1 to the layout's last column fail or are reported, never merged silently.
/// </summary>
public static partial class LocalBudgetStacked
{
    /// <summary>The counties of a stacked workbook as county sheets and per-county summaries, with what was noticed.</summary>
    /// <param name="Counties">One sheet per county, numbered in the order of the UAT sheets ("1 Alba" …).</param>
    /// <param name="Totals">The same counties from the subtotal sheets (sections only), by the same numbers.</param>
    /// <param name="Problems">Problems of a county's rows (sheet name → messages), reported as warnings.</param>
    /// <param name="NotApplicable">Column numbers whose every row holds "X" (line not applicable on the form): read as 0 in
    /// sums and checks, but the line itself has no published value that year (owner, 2026-12-14).</param>
    public sealed record Unstacked(
        IReadOnlyList<Worksheet> Counties,
        IReadOnlyList<Worksheet> Totals,
        IReadOnlyDictionary<string, IReadOnlyList<string>> Problems,
        IReadOnlyList<string> Remarks,
        IReadOnlyList<int> NotApplicable);

    private sealed record Block(string County, IReadOnlyList<string[]> Rows);

    private sealed record Part(string SheetName, bool Detail, IReadOnlyList<string[]> TitleRows, IReadOnlyList<Block> Blocks, IReadOnlyList<int> Numbers);

    /// <summary>Whether a workbook stacks counties in its sheets: a sheet names more than one county ("Judetul: …") in its first column.</summary>
    public static bool IsStacked(IReadOnlyList<Worksheet> sheets) => sheets.Any(s => s.Rows.Count(IsCountyRow) > 1);

    /// <summary>
    /// Puts each county's parts side by side. Throws when the parts do not fit together (a county or a row missing from
    /// a part, column numbers that are not 1 to <paramref name="columns"/>): the year is then left out and reported.
    /// </summary>
    public static Unstacked Unstack(IReadOnlyList<Worksheet> sheets, int columns, string year)
    {
        var remarks = new List<string>();
        var parts = new List<Part>();
        foreach (var sheet in sheets)
        {
            if (!sheet.Rows.Any(IsCountyRow))
            {
                if (sheet.Rows.Any(r => r.Any(c => c.Trim().Length > 0)))
                {
                    remarks.Add($"sheet '{sheet.Name}' stacks no county table and is not read");
                }

                continue;
            }

            parts.Add(ReadPart(sheet, year));
        }

        var detail = Order(parts.Where(p => p.Detail).ToList(), "UAT", year);
        var totals = Order(parts.Where(p => !p.Detail).ToList(), "county subtotal", year);
        var xCells = new SortedDictionary<int, int>();
        var dataRows = new StrongBox<int>(0);
        var loose = new SortedDictionary<int, int>();
        var problems = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        var counties = new List<Worksheet>();
        var counted = new List<Worksheet>();
        var names = detail[0].Blocks.Select(b => b.County).ToList();
        if (totals.Count > 0 && !totals[0].Blocks.Select(b => NameNormalizer.Key(b.County)).Order(StringComparer.Ordinal).SequenceEqual(names.Select(NameNormalizer.Key).Order(StringComparer.Ordinal)))
        {
            throw new InvalidDataException($"Local budgets {year}: the county subtotal sheets list other counties ({totals[0].Blocks.Count}) than the UAT sheets ({names.Count}).");
        }

        for (var i = 0; i < names.Count; i++)
        {
            var name = $"{i + 1} {names[i]}";
            var countyProblems = new List<string>();
            counties.Add(SideBySide(detail, names[i], name, columns, year, xCells, dataRows, loose, countyProblems));
            if (countyProblems.Count > 0)
            {
                problems[name] = countyProblems;
            }

            if (totals.Count > 0)
            {
                counted.Add(SideBySide(totals, names[i], name, columns, year, xCells, dataRows, loose, []));
            }
        }

        remarks.Insert(0,
            $"the workbook stacks the {names.Count} counties one below the other in {parts.Count} sheets, each holding a part of the table: " +
            string.Join("; ", detail.Concat(totals).Select(p => $"'{p.SheetName}' columns {p.Numbers.Min()}–{p.Numbers.Max()}{(p.Numbers.Count == p.Numbers.Max() - p.Numbers.Min() + 1 ? "" : $" ({string.Join(", ", p.Numbers)})")} {(p.Detail ? "per UAT" : "county subtotals")}")) +
            $"; each county's parts are read side by side by their column numbers as one table of {columns} columns{(totals.Count > 0 ? ", and the county subtotal sheets as per-county summaries the UAT sheets are checked against" : "")}");
        var notApplicable = xCells.Where(x => x.Value == dataRows.Value).Select(x => x.Key).ToList();
        if (notApplicable.Count > 0)
        {
            remarks.Add($"{string.Join(", ", notApplicable.Select(c => $"column {c}"))} hold \"X\" (line not applicable on the form) on all {dataRows.Value} rows: no value is published for {(notApplicable.Count == 1 ? "that line" : "those lines")} this year; sums and checks read it as 0");
        }

        var partly = xCells.Where(x => x.Value < dataRows.Value).ToList();
        if (partly.Count > 0)
        {
            remarks.Add($"{string.Join(", ", partly.Select(x => $"column {x.Key}: {x.Value} of {dataRows.Value} cells"))} hold \"X\" (line not applicable on the form) on some rows only: read as 0 there, other rows' amounts published");
        }

        if (loose.Count > 0)
        {
            remarks.Add($"amounts in columns without a number are not part of the table and are not read ({string.Join(", ", loose.Select(x => $"{x.Value} after column {x.Key}"))})");
        }

        return new Unstacked(counties, counted, problems, remarks, notApplicable);
    }

    /// <summary>A sheet's title rows (above the first county), whether it lists UATs, its county blocks and its column numbers (the same in every block).</summary>
    private static Part ReadPart(Worksheet sheet, string year)
    {
        var rows = sheet.Rows;
        var starts = Enumerable.Range(0, rows.Count).Where(i => IsCountyRow(rows[i])).ToList();
        var title = rows.Take(starts[0]).ToList();
        var titleText = NameNormalizer.Key(string.Join(" ", title.SelectMany(r => r)));
        var blocks = new List<Block>();
        IReadOnlyList<int>? numbers = null;
        for (var b = 0; b < starts.Count; b++)
        {
            var end = b + 1 < starts.Count ? starts[b + 1] : rows.Count;
            var county = CountyRow().Match(Cell(rows[starts[b]], 0)).Groups[1].Value.Trim();
            var block = new Block(county, rows.Skip(starts[b]).Take(end - starts[b]).ToList());
            var own = NumberMap(block, sheet.Name, year).Keys.ToList();
            if (numbers is not null && !own.SequenceEqual(numbers))
            {
                throw new InvalidDataException($"Local budgets {year} sheet '{sheet.Name}': {county} numbers its columns {string.Join(",", own)}, the first county {string.Join(",", numbers)}.");
            }

            numbers ??= own;
            blocks.Add(block);
        }

        return new Part(sheet.Name, titleText.Contains("DETALIERE", StringComparison.Ordinal), title, blocks, numbers!);
    }

    /// <summary>The parts of one kind ordered by their column numbers (revenue 1…, titles 22, 23…, chapters 22, 38…), each county in each.</summary>
    private static List<Part> Order(List<Part> parts, string kind, string year)
    {
        if (parts.Count == 0)
        {
            if (kind == "UAT")
            {
                throw new InvalidDataException($"Local budgets {year}: the stacked workbook has no sheet of UAT rows (\"Detaliere …\").");
            }

            return parts;
        }

        var ordered = parts.OrderBy(p => p.Numbers[0]).ThenBy(p => p.Numbers.Count > 1 ? p.Numbers[1] : 0).ToList();
        var counties = ordered[0].Blocks.Select(b => NameNormalizer.Key(b.County)).ToList();
        foreach (var part in ordered.Skip(1))
        {
            if (!part.Blocks.Select(b => NameNormalizer.Key(b.County)).SequenceEqual(counties))
            {
                throw new InvalidDataException($"Local budgets {year}: the {kind} sheets '{ordered[0].SheetName}' and '{part.SheetName}' do not list the same counties in the same order.");
            }
        }

        return ordered;
    }

    /// <summary>
    /// One county's parts side by side: the first part's title rows and the rows above its headings, the headings aligned on
    /// the number row, then each row: fiscal code, name, the amounts of columns 1 to <paramref name="columns"/>.
    /// </summary>
    private static Worksheet SideBySide(IReadOnlyList<Part> parts, string county, string name, int columns, string year,
        SortedDictionary<int, int> xCells, StrongBox<int> dataRows, SortedDictionary<int, int> loose, List<string> problems)
    {
        var blocks = parts.Select(p => p.Blocks.FirstOrDefault(b => NameNormalizer.Key(b.County) == NameNormalizer.Key(county))
            ?? throw new InvalidDataException($"Local budgets {year}: sheet '{p.SheetName}' has no table for {county}.")).ToList();
        var maps = blocks.Select((b, i) => NumberMap(b, parts[i].SheetName, year)).ToList();
        var anchors = blocks.Select(b => NumberRow(b.Rows)).ToList();
        var headings = blocks.Select(b => HeadingRow(b.Rows)).ToList();
        var data = blocks.Select((b, i) => DataRows(b.Rows, anchors[i], maps[i], loose)).ToList();

        // Column number → (part, column); a number in two parts (22, total expenditure) is read from the first and compared.
        var source = new SortedDictionary<int, (int Part, int Column)>();
        var twice = new List<(int Number, int Part, int Column)>();
        for (var p = 0; p < parts.Count; p++)
        {
            foreach (var (number, column) in maps[p])
            {
                if (!source.TryAdd(number, (p, column)))
                {
                    twice.Add((number, p, column));
                }
            }
        }

        if (!source.Keys.SequenceEqual(Enumerable.Range(1, columns)))
        {
            throw new InvalidDataException($"Local budgets {year}: the parts of {county} number their columns {string.Join(",", source.Keys)}, not 1–{columns}.");
        }

        for (var p = 1; p < parts.Count; p++)
        {
            var labels = data[0].Select(r => NameNormalizer.Key(Cell(r, 0))).ToList();
            var other = data[p].Select(r => NameNormalizer.Key(Cell(r, 0))).ToList();
            if (!labels.SequenceEqual(other))
            {
                var at = Enumerable.Range(0, Math.Min(labels.Count, other.Count)).FirstOrDefault(i => labels[i] != other[i], Math.Min(labels.Count, other.Count));
                throw new InvalidDataException(
                    $"Local budgets {year}: {county} lists other rows in sheet '{parts[p].SheetName}' than in '{parts[0].SheetName}' ({labels.Count} and {other.Count} rows; first difference at row {at + 1}: '{(at < labels.Count ? labels[at] : "none")}' and '{(at < other.Count ? other[at] : "none")}').");
            }
        }

        var height = Enumerable.Range(0, parts.Count).Max(p => anchors[p] - headings[p]);
        var rows = new List<string[]>();
        rows.AddRange(parts[0].TitleRows);
        rows.AddRange(blocks[0].Rows.Take(headings[0]));
        for (var h = height; h >= 0; h--)
        {
            // h rows above the number row (0 = the number row itself).
            var row = new string[columns + 2];
            row[0] = h == 0 ? "A" : "";
            row[1] = anchors[0] - h >= headings[0] ? Cell(blocks[0].Rows[anchors[0] - h], 0) : "";
            foreach (var (number, (p, column)) in source)
            {
                row[number + 1] = anchors[p] - h >= headings[p] ? Cell(blocks[p].Rows[anchors[p] - h], column) : "";
            }

            rows.Add(row);
        }

        for (var i = 0; i < data[0].Count; i++)
        {
            dataRows.Value++;
            var label = Cell(data[0][i], 0);
            var coded = FiscalCode().Match(label);
            var row = new string[columns + 2];
            row[0] = coded.Success ? coded.Groups[1].Value : "";
            row[1] = coded.Success ? coded.Groups[2].Value.Trim() : label;
            foreach (var (number, (p, column)) in source)
            {
                var text = Cell(data[p][i], column);
                if (text is "X" or "x")
                {
                    xCells[number] = xCells.GetValueOrDefault(number) + 1;
                    text = "";
                }

                row[number + 1] = text;
            }

            foreach (var (number, p, column) in twice)
            {
                var first = Amount(row[number + 1]);
                var again = Amount(Cell(data[p][i], column));
                if (Math.Abs(first - again) > 0.005)
                {
                    problems.Add($"'{label}' gives column {number} as {first.ToString(CultureInfo.InvariantCulture)} in sheet '{parts[source[number].Part].SheetName}' and {again.ToString(CultureInfo.InvariantCulture)} in sheet '{parts[p].SheetName}'; the first is read");
                }
            }

            rows.Add(row);
        }

        return new Worksheet(name, rows);
    }

    /// <summary>The rows below the number row that hold a label or an amount; a lone page number in the first column is not a row.</summary>
    private static List<string[]> DataRows(IReadOnlyList<string[]> rows, int anchor, IReadOnlyDictionary<int, int> map, SortedDictionary<int, int> loose)
    {
        var data = new List<string[]>();
        var numbered = map.Values.ToHashSet();
        for (var i = anchor + 1; i < rows.Count; i++)
        {
            var row = rows[i];
            if (!row.Any(c => c.Trim().Length > 0))
            {
                continue;
            }

            var label = Cell(row, 0);
            if (label.All(char.IsAsciiDigit) && row.Skip(1).All(c => c.Trim().Length == 0))
            {
                continue; // the page number printed below the last county
            }

            for (var c = 1; c < row.Length; c++)
            {
                if (!numbered.Contains(c) && Numbers.TryParseFinite(row[c].Trim(), out var v) && v != 0)
                {
                    var after = map.Where(m => m.Value < c).Select(m => m.Key).DefaultIfEmpty(0).Max();
                    loose[after] = loose.GetValueOrDefault(after) + 1;
                }
            }

            data.Add(row);
        }

        return data;
    }

    /// <summary>The block's column numbers (number → column), from its number row ("A | 1 | 2 …").</summary>
    private static SortedDictionary<int, int> NumberMap(Block block, string sheet, string year)
    {
        var anchor = NumberRow(block.Rows);
        if (anchor < 0)
        {
            throw new InvalidDataException($"Local budgets {year} sheet '{sheet}': {block.County} has no row numbering the columns (\"A | 1 | 2 …\").");
        }

        var map = new SortedDictionary<int, int>();
        var row = block.Rows[anchor];
        for (var c = 1; c < row.Length; c++)
        {
            if (int.TryParse(row[c].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out var number) && !map.TryAdd(number, c))
            {
                throw new InvalidDataException($"Local budgets {year} sheet '{sheet}': {block.County} numbers two columns {number}.");
            }
        }

        var heading = HeadingRow(block.Rows);
        if (heading < 0 || heading >= anchor)
        {
            throw new InvalidDataException($"Local budgets {year} sheet '{sheet}': {block.County} has no \"DENUMIREA …\" heading above its column numbers.");
        }

        return map;
    }

    private static int NumberRow(IReadOnlyList<string[]> rows)
    {
        for (var i = 0; i < rows.Count; i++)
        {
            if (Cell(rows[i], 0) == "A" && int.TryParse(Cell(rows[i], 1), NumberStyles.None, CultureInfo.InvariantCulture, out _))
            {
                return i;
            }
        }

        return -1;
    }

    private static int HeadingRow(IReadOnlyList<string[]> rows)
    {
        for (var i = 0; i < rows.Count; i++)
        {
            if (NameNormalizer.Key(Cell(rows[i], 0)).StartsWith("DENUMIREA", StringComparison.Ordinal))
            {
                return i;
            }
        }

        return -1;
    }

    private static double Amount(string text) => text.Length == 0 ? 0 : Numbers.TryParseFinite(text, out var v) ? v : double.NaN;

    private static bool IsCountyRow(string[] row) => CountyRow().IsMatch(Cell(row, 0));

    private static string Cell(string[] row, int index) => index >= 0 && index < row.Length ? row[index].Trim() : "";

    [GeneratedRegex(@"^Jude[tţț]ul\s*:\s*(\S.*)$", RegexOptions.IgnoreCase)]
    private static partial Regex CountyRow();

    /// <summary>"4562923 - MUNICIPIUL ALBA IULIA": the town hall's fiscal code (CIF), then the UAT's name.</summary>
    [GeneratedRegex(@"^(\d{2,10})\s*-\s*(\S.*)$")]
    private static partial Regex FiscalCode();
}
