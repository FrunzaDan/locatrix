using System.Globalization;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// Which period stands for a modelled indicator (ADR-0041): the period that contains the build year, else the nearest
/// later one; only when every period lies before the build year, the last one. Never "the latest period" (2100) as for
/// an observed series. The web app's <c>core/data/indicator-kind.ts</c> <c>defaultPeriodIndex</c> follows the same rule.
/// </summary>
public static class ModelledPeriods
{
    /// <summary>True when the indicator is a projection (<see cref="IndicatorKind.Modelled"/>).</summary>
    public static bool IsModelled(IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return indicator.Kind == IndicatorKind.Modelled;
    }

    /// <summary>
    /// The first and last year of a period: "2030" → 2030–2030, "2021-2050" → 2021–2050, "2026-Q2" or "2026-03" →
    /// 2026–2026; null when the period does not start with a year.
    /// </summary>
    public static (int From, int To)? YearsOf(string period)
    {
        ArgumentNullException.ThrowIfNull(period);
        if (period.Length < 4 || !int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var from))
        {
            return null;
        }

        return period.Length == 9 && period[4] == '-' && int.TryParse(period.AsSpan(5, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var to) && to >= from
            ? (from, to)
            : (from, from);
    }

    /// <summary>
    /// The index of the default period among <paramref name="periods"/> (ascending): one containing
    /// <paramref name="year"/>, else the nearest later one, else the last; −1 when the list is empty.
    /// </summary>
    public static int DefaultIndex(IReadOnlyList<string> periods, int year)
    {
        ArgumentNullException.ThrowIfNull(periods);
        var later = -1;
        for (var i = 0; i < periods.Count; i++)
        {
            if (YearsOf(periods[i]) is not { } years)
            {
                continue;
            }

            if (years.From <= year && year <= years.To)
            {
                return i;
            }

            if (years.From > year && (later < 0 || years.From < YearsOf(periods[later])!.Value.From))
            {
                later = i;
            }
        }

        return later >= 0 ? later : periods.Count - 1;
    }
}
