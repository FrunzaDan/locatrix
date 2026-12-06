using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Specs;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// The periods a <c>table</c> file may hold, as the contract writes them (<c>Observation.Period</c>): a year "2024", a
/// quarter "2024-Q2", a month "2024-06" or a school year "2024-2025" (consecutive years).
/// </summary>
public static partial class TablePeriods
{
    /// <summary>The period a cell or a spec names, trimmed ("2024.0" from a workbook's number is "2024"); null when it is none of the forms.</summary>
    public static string? Read(string? text)
    {
        var value = (text ?? "").Trim();
        if (value.EndsWith(".0", StringComparison.Ordinal))
        {
            value = value[..^2];
        }

        if (!PeriodRegex().IsMatch(value) || !Plausible(value))
        {
            return null;
        }

        return value.Length == 9 ? SchoolYear.Of(value) : value;
    }

    private static bool Plausible(string period) =>
        int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year) && year is >= 1800 and <= 2100;

    [GeneratedRegex(@"^\d{4}(-Q[1-4]|-(0[1-9]|1[0-2])|-\d{4})?$")]
    private static partial Regex PeriodRegex();
}
