using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// What a <c>table</c> file's rows left out, gathered while reading and reported once per kind of problem (with the first
/// cases), so that nothing is dropped silently and the build report stays readable.
/// </summary>
public sealed class TableRowLog(string datasetId, string context)
{
    public List<string> BadPeriods { get; } = [];

    public List<int> WithoutPlace { get; } = [];

    public List<string> Unreadable { get; } = [];

    public List<string> Negative { get; } = [];

    public List<string> Repeated { get; } = [];

    public List<string> Added { get; } = [];

    public Dictionary<string, int> Empty { get; } = new(StringComparer.Ordinal);

    /// <summary>Writes one issue per non-empty list: warnings for values left out, information for empty cells and added rows.</summary>
    public void Report(IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        Warn(issues, IssueCodes.SourceMissingPeriod, BadPeriods, "rows have no period the table kind reads (year, 2024-Q2, 2024-06, 2024-2025); left out");
        Warn(issues, IssueCodes.ValueInvalid, Unreadable, "cells are not numbers; left out");
        Warn(issues, IssueCodes.ValueOutOfRange, Negative, "values are negative; left out");
        Warn(issues, IssueCodes.DuplicateObservation, Repeated, "rows repeat a place and period of a non-additive indicator; the first is kept");
        if (WithoutPlace.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"{datasetId}: {WithoutPlace.Count} rows have an empty place cell; left out (rows {First(WithoutPlace.Select(r => r.ToString(System.Globalization.CultureInfo.InvariantCulture)))}).", context);
        }

        if (Added.Count > 0)
        {
            issues.Info("value.rows_added", $"{datasetId}: {Added.Count} rows add to a place and period another row has (sum indicators): {First(Added)}.", context);
        }

        foreach (var (indicator, count) in Empty)
        {
            issues.Info("value.empty", $"{datasetId}: {count} empty cells of {indicator}; no value there (never 0).", context);
        }
    }

    private void Warn(IssueLog issues, string code, List<string> cases, string what)
    {
        if (cases.Count > 0)
        {
            issues.Warning(code, $"{datasetId}: {cases.Count} {what}: {First(cases)}.", context);
        }
    }

    private static string First(IEnumerable<string> cases)
    {
        var list = cases.ToList();
        return string.Join(", ", list.Take(12)) + (list.Count > 12 ? ", …" : "");
    }
}
