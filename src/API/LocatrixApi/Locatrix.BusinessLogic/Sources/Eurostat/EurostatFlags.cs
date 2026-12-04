namespace Locatrix.BusinessLogic.Sources.Eurostat;

/// <summary>
/// Eurostat's observation status codes that the pipeline gives a meaning beyond their label (ADR-0009 amendments).
/// Eurostat's code list (Obs_status, https://ec.europa.eu/eurostat/web/main/data/database, checked 2026-12-03):
/// b = "break in time series", d, e, f, i, m, n, p, u.
/// </summary>
public static class EurostatFlags
{
    /// <summary>"b": break in time series. The web app draws the break on trend charts.</summary>
    public const string SeriesBreak = "b";

    /// <summary>
    /// The codes that mark a break: "b" and every combined code that contains it ("be": "break in time series,
    /// estimated", as <c>demo_r_mlifexp</c> labels it; checked 2026-12-04). A combined code is one letter per flag.
    /// </summary>
    public static IReadOnlyList<string> SeriesBreaks(IEnumerable<string> codes)
    {
        ArgumentNullException.ThrowIfNull(codes);
        return [SeriesBreak, .. codes.Where(c => c.Length > 1 && c.Contains(SeriesBreak, StringComparison.Ordinal)).Order(StringComparer.Ordinal)];
    }
}
