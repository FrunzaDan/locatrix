using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>The arithmetic checks of a year's table: row identities, section subtotals and the national summary sheets.</summary>
public sealed class LocalBudgetChecks(BudgetLayout layout, double tolerance, double rounding)
{
    private readonly int n = layout.Columns.Count;

    /// <summary>Each section subtotal against its rows, the county total against A+B+C+D, and every row's identities.</summary>
    public void CheckSheet(LocalBudgetSheet sheet, string where, LocalBudgetIssues issues)
    {
        foreach (var section in "ABCD")
        {
            var rows = sheet.Rows.Concat(sheet.EmptyRows).Where(r => r.Section == section).ToList();
            if (rows.Count == 0)
            {
                continue; // a subtotal row with no rows under it: the county council, or Bucharest's one row in 1999
            }

            var log = section == 'A' ? issues.Council : issues.Uat;
            ReportDifferences(LocalBudgetSource.Section(sheet, section, n), LocalBudgetSource.Sum(n, [.. rows.Select(r => r.Values)]),
                $"{where}: section {section} subtotal", "the sum of its rows", log);
        }

        var abcd = LocalBudgetSource.Sum(n, [.. "ABCD".Select(s => LocalBudgetSource.Section(sheet, s, n))]);
        ReportDifferences(sheet.Subtotals['T'], abcd, $"{where}: county total (A+B+C+D)", "the sum of A, B, C and D", issues.Common);
        foreach (var (section, values) in sheet.Subtotals)
        {
            CheckIdentities(values, $"{where} section {section}", section == 'A' ? issues.Council : issues.Uat);
        }

        foreach (var row in sheet.Rows)
        {
            CheckIdentities(row.Values, $"{where} row {row.Line} ('{row.Name.Trim()}')", row.Section == 'A' ? issues.Council : issues.Uat);
        }
    }

    /// <summary>
    /// The arithmetic of a budget row: total revenue = the revenue lines that are not "of which" parts of own revenue;
    /// total expenditure = the sum of the economic titles = the sum of the functional chapters (where the table has them).
    /// </summary>
    public void CheckIdentities(IReadOnlyList<double> v, string what, IssueLog issues)
    {
        var columns = layout.Columns;
        double Sum(Func<BudgetLine, bool> which) => Enumerable.Range(0, n).Where(c => which(columns[c])).Sum(c => v[c]);
        var revenueAt = layout.IndexOf(LocalBudgetLayouts.Revenue.Id);
        var expenditureAt = layout.IndexOf(LocalBudgetLayouts.Expenditure.Id);
        var revenue = Sum(l => l.Group == BudgetGroup.Revenue && !l.Within && l.Id != LocalBudgetLayouts.Revenue.Id);
        if (Math.Abs(revenue - v[revenueAt]) > tolerance)
        {
            Report(Math.Abs(revenue - v[revenueAt]), $"{what}: total revenue {Format(v[revenueAt])} ≠ the sum of its lines {Format(revenue)}.", issues);
        }

        var titles = Sum(l => l.Group == BudgetGroup.Title && l.Id != LocalBudgetLayouts.Expenditure.Id);
        var hasChapters = columns.Any(l => l.Group == BudgetGroup.Chapter);
        var chapters = Sum(l => l.Group == BudgetGroup.Chapter);
        var gap = Math.Max(Math.Abs(titles - v[expenditureAt]), hasChapters ? Math.Abs(chapters - v[expenditureAt]) : 0);
        if (gap > tolerance)
        {
            Report(gap, $"{what}: total expenditure {Format(v[expenditureAt])}, sum of titles {Format(titles)}{(hasChapters ? $", sum of chapters {Format(chapters)}" : "")} differ.", issues);
        }
    }

    private void Report(double gap, string message, IssueLog issues)
    {
        if (gap <= rounding)
        {
            issues.Info("value.rounding", message + " (a rounding difference)");
        }
        else
        {
            issues.Warning(IssueCodes.ValueInvalid, message);
        }
    }

    /// <summary>Each national summary row must equal the matching section of its county sheet, and its TOTAL the sum of its rows.</summary>
    public void CheckSummaries(LocalBudgetWorkbook workbook, IReadOnlyDictionary<string, (LocalBudgetSheet Sheet, GeoEntity County)> bySheet, GeographyReference geography, LocalBudgetIssues issues)
    {
        var year = workbook.Year;
        var missing = "TABCD".Where(s => workbook.Summaries.All(x => x.Section != s)).ToList();
        if (missing.Count > 0)
        {
            issues.Common.Warning(IssueCodes.SourceSchemaChanged, $"{year}: the workbook has no national summary sheet for section(s) {string.Join(", ", missing)}; those totals are not checked.");
        }

        foreach (var summary in workbook.Summaries)
        {
            var log = summary.Section == 'A' ? issues.Council : summary.Section == 'T' ? issues.Common : issues.Uat;
            foreach (var row in summary.Rows)
            {
                if (!bySheet.TryGetValue(row.Number, out var entry))
                {
                    log.Warning(IssueCodes.SourceSchemaChanged, $"{year}: summary '{summary.SheetName}' row {row.Number} ('{row.Name}') has no county sheet.");
                    continue;
                }

                ReportDifferences(row.Values, LocalBudgetSource.Section(entry.Sheet, summary.Section, n),
                    $"{year}: summary '{summary.SheetName}' row {row.Number} ('{row.Name}')", $"section {summary.Section} of sheet {entry.Sheet.SheetName}", log);
            }

            if (summary.Total is null)
            {
                log.Warning(IssueCodes.SourceSchemaChanged, $"{year}: summary '{summary.SheetName}' has no TOTAL row.");
                continue;
            }

            ReportDifferences(summary.Total, LocalBudgetSource.Sum(n, [.. summary.Rows.Select(r => r.Values)]), $"{year}: summary '{summary.SheetName}' TOTAL", "the sum of its county rows", log);
            if (summary.Rows.Count < geography.AtLevel(GeoLevels.Nuts3).Count() - 1 || summary.Rows.Count > geography.AtLevel(GeoLevels.Nuts3).Count())
            {
                log.Warning(IssueCodes.SourceSchemaChanged, $"{year}: summary '{summary.SheetName}' has {summary.Rows.Count} county rows.");
            }
        }
    }

    /// <summary>
    /// Reports where a stated total and a computed one differ, budget columns only. Differences up to <see cref="rounding"/>
    /// (a few units of the sheet's last digit, from rounding the parts) are information; larger ones are warnings.
    /// </summary>
    private void ReportDifferences(IReadOnlyList<double> stated, IReadOnlyList<double> computed, string what, string against, IssueLog issues)
    {
        var columns = Enumerable.Range(0, n)
            .Where(c => layout.Columns[c].Group != BudgetGroup.NotBudget && Math.Abs(stated[c] - computed[c]) > tolerance)
            .ToList();
        if (columns.Count == 0)
        {
            return;
        }

        var message = $"{what} differs from {against}: {string.Join("; ", columns.Take(5).Select(c => $"{layout.Columns[c].Id}: {Format(stated[c])} vs {Format(computed[c])}"))}{(columns.Count > 5 ? "; …" : "")}.";
        if (columns.All(c => Math.Abs(stated[c] - computed[c]) <= rounding))
        {
            issues.Info("value.rounding", message + " (a rounding difference)");
        }
        else
        {
            issues.Warning(IssueCodes.ValueInvalid, message);
        }
    }

    private static string Format(double value) => LocalBudgetSource.Format(value);
}
