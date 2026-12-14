namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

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
/// <param name="CountiesOnly">The county subtotals of a stacked workbook (2025): one row per county and, by design, no national TOTAL row.</param>
public sealed record LocalBudgetSummary(string SheetName, char Section, IReadOnlyList<double>? Total, IReadOnlyList<LocalBudgetSummaryRow> Rows, bool CountiesOnly = false);

/// <summary>One year's workbook, read and converted to lei.</summary>
/// <param name="Scale">Lei per unit of the sheets: 1, or 100 for millions of old lei (1,000,000 ROL ÷ 10,000).</param>
/// <param name="Remarks">Sheets not read and other remarks about the workbook (reported as information).</param>
/// <param name="Stacked">The counties were stacked in a few sheets and read side by side (<see cref="LocalBudgetStacked"/>, 2025).</param>
/// <param name="NotApplicable">Line ids the form marks "X" (not applicable) on every row: no value published that year.</param>
public sealed record LocalBudgetWorkbook(
    string Year,
    BudgetLayout Layout,
    double Scale,
    IReadOnlyList<LocalBudgetSheet> Counties,
    IReadOnlyList<LocalBudgetSummary> Summaries,
    IReadOnlyList<string> Remarks,
    bool Stacked = false,
    IReadOnlySet<string>? NotApplicable = null);
