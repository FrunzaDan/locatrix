using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>A UAT row whose published parts of <paramref name="Total"/> fall short of it by <paramref name="Hidden"/> residents.</summary>
public sealed record CensusGap(string GeoId, string Name, string Total, double Hidden, double RowTotal);

/// <summary>
/// The residents a census table's confidential cells hide (<see cref="CensusTableBuilder.Match"/>): reported per table, never
/// filled (identity tables: research 2026-12-17, identity.md §5).
/// </summary>
public static class CensusConfidentialGaps
{
    /// <summary>
    /// The build-report code of the residents that confidential cells hide (<see cref="Report"/>): a row's
    /// total minus its published parts, per table, with the largest gaps by place.
    /// </summary>
    public const string Code = "census.confidential-gap";

    /// <summary>The largest gaps named in the <see cref="Code"/> issue.</summary>
    public const int GapsNamed = 3;

    /// <summary>
    /// From this many persons hidden in a table's UAT rows the <see cref="Code"/> issue is a warning (the
    /// identity tables: 16,000 to 148,000); below it, a few persons in tiny cells (activity, birthplace), it is info.
    /// </summary>
    public const double MaterialGap = 1000;

    /// <summary>
    /// A confidential cell is not zero (INS hides a small count and, so it cannot be worked out, a second cell, often
    /// "information not available"): one <see cref="Code"/> issue per table (a warning from
    /// <see cref="MaterialGap"/> persons) says, per total, how many persons of the UAT rows are in no published part of it
    /// (the total minus its published parts), in how many UATs, how many above 5 % of the total, the <see cref="GapsNamed"/>
    /// largest by place id, and, per column, the persons INS's county rows hold that their UAT rows hide. Nothing is
    /// filled; the shares of hidden groups have no value.
    /// </summary>
    public static void Report(
        CensusTableSpec spec, IReadOnlyList<CensusGap> gaps, IReadOnlyList<string> hiddenTotals, int uatRows, IReadOnlyList<double> hiddenInCounties, IssueLog issues)
    {
        var real = gaps.Where(g => g.Hidden > 0.5).ToList();
        if (real.Count == 0 && hiddenTotals.Count == 0)
        {
            return;
        }

        static string Count(double value) => value.ToString("#,0", CultureInfo.InvariantCulture);
        var byTotal = real.GroupBy(g => g.Total, StringComparer.Ordinal).Select(g =>
        {
            var largest = g.OrderByDescending(x => x.Hidden).ThenBy(x => x.GeoId, StringComparer.Ordinal).Take(GapsNamed)
                .Select(x => $"{x.Name} {x.GeoId} {Count(x.Hidden)} of {Count(x.RowTotal)} ({(x.Hidden / x.RowTotal * 100).ToString("0.0", CultureInfo.InvariantCulture)} %)");
            return $"{g.Key}: {Count(g.Sum(x => x.Hidden))} persons in {g.Count()} of {uatRows} UATs are in no published part of it "
                   + $"({g.Count(x => x.Hidden > 0.05 * x.RowTotal)} UATs above 5 % of the total); largest: {string.Join("; ", largest)}";
        });
        var columns = hiddenInCounties.Select((h, i) => (Id: spec.Indicators[i].Id, Hidden: h)).Where(c => c.Hidden > 0.5)
            .OrderByDescending(c => c.Hidden).ThenBy(c => c.Id, StringComparer.Ordinal).ToList();
        var counties = columns.Count == 0
            ? ""

            : $" INS's county rows hold persons their UAT rows hide: {string.Join(", ", columns.Take(5).Select(c => $"{c.Id} {Count(c.Hidden)}"))}{(columns.Count > 5 ? $" and {columns.Count - 5} more columns" : "")}.";
        var totals = hiddenTotals.Count == 0 ? "" : $" {hiddenTotals.Count} UAT rows hide their total: {string.Join(", ", hiddenTotals.Take(5))}.";
        var message =
            $"Census table {spec.Table}, confidential cells (\"*\", not zero; left out, never filled): {string.Join(". ", byTotal)}.{counties}{totals}";
        if (real.Sum(g => g.Hidden) >= MaterialGap)
        {
            issues.Warning(Code, message);
        }
        else
        {
            issues.Info(Code, message);
        }
    }
}
