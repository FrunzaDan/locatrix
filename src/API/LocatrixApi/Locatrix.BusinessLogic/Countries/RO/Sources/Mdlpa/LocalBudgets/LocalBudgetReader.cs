using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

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
        ["TOTALCJ"] = 'A',
        ["CONS JUD"] = 'A',
        ["TOTAL CONS JUD"] = 'A',
        ["TOTAL MUNICIPII"] = 'B',
        ["MUNICIPII"] = 'B',
        ["TOTAL ORASE"] = 'C',
        ["TOTALORASE"] = 'C',
        ["ORASE"] = 'C',
        ["TOTAL COMUNE"] = 'D',
        ["COMUNE"] = 'D',
    };

    /// <summary>Splits a workbook into county sheets ("1", "01_Alba" …) and national summary sheets; other sheets are listed in the remarks.</summary>
    public static LocalBudgetWorkbook ReadWorkbook(IReadOnlyList<Worksheet> sheets, string year)
    {
        var layout = LocalBudgetLayouts.ForYear(year);
        if (LocalBudgetStacked.IsStacked(sheets))
        {
            return ReadStacked(sheets, layout, year);
        }

        var counties = new List<LocalBudgetSheet>();
        var summaries = new List<LocalBudgetSummary>();
        var remarks = new List<string>();
        foreach (var original in sheets)
        {
            var key = NameNormalizer.Key(original.Name);
            var (sheet, dropped) = WithoutWorkingColumns(original);
            if (dropped.Count > 0 && (SummarySections.ContainsKey(key) || SheetNumber().IsMatch(key)))
            {
                remarks.Add($"sheet '{sheet.Name}' has {dropped.Count} unnumbered working columns inside the table ({string.Join("; ", dropped.Select(d => d.Length > 0 ? $"'{d}'" : "no heading"))}); they are not read");
            }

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

        return Finish(year, layout, counties, summaries, remarks);
    }

    /// <summary>
    /// A workbook that stacks the counties in a few sheets (2025, <see cref="LocalBudgetStacked"/>): each county's parts
    /// read side by side as one county sheet, the county subtotal sheets as one summary per section (T, A–D) with no
    /// national TOTAL row. Remarks every county sheet shares (a heading misspelt in the one header all counties repeat)
    /// are given once for the workbook.
    /// </summary>
    public static LocalBudgetWorkbook ReadStacked(IReadOnlyList<Worksheet> sheets, BudgetLayout layout, string year)
    {
        var unstacked = LocalBudgetStacked.Unstack(sheets, layout.Columns.Count, year);
        var counties = unstacked.Counties.Select(s => ReadCountySheet(s, layout, year)).ToList();
        var shared = counties.Skip(1).Aggregate(counties[0].Remarks.AsEnumerable(), (common, c) => common.Intersect(c.Remarks, StringComparer.Ordinal)).ToList();
        counties = counties.Select(c => c with
        {
            Remarks = c.Remarks.Except(shared, StringComparer.Ordinal).ToList(),
            Problems = [.. c.Problems ?? [], .. unstacked.Problems.GetValueOrDefault(c.SheetName) ?? []],
        }).ToList();
        var remarks = unstacked.Remarks.Concat(shared.Select(r => $"every county table: {r}")).ToList();

        var summaries = new List<LocalBudgetSummary>();
        if (unstacked.Totals.Count > 0)
        {
            var totals = unstacked.Totals.Select(s => ReadCountySheet(s, layout, year)).ToList();
            foreach (var section in "TABCD")
            {
                var rows = totals.Where(t => t.Subtotals.ContainsKey(section))
                    .Select(t => new LocalBudgetSummaryRow(t.Number, t.SheetName[(t.Number.Length + 1)..], t.Subtotals[section]))
                    .ToList();
                summaries.Add(new LocalBudgetSummary($"county subtotals, section {section}", section, null, rows, CountiesOnly: true));
            }

            if (totals.Any(t => t.Rows.Count > 0))
            {
                remarks.Add($"the county subtotal sheets list {totals.Sum(t => t.Rows.Count)} rows other than subtotals; they are not read");
            }
        }

        return Finish(year, layout, counties, summaries, remarks) with
        {
            Stacked = true,
            NotApplicable = unstacked.NotApplicable.Select(c => layout.Columns[c - 1].Id).ToHashSet(StringComparer.Ordinal),
        };
    }

    private static LocalBudgetWorkbook Finish(string year, BudgetLayout layout, List<LocalBudgetSheet> counties, List<LocalBudgetSummary> summaries, List<string> remarks)
    {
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
        var table = LocalBudgetTable.Find(rows, layout, sheet.Name);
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

            if (marker is null && hasAmount && Cell(row, table.First - 1).Length == 0 && section is { } open && LocalBudgetChecks.LastSectionLeft(subtotals, open, values) is { } last)
            {
                // Suceava 2017: the communes' subtotal is labelled only "09" (the number of an unused town line above it).
                remarks.Add($"row {i + 1} ('{label}') has no section label but holds the county total minus sections {string.Concat(subtotals.Keys.Where(k => k != 'T').Order())}, line by line; read as section {last}, the subtotal of the rows below it (the check county total = A + B + C + D covers it)");
                marker = last;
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
    /// <summary>
    /// A sheet without the working columns the Ministry inserted inside its table (2023 "total TARA": "verificare" and
    /// "totaluri calculate de mine pe fiecare judet" between columns 1 and 2; 2023 Botoșani: a recomputed total and its
    /// difference, unheaded): columns between the
    /// column numbered "1" and the one numbered "2" whose number and budget-code cells are empty. Returns the sheet and
    /// the dropped columns' headings; a sheet without such columns is returned as it is.
    /// </summary>
    public static (Worksheet Sheet, IReadOnlyList<string> Dropped) WithoutWorkingColumns(Worksheet sheet)
    {
        var rows = sheet.Rows;
        for (var i = 1; i < Math.Min(rows.Count, 40); i++)
        {
            for (var c = 1; c <= 5; c++)
            {
                if (Cell(rows[i], c).TrimEnd('.') != "1" || Cell(rows[i], c + 1).Length > 0)
                {
                    continue;
                }

                var next = Enumerable.Range(c + 2, 3).FirstOrDefault(k => Cell(rows[i], k).TrimEnd('.') == "2");
                if (next == 0 || Enumerable.Range(c + 1, next - c - 1).Any(k => Cell(rows[i - 1], k).Length > 0))
                {
                    return (sheet, []);
                }

                var drop = Enumerable.Range(c + 1, next - c - 1).ToHashSet();
                var headings = drop.Select(k => string.Join(" ", rows.Take(i).Select(r => Cell(r, k)).Where(t => t.Length > 0))).ToList();
                var kept = rows.Select(r => r.Where((_, k) => !drop.Contains(k)).ToArray()).ToList();
                return (sheet with { Rows = kept }, headings);
            }
        }

        return (sheet, []);
    }

    public static LocalBudgetSummary ReadSummarySheet(Worksheet sheet, BudgetLayout layout, char section, string year)
    {
        var rows = sheet.Rows;
        var table = LocalBudgetTable.Find(rows, layout, sheet.Name);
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
    private static (string Title, bool HasPeriod, string? Problem) CheckPeriod(IReadOnlyList<string[]> rows, LocalBudgetTable table, string year)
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
        else if (MonthPattern().Matches(title).Where(m => !IsDecember(m.Groups[1].Value)).Select(m => m.Value).FirstOrDefault() is { } month)
        {
            // 2025: "Perioada: DEC-2025", the execution to the end of December; another month is a part of the year.
            problem = $"the title gives the period {month}, not the full year {year} ('{title}')";
        }

        return (title, years.Count > 0, problem);
    }

    /// <summary>Columns right of the table that hold amounts (notes or check sums of the sheet's author), reported and not read.</summary>
    private static string? TrailingColumns(IReadOnlyList<string[]> rows, LocalBudgetTable table)
    {
        var last = table.First + table.Count;
        var cells = 0;
        for (var i = table.Row + 1; i < rows.Count; i++)
        {
            for (var c = last; c < rows[i].Length; c++)
            {
                if (Numbers.TryParseFinite(rows[i][c].Trim(), out var v) && v != 0)
                {
                    cells++;
                }
            }
        }

        return cells > 0 ? $"{cells} amounts right of the table's last column are not part of the table and are not read" : null;
    }

    private static List<double> Values(string[] row, LocalBudgetTable table, string sheet, int index)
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
    private static List<double> ReadValues(string[] row, LocalBudgetTable table, out List<(int Column, string Text)> texts)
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
            else if (Numbers.TryParseFinite(text, out var v))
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
    private static bool HasNumber(string[] row, LocalBudgetTable table) =>
        Enumerable.Range(table.First, table.Count).Any(c => Numbers.TryParseFinite(Cell(row, c), out var v) && v != 0);

    private static bool StartsWithNumber(string text) => text.Trim().Length > 0 && char.IsAsciiDigit(text.Trim()[0]);

    private static bool HasTable(Worksheet sheet) => sheet.Rows.Take(40).Any(r => r.Any(c => NameNormalizer.Key(c) is "VENITURI" or "VENITURI TOTALE" || NameNormalizer.Key(c).StartsWith("VENITURI ", StringComparison.Ordinal)));

    internal static string Cell(string[] row, int index) => index >= 0 && index < row.Length ? row[index].Trim() : "";

    [GeneratedRegex(@"^0*(\d+)( |$)")]
    private static partial Regex SheetNumber();

    [GeneratedRegex(@"\b(19|20)\d{2}\b")]
    private static partial Regex YearPattern();

    /// <summary>A period given as a month and a year with no day ("PERIOADA DEC 2025").</summary>
    [GeneratedRegex(@"(?<!\d )\b(IAN|FEB|MAR|APR|MAI|IUN|IUL|AUG|SEP|OCT|NOI|DEC)[A-Z]* (?:19|20)\d{2}\b")]
    private static partial Regex MonthPattern();

    [GeneratedRegex(@"\b(\d{1,2}) (\d{1,2}|IANUARIE|FEBRUARIE|MARTIE|APRILIE|MAI|IUNIE|IULIE|AUGUST|SEPTEMBRIE|OCTOMBRIE|NOIEMBRIE|DEC[A-Z]*) (19|20)\d{2}\b")]
    private static partial Regex DatePattern();
}
