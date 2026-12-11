using System.Globalization;
namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// The period rules a ratio spec names (<c>"period": "same-year"</c>, ADR-0031): each maps a numerator period to the
/// denominator period to divide by, or null when there is none. A spec's optional <c>fromYear</c> leaves out numerator
/// periods of earlier years (for example the years before the denominator series starts).
/// </summary>
public static class RatioPeriods
{
    /// <summary>The rule names a spec may use, with the function each stands for.</summary>
    public static IReadOnlyDictionary<string, Func<string, string?>> ByName { get; } = new Dictionary<string, Func<string, string?>>(StringComparer.Ordinal)
    {
        ["same-year"] = SameYear,
        ["next-year"] = NextYear,
        ["previous-year"] = PreviousYear,
        ["year-of-quarter"] = YearOfQuarter,
        ["year-of-month"] = YearOfMonth,
        ["school-year-ending-in"] = SchoolYearEndingIn,
        ["school-year-population"] = SchoolYearPopulationPeriod,
        ["ins-school-year-label"] = InsSchoolYearLabel,
    };

    /// <summary>
    /// The named rule, limited to numerator periods whose year (their first four digits) is <paramref name="fromYear"/>
    /// or later and <paramref name="toYear"/> or earlier, each when given.
    /// </summary>
    public static Func<string, string?> Resolve(string name, int? fromYear, int? toYear = null)
    {
        var rule = ByName.TryGetValue(name, out var found)
            ? found
            : throw new ArgumentException($"Unknown period rule '{name}'; known: {string.Join(", ", ByName.Keys)}.", nameof(name));
        return fromYear is null && toYear is null
            ? rule
            : period => period.Length >= 4 && int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year)
                        && year >= (fromYear ?? int.MinValue) && year <= (toYear ?? int.MaxValue)
                ? rule(period)
                : null;
    }

    /// <summary>"2026-Q2" → "2026": a quarter over the population on 1 January of its year.</summary>
    public static string? YearOfQuarter(string period) =>
        period.Length == 7 && period[4..6] == "-Q" && period[6] is >= '1' and <= '4' ? SameYear(period[..4]) : null;

    /// <summary>"2025-08" → "2025": a dated snapshot (a list cut on a month) over the population on 1 January of its year.</summary>
    public static string? YearOfMonth(string period) =>
        period.Length == 7 && period[4] == '-' && int.TryParse(period.AsSpan(5, 2), NumberStyles.None, CultureInfo.InvariantCulture, out var month) && month is >= 1 and <= 12
            ? SameYear(period[..4])
            : null;

    /// <summary>A flow during year Y over the population on 1 January of Y (both annual periods "YYYY").</summary>
    public static string? SameYear(string period) => period.Length == 4 && int.TryParse(period, CultureInfo.InvariantCulture, out _) ? period : null;

    /// <summary>A stock on 31 December of Y over the population on 1 January of Y+1 ("2024" → "2025").</summary>
    public static string? NextYear(string period) =>
        SameYear(period) is { } year ? (int.Parse(year, CultureInfo.InvariantCulture) + 1).ToString("D4", CultureInfo.InvariantCulture) : null;

    /// <summary>A flow during year Y over a stock at the end of Y−1 ("2024" → "2023"): firms closed in Y per firm in the register on 1 January of Y.</summary>
    public static string? PreviousYear(string period) =>
        SameYear(period) is { } year ? (int.Parse(year, CultureInfo.InvariantCulture) - 1).ToString("D4", CultureInfo.InvariantCulture) : null;

    /// <summary>
    /// Calendar year Y → a school-year label Y−1 ("2024" → "2023"), as Romania's INS writes it: its SCL103D labels school year Y/Y+1 as Y (its notes:
    /// "anul 2019 (anul universitar 2019/2020)"), and school year Y−1/Y runs until August of Y.
    /// </summary>
    public static string? SchoolYearEndingIn(string period) =>
        SameYear(period) is { } year ? (int.Parse(year, CultureInfo.InvariantCulture) - 1).ToString("D4", CultureInfo.InvariantCulture) : null;

    /// <summary>
    /// A school-year label Y as Romania's INS writes it → the school year "Y-(Y+1)" ("2024" → "2024-2025"): SCL103D and SCL104D label school year
    /// Y/Y+1 as "Anul Y" (their notes: "Incepand cu anul 2019 (anul universitar 2019/2020)"), so its pupils of label Y
    /// meet a source that names its school years in full (the Ministry of Education's teachers, "2024-2025").
    /// </summary>
    public static string? InsSchoolYearLabel(string period) =>
        SameYear(period) is { } year
            ? $"{year}-{(int.Parse(year, CultureInfo.InvariantCulture) + 1).ToString("D4", CultureInfo.InvariantCulture)}"
            : null;

    /// <summary>"2025-2026" → "2026": population by domicile is measured on 1 January, inside the school year.</summary>
    public static string? SchoolYearPopulationPeriod(string schoolYear) =>
        SchoolYear.Of(schoolYear) is { } year && year == schoolYear
            ? int.Parse(year[5..], CultureInfo.InvariantCulture).ToString("D4", CultureInfo.InvariantCulture)
            : null;
}
