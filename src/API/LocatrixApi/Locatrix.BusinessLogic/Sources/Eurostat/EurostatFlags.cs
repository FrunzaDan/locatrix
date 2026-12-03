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
}
