using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Text;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// One budget row of a county sheet: a municipality, town or commune (or a Bucharest sector), in section B, C or D (or a
/// row listed under the county council, section A), with one value per column of the year's <see cref="BudgetLayout"/>,
/// in lei (amounts of 1999–2004 already converted from millions of old lei).
/// </summary>
public sealed record LocalBudgetRow(int Line, char Section, string Siruta, string Name, IReadOnlyList<double> Values);

/// <summary>
/// A county sheet: its number, the text above the table (title, period), the Ministry's subtotal rows by section
/// (T = county total, A = county council, B = municipalities, C = towns, D = communes; a section the sheet lacks is
/// absent), the named rows, the named rows with no amount, unnamed lines that still hold an amount, the budget-code row,
/// remarks about the sheet's form (reported as information) and problems with its content (reported as warnings).
/// </summary>
public sealed record LocalBudgetSheet(
    string SheetName,
    string Number,
    string Title,
    IReadOnlyDictionary<char, IReadOnlyList<double>> Subtotals,
    IReadOnlyList<LocalBudgetRow> Rows,
    IReadOnlyList<LocalBudgetRow> EmptyRows,
    IReadOnlyList<LocalBudgetRow> UnnamedRows,
    string CodeRow,
    IReadOnlyList<string> Remarks,
    string? Unit = null,
    bool HasPeriod = true,
    IReadOnlyList<string>? Problems = null);

/// <summary>A row of a national summary sheet ("total TARA", "total COMUNE" …): a county by number and name.</summary>
public sealed record LocalBudgetSummaryRow(string Number, string Name, IReadOnlyList<double> Values);

/// <summary>A national summary sheet of one section: one row per county (numbered as the county sheets) and the TOTAL row.</summary>
public sealed record LocalBudgetSummary(string SheetName, char Section, IReadOnlyList<double>? Total, IReadOnlyList<LocalBudgetSummaryRow> Rows);

/// <summary>One year's workbook, read and converted to lei.</summary>
/// <param name="Scale">Lei per unit of the sheets: 1, or 100 for millions of old lei (1,000,000 ROL ÷ 10,000).</param>
/// <param name="Remarks">Sheets not read and other remarks about the workbook (reported as information).</param>
public sealed record LocalBudgetWorkbook(
    string Year,
    BudgetLayout Layout,
    double Scale,
    IReadOnlyList<LocalBudgetSheet> Counties,
    IReadOnlyList<LocalBudgetSummary> Summaries,
    IReadOnlyList<string> Remarks);

/// <summary>
/// Reads the Ministry's yearly workbooks of local budget execution per UAT (1999–2024): national summary sheets and one
/// sheet per county. Every table is found by its column-numbering row ("1", "2", …) or, failing that, its budget-code row
/// ("00.01…"); each column's heading must name the line the year's <see cref="BudgetLayout"/> expects there, so a changed
/// table fails the build instead of publishing a misread column.
/// </summary>
public static partial class LocalBudgetReader
{
    /// <summary>Old lei per new leu: Law 348/2004 on the denomination of the national currency, in force on 1 July 2005.</summary>
    public const double RolPerRon = 10_000;

    /// <summary>National summary sheet (normalised name) → the county-sheet section each of its county rows must equal.</summary>
    public static readonly IReadOnlyDictionary<string, char> SummarySections = new Dictionary<string, char>(StringComparer.Ordinal)
    {
        ["TOTAL TARA"] = 'T',
        ["TARA"] = 'T',
        ["TOTAL JUDETE"] = 'T',
        ["TOTAL TARA PE JUDETE"] = 'T',
        ["TOTAL CJ"] = 'A',
        ["CONS JUD"] = 'A',
        ["TOTAL CONS JUD"] = 'A',
        ["TOTAL MUNICIPII"] = 'B',
        ["MUNICIPII"] = 'B',
        ["TOTAL ORASE"] = 'C',
        ["ORASE"] = 'C',
        ["TOTAL COMUNE"] = 'D',
        ["COMUNE"] = 'D',
    };

    /// <summary>Splits a workbook into county sheets ("1", "01_Alba" …) and national summary sheets; other sheets are listed in the remarks.</summary>
    public static LocalBudgetWorkbook ReadWorkbook(IReadOnlyList<Worksheet> sheets, string year)
    {
        var layout = LocalBudgetLayouts.ForYear(year);
        var counties = new List<LocalBudgetSheet>();
        var summaries = new List<LocalBudgetSummary>();
        var remarks = new List<string>();
        foreach (var sheet in sheets)
        {
            var key = NameNormalizer.Key(sheet.Name);
            if (SheetNumber().Match(key) is { Success: true } number && HasTable(sheet))
            {
                counties.Add(ReadCountySheet(sheet, layout, year));
            }
            else if (SummarySections.TryGetValue(key, out var section))
            {
                summaries.Add(ReadSummarySheet(sheet, layout, section, year));
            }
            else if (sheet.Rows.Any(r => r.Any(c => c.Trim().Length > 0)))
            {
                remarks.Add($"sheet '{sheet.Name}' is not a county or national summary table and is not read ({sheet.Rows.First(r => r.Any(c => c.Trim().Length > 0)).First(c => c.Trim().Length > 0).Trim()}…)");
            }
        }

        if (counties.Count == 0)
        {
            throw new InvalidDataException($"Local budgets {year}: no county sheet.");
        }

        var units = counties.Select(c => c.Unit).Where(u => u is not null).Distinct().ToList();
        if (units.Count != 1)
        {
            throw new InvalidDataException($"Local budgets {year}: the sheets state {(units.Count == 0 ? "no unit" : $"different units ({string.Join(", ", units)})")}.");
        }

        var scale = UnitScale(units[0]!, year);
        var noUnit = counties.Where(c => c.Unit is null).Select(c => c.SheetName).ToList();
        if (noUnit.Count > 0)
        {
            remarks.Add($"county sheets {string.Join(", ", noUnit)} state no unit; the unit the other {counties.Count - noUnit.Count} county sheets state (\"{units[0]}\") is used");
        }

        var noPeriod = counties.Where(c => !c.HasPeriod).Select(c => c.SheetName).ToList();
        if (noPeriod.Count > 0)
        {
            remarks.Add($"{noPeriod.Count} county sheets state no year or date (\"Perioada:\" left blank); the year is the resource's ({year})");
        }

        return new LocalBudgetWorkbook(
            year, layout, scale,
            counties.Select(c => c with { Subtotals = c.Subtotals.ToDictionary(p => p.Key, p => (IReadOnlyList<double>)Scaled(p.Value, scale)), Rows = Scaled(c.Rows, scale), EmptyRows = c.EmptyRows, UnnamedRows = Scaled(c.UnnamedRows, scale) }).ToList(),
            summaries.Select(s => s with { Total = s.Total is null ? null : Scaled(s.Total, scale), Rows = s.Rows.Select(r => r with { Values = Scaled(r.Values, scale) }).ToList() }).ToList(),
            remarks);
    }

    /// <summary>
    /// "- lei -" (2005 on) → 1; "- în milioane lei cu o zecimală -" (1999–2004, old lei) → 100. Any other combination of
    /// year and unit fails: the redenomination took effect on 1 July 2005 and the 2005 accounts are in new lei.
    /// </summary>
    public static double UnitScale(string unit, string year)
    {
        var old = string.CompareOrdinal(year, "2005") < 0;
        return (unit, old) switch
        {
            ("milioane lei", true) => 1_000_000 / RolPerRon,
            ("lei", false) => 1,
            _ => throw new InvalidDataException($"Local budgets {year}: unexpected unit \"{unit}\" for the year."),
        };
    }

    /// <summary>
    /// Reads a county sheet: the table's anchor row, the headings above every column (checked against the layout), the
    /// period and unit, the section rows (TOTAL, A … D) and every named row, with its SIRUTA code where the sheet has a
    /// "Cod SIRUTA" column. Amounts are in the sheet's unit (converted by <see cref="ReadWorkbook"/>).
    /// </summary>
    public static LocalBudgetSheet ReadCountySheet(Worksheet sheet, BudgetLayout layout, string year)
    {
        var rows = sheet.Rows;
        var table = Table.Find(rows, layout, sheet.Name);
        if (table.First < 2)
        {
            throw new InvalidDataException($"Local budgets sheet '{sheet.Name}': no name column before the first amount column.");
        }

        var (title, hasPeriod, periodProblem) = CheckPeriod(rows, table, year);
        var remarks = new List<string>();
        var problems = new List<string>();
        if (periodProblem is not null)
        {
            problems.Add(periodProblem);
        }

        if (TrailingColumns(rows, table) is { } trailing)
        {
            remarks.Add(trailing);
        }

        var sirutaColumn = table.First >= 3 && rows.Any(r => NameNormalizer.Key(Cell(r, table.First - 2)).Contains("SIRUTA", StringComparison.Ordinal))
            ? table.First - 2
            : -1;
        var subtotals = new Dictionary<char, IReadOnlyList<double>>();
        var named = new List<LocalBudgetRow>();
        var empty = new List<LocalBudgetRow>();
        var unnamed = new List<LocalBudgetRow>();
        char? section = null;
        for (var i = table.Row + 1; i < rows.Count; i++)
        {
            var row = rows[i];
            var label = Label(row, table.First);
            if (NameNormalizer.Key(Cell(row, 0)).StartsWith("NR", StringComparison.Ordinal))
            {
                continue; // "Nr. crt. | Cod SIRUTA": a repeated column heading.
            }

            var nameKey = NameNormalizer.Key(Cell(row, table.First - 1));
            var marker = SectionOf(label) ?? ((nameKey.Length > 2 && nameKey[1] == ' ') || nameKey.StartsWith("TOTAL ", StringComparison.Ordinal) ? SectionOf(nameKey) : null); // "1 | 29 | A. Consiliul judeţean", "0 | TOTAL COMUNE"
            var values = ReadValues(row, table, out var texts);
            if (texts.Count > 0)
            {
                if (marker is null && !HasNumber(row, table))
                {
                    continue; // a note or signature line below the table ("DIRECTOR EXECUTIV,"), on a numbered line or not
                }

                problems.Add($"row {i + 1} ('{(label.Length > 0 ? label : "no label")}') holds text instead of an amount in {string.Join(", ", texts.Select(t => $"{layout.Columns[t.Column].Id} ('{t.Text}')"))}; no value is published for {(texts.Count == 1 ? "that line" : "those lines")} of that row");
            }

            var hasAmount = values.Any(v => v != 0);
            if (marker is null && section is null && subtotals.Count == 0 && hasAmount)
            {
                if (label.Length == 0 || StartsWithNumber(label))
                {
                    problems.Add($"row {i + 1}, above the county total, holds amounts ({string.Join(", ", Enumerable.Range(0, values.Count).Where(c => values[c] != 0).Take(3).Select(c => $"{layout.Columns[c].Id} {values[c]}"))}) but no name; not read");
                    continue;
                }

                marker = 'T'; // the county total, labelled with the county's name ("MARAMURES", "MUN. BUCUREŞTI")
            }

            if (marker is null && section == 'T' && hasAmount && label.Length == 0 && Cell(row, table.First - 1).Length == 0 && !subtotals.ContainsKey('A'))
            {
                // Caraș-Severin 2009–2012: the county council's line has lost its label; it stands where section A does.
                remarks.Add($"row {i + 1} has no label but holds amounts between the county total and section B, where section A (the county council) stands; read as section A (the check county total = A + B + C + D covers it)");
                marker = 'A';
            }

            if (marker is { } m)
            {
                if (!subtotals.TryAdd(m, values))
                {
                    throw new InvalidDataException($"Local budgets sheet '{sheet.Name}': section {m} appears twice.");
                }

                section = m;
                continue;
            }

            var name = Cell(row, table.First - 1);
            var siruta = sirutaColumn >= 0 ? Cell(row, sirutaColumn) : "";
            if (name.Length == 0 || NameNormalizer.Key(name).Length == 0)
            {
                if (hasAmount && section is { } current)
                {
                    unnamed.Add(new LocalBudgetRow(i + 1, current, siruta, "", values));
                }

                continue; // an unused numbered line of the form, or a blank line
            }

            if (!hasAmount && !StartsWithNumber(Cell(row, 0)))
            {
                continue; // a note or signature line below the table
            }

            if (section is not ('A' or 'B' or 'C' or 'D'))
            {
                throw new InvalidDataException($"Local budgets sheet '{sheet.Name}' row {i + 1}: '{name}' is outside sections A–D.");
            }

            var parsed = new LocalBudgetRow(i + 1, section.Value, siruta, name, values);
            (hasAmount ? named : empty).Add(parsed);
        }

        if (table.MarkCells > 0)
        {
            remarks.Add($"{table.MarkCells} cells hold only a punctuation mark (\",\") and are read as empty (each row's identities are checked with that reading)");
        }

        foreach (var column in table.CodeOnly)
        {
            remarks.Add(column);
        }

        if (table.DateCells > 0)
        {
            remarks.Add($"{table.DateCells} amounts are formatted as dates in the sheet and were read back as the numbers they hold");
        }

        if (!subtotals.ContainsKey('T'))
        {
            throw new InvalidDataException($"Local budgets sheet '{sheet.Name}': no county total row.");
        }

        var missing = "ABCD".Where(s => !subtotals.ContainsKey(s)).ToList();
        if (missing.Count > 0)
        {
            remarks.Add($"no section row {string.Join(", ", missing)} (read as no budget)");
        }

        var number = SheetNumber().Match(NameNormalizer.Key(sheet.Name)).Groups[1].Value.TrimStart('0');
        return new LocalBudgetSheet(sheet.Name.Trim(), number, title, subtotals, named, empty, unnamed, table.CodeRow, remarks, table.Unit, hasPeriod, problems);
    }

    /// <summary>Reads a national summary sheet: the TOTAL row and one numbered row per county.</summary>
    public static LocalBudgetSummary ReadSummarySheet(Worksheet sheet, BudgetLayout layout, char section, string year)
    {
        var rows = sheet.Rows;
        var table = Table.Find(rows, layout, sheet.Name);
        // The summaries' own titles are not checked: their rows are compared with the county sheets.
        IReadOnlyList<double>? total = null;
        var counties = new List<LocalBudgetSummaryRow>();
        for (var i = table.Row + 1; i < rows.Count; i++)
        {
            var label = Cell(rows[i], 0);
            var name = Enumerable.Range(1, Math.Max(0, table.First - 1)).Select(c => Cell(rows[i], c)).FirstOrDefault(c => c.Length > 0) ?? "";
            if (total is null && NameNormalizer.Key(Label(rows[i], table.First)).StartsWith("TOTAL", StringComparison.Ordinal))
            {
                total = Values(rows[i], table, sheet.Name, i);
            }
            else if (label.Length > 0 && label.All(char.IsAsciiDigit) && name.Length > 0)
            {
                counties.Add(new LocalBudgetSummaryRow(label.TrimStart('0'), name, Values(rows[i], table, sheet.Name, i)));
            }
        }

        return new LocalBudgetSummary(sheet.Name.Trim(), section, total, counties);
    }

    /// <summary>
    /// A row label: the cells left of the first amount column, e.g. "A. | Consiliul judetean" → "A CONSILIUL JUDETEAN",
    /// "1 | 1017 | ALBA IULIA" → "1 1017 ALBA IULIA".
    /// </summary>
    private static string Label(string[] row, int first) =>
        string.Join(" ", Enumerable.Range(0, first).Select(c => NameNormalizer.Key(Cell(row, c))).Where(k => k.Length > 0));

    /// <summary>The section a row label opens, or null: T (county total), A (county council) … D (communes).</summary>
    public static char? SectionOf(string label)
    {
        // Olt 2009–2014 "289, A. Consiliul judeţean", Prahova 2014 "cod siruta 298 Consiliul judeţean": the council's code
        // first. A numbered row of a UAT ("1 | 3627315 | CONSILIUL JUDETEAN MM", the council's own line under section A) is not.
        var key = NameNormalizer.Key(label);
        var stripped = LeadingCode().Replace(key, "");
        if (key.StartsWith("COD SIRUTA ", StringComparison.Ordinal) || (stripped.Length > 2 && stripped[0] is >= 'A' and <= 'D' && stripped[1] == ' ' && stripped != key))
        {
            key = stripped;
        }
        var compact = key.Replace(" ", "", StringComparison.Ordinal);
        if (compact.StartsWith("TOTALJUDET", StringComparison.Ordinal))
        {
            return 'T';
        }

        foreach (var (prefix, section) in NamedSections)
        {
            if (key.StartsWith(prefix, StringComparison.Ordinal))
            {
                return section;
            }
        }

        var tokens = key.Split(' ');
        if (tokens.Length > 1 && tokens[0].Length == 1 && tokens[0][0] is >= 'A' and <= 'D' && SectionWords.Contains(tokens[1]))
        {
            var expected = key[0] switch
            {
                'A' => ["CONS", "PRIMARIA MUN BUCURESTI"],
                'B' => ["MUNICIPI", "SECTOARE"],
                'C' => ["ORASE"],
                _ => new[] { "COMUNE" },
            };
            return expected.Any(e => key.Contains(e, StringComparison.Ordinal))
                ? key[0]
                : throw new InvalidDataException($"Local budgets: section row '{label}' does not name {string.Join(" or ", expected)}.");
        }

        return key.StartsWith("TOTAL", StringComparison.Ordinal) ? 'T' : null;
    }

    [GeneratedRegex(@"^((COD SIRUTA )?\d+ )+")]
    private static partial Regex LeadingCode();

    /// <summary>The word after a section letter ("A. Consiliul judetean", "B. Total municipii"); "C. A. Rosetti" is a commune.</summary>
    private static readonly HashSet<string> SectionWords = new(StringComparer.Ordinal) { "TOTAL", "CONSILIUL", "CONSILIU", "CONS", "PRIMARIA", "MUNICIPIUL", "MUNICIPII", "MUNICIPIU", "ORASE", "COMUNE" };

    /// <summary>Section rows labelled without a letter (Maramureș 2013–2014: "TOTAL BUGET PROPRIU" is the county council's).</summary>
    private static readonly (string Prefix, char Section)[] NamedSections =
    [
        ("TOTAL BUGET PROPRIU", 'A'),
        ("TOTAL CJ", 'A'),
        ("TOTAL PREFECTURA", 'A'), // Timiș 2013–2014: the one row under it is "C.J.T.", the county council
        ("CONSILIUL JUDETEAN", 'A'),
        ("CONS JUDETEAN", 'A'),
        ("TOTAL MUNICIPII", 'B'),
        ("TOTAL ORASE", 'C'),
        ("TOTAL COMUNE", 'D'),
    ];

    /// <summary>
    /// The title text above the headings, whether it states the period, and what is wrong with the period it states (null
    /// if nothing): every year it names must be the edition's, and its dates must be the year's first or last day, ending on
    /// 31 December. A wrong period is reported, not fatal: some sheets keep a date of the form they were copied from, and
    /// the national summary of the year (compared row by row) shows whether the amounts are the year's.
    /// </summary>
    private static (string Title, bool HasPeriod, string? Problem) CheckPeriod(IReadOnlyList<string[]> rows, Table table, string year)
    {
        var title = string.Join(" ", rows.Take(table.HeadingStart).SelectMany(r => r).Select(NameNormalizer.Key).Where(k => k.Length > 0));
        var years = YearPattern().Matches(title).Select(m => m.Value).Distinct().ToList();
        var dates = DatePattern().Matches(title).Select(m => (Day: int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), Month: m.Groups[2].Value, Text: m.Value)).ToList();
        static bool IsDecember(string month) => month == "12" || month.StartsWith("DEC", StringComparison.Ordinal);
        bool IsLast((int Day, string Month, string Text) d) => (d.Day == 31 && IsDecember(d.Month)) || (d.Day == 12 && d.Month == "31");
        bool IsFirst((int Day, string Month, string Text) d) => d.Day == 1 && d.Month is "1" or "01" or "IANUARIE";
        string? problem = null;
        if (years.Any(y => y != year))
        {
            problem = $"the title names {string.Join(", ", years)}, not {year} only ('{title}')";
        }
        else if (dates.Any(d => !IsLast(d) && !IsFirst(d)) || (dates.Count > 0 && !dates.Any(IsLast)))
        {
            problem = $"the title gives the period {string.Join(" - ", dates.Select(d => d.Text))}, not the full year {year} ('{title}')";
        }

        return (title, years.Count > 0, problem);
    }

    /// <summary>Columns right of the table that hold amounts (notes or check sums of the sheet's author), reported and not read.</summary>
    private static string? TrailingColumns(IReadOnlyList<string[]> rows, Table table)
    {
        var last = table.First + table.Count;
        var cells = 0;
        for (var i = table.Row + 1; i < rows.Count; i++)
        {
            for (var c = last; c < rows[i].Length; c++)
            {
                if (double.TryParse(rows[i][c].Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out var v) && v != 0)
                {
                    cells++;
                }
            }
        }

        return cells > 0 ? $"{cells} amounts right of the table's last column are not part of the table and are not read" : null;
    }

    private static List<double> Values(string[] row, Table table, string sheet, int index)
    {
        var values = ReadValues(row, table, out var texts);
        return texts.Count == 0 ? values : throw new InvalidDataException($"Local budgets sheet '{sheet}' row {index + 1}: '{texts[0].Text}' is not an amount.");
    }

    /// <summary>
    /// The amounts of a row; a cell holding text (an error flag such as "EROARE ART/CAP", or a note below the table) is
    /// NaN and listed in <paramref name="texts"/>: it has no amount, and no value is published for it. A few amounts in the
    /// 1999–2005 sheets are formatted as dates ("01/30/1900 19:12:00"); the reader gives such cells as a date, which is
    /// turned back into the number the cell holds: Excel's day count from 1900, which counts a 29 February 1900 that did
    /// not exist, so for days before 1 March 1900 it is one less than .NET's OLE Automation date (30.8 here).
    /// </summary>
    private static List<double> ReadValues(string[] row, Table table, out List<(int Column, string Text)> texts)
    {
        texts = [];
        var values = new List<double>(table.Count);
        for (var c = 0; c < table.Count; c++)
        {
            var text = Cell(row, table.First + c);
            if (table.Blank.Contains(c))
            {
                values.Add(double.NaN);
            }
            else if (text.Length == 0 || text is "-" or "x")
            {
                values.Add(0);
            }
            else if (double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var v))
            {
                values.Add(v);
            }
            else if (text.All(ch => ch is ',' or '.' or '-' or '\'' or '`'))
            {
                values.Add(0); // a stray mark in an empty cell (",")
                table.MarkCells++;
            }
            else if (DateTime.TryParseExact(text, "MM/dd/yyyy HH:mm:ss", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                var serial = date.ToOADate();
                values.Add(Math.Round(serial < 61 ? serial - 1 : serial, 6));
                table.DateCells++;
            }
            else
            {
                values.Add(double.NaN);
                texts.Add((c, text));
            }
        }

        return values;
    }

    private static List<double> Scaled(IReadOnlyList<double> values, double scale) => values.Select(v => Math.Round(v * scale, 2)).ToList();

    private static List<LocalBudgetRow> Scaled(IReadOnlyList<LocalBudgetRow> rows, double scale) =>
        rows.Select(r => r with { Values = Scaled(r.Values, scale) }).ToList();

    /// <summary>Whether any amount cell of a row holds a number other than 0.</summary>
    private static bool HasNumber(string[] row, Table table) =>
        Enumerable.Range(table.First, table.Count).Any(c => double.TryParse(Cell(row, c), NumberStyles.Float, CultureInfo.InvariantCulture, out var v) && v != 0);

    private static bool StartsWithNumber(string text) => text.Trim().Length > 0 && char.IsAsciiDigit(text.Trim()[0]);

    private static bool HasTable(Worksheet sheet) => sheet.Rows.Take(40).Any(r => r.Any(c => NameNormalizer.Key(c) is "VENITURI" or "VENITURI TOTALE" || NameNormalizer.Key(c).StartsWith("VENITURI ", StringComparison.Ordinal)));

    internal static string Cell(string[] row, int index) => index >= 0 && index < row.Length ? row[index].Trim() : "";

    /// <summary>
    /// Where a sheet's table is: the anchor row (column numbers "1", "2" … or, when a sheet has none, the budget-code row
    /// "00.01…"), the first amount column, the first heading row (the one naming "VENITURI"), the unit the sheet states
    /// and its code row. Every heading is checked against the layout.
    /// </summary>
    private sealed record Table(int Row, int First, int Count, int HeadingStart, string? Unit, string CodeRow)
    {
        /// <summary>Amounts read back from date-formatted cells.</summary>
        public int DateCells { get; set; }

        /// <summary>Columns of the layout the sheet leaves blank (no heading, no amount): no value.</summary>
        public HashSet<int> Blank { get; } = [];

        /// <summary>Cells holding only a punctuation mark, read as empty.</summary>
        public int MarkCells { get; set; }

        /// <summary>Columns accepted by their budget code where the heading names another line (a copying slip in the sheet).</summary>
        public List<string> CodeOnly { get; } = [];

        public static Table Find(IReadOnlyList<string[]> rows, BudgetLayout layout, string sheet)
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
                var text = string.Join(" ", headingRows.Select(r => NameNormalizer.Key(Cell(rows[r], first + c))).Where(k => k.Length > 0));
                var line = layout.Columns[c];
                var missing = MissingWords(line, text);
                if (missing.Count == 0)
                {
                    continue;
                }

                if (text.Length == 0 && Cell(rows[codeRow], first + c).Length == 0 && rows.Skip(anchor + 1).All(r => Cell(r, first + c).Length == 0))
                {
                    blank.Add(c);
                    codeOnly.Add($"column {c + 1}, where the table has {line.Id} ({line.Heading}), has no heading and no amounts; no value is published for that line in this county");
                    continue;
                }

                var code = new string(Cell(rows[codeRow], first + c).Where(char.IsAsciiDigit).ToArray());
                var expected = line.Code is null ? "" : new string(line.Code.TakeWhile(ch => ch != '(').Where(char.IsAsciiDigit).ToArray());
                if (code.Length > 0 && code == expected && c > 0 && MissingWords(layout.Columns[c - 1], PreviousText(c)).Count == 0)
                {
                    codeOnly.Add($"column {c + 1} is headed '{text}' but carries code {Cell(rows[codeRow], first + c)} of {line.Id} ({line.Heading}) at that line's place in the table; it is read as {line.Id}");
                    continue;
                }

                failures.Add($"column {c + 1} ('{text}') is not {line.Id} (lacks {string.Join(", ", missing)})");
            }

            string PreviousText(int c) => string.Join(" ", headingRows.Select(r => NameNormalizer.Key(Cell(rows[r], first + c - 1))).Where(k => k.Length > 0));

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

            var codes = string.Join("|", Enumerable.Range(first, layout.Columns.Count).Select(c => Cell(rows[codeRow], c)));
            var table = new Table(anchor, first, layout.Columns.Count, start, unit, codes);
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
                    if (Cell(rows[i], c).TrimEnd('.') == "1" && Cell(rows[i], c + 1).TrimEnd('.') == "2")
                    {
                        return (i, c, true);
                    }
                }
            }

            for (var i = 0; i < Math.Min(rows.Count, 40); i++)
            {
                for (var c = 1; c <= 5; c++)
                {
                    if (Cell(rows[i], c).StartsWith("00.01", StringComparison.Ordinal))
                    {
                        return (i, c, false);
                    }
                }
            }

            throw new InvalidDataException($"Local budgets sheet '{sheet}': no row numbering the columns (1, 2 …) and no budget-code row (00.01 …).");
        }
    }

    [GeneratedRegex(@"^0*(\d+)( |$)")]
    private static partial Regex SheetNumber();

    [GeneratedRegex(@"\b(19|20)\d{2}\b")]
    private static partial Regex YearPattern();

    [GeneratedRegex(@"\b(\d{1,2}) (\d{1,2}|IANUARIE|FEBRUARIE|MARTIE|APRILIE|MAI|IUNIE|IULIE|AUGUST|SEPTEMBRIE|OCTOMBRIE|NOIEMBRIE|DEC[A-Z]*) (19|20)\d{2}\b")]
    private static partial Regex DatePattern();
}
