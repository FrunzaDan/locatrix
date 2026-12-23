namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
/// <summary>
/// The yearly summary of one measurement series (one sampling point, one pollutant) of EU dataflow E1a.
/// <paramref name="Expected"/> is the number of hours or days in the reporting period; <paramref name="Valid"/> the
/// number with a valid value. <paramref name="DaysAbovePm10Limit"/> is only set for PM10.
/// </summary>
public sealed record SeriesSummary(
    string SamplingPoint,
    string Pollutant,
    string Aggregation,
    string? Unit,
    int Expected,
    int Valid,
    double? Mean,
    int ValidDays,
    int? DaysAbovePm10Limit,
    OzoneSummary? Ozone = null,
    So2Summary? So2 = null,
    CoSummary? Co = null,
    SampledSummary? Sampled = null)
{
    /// <summary>The share of the reporting period with a valid value. A period can be a part of the year only.</summary>
    public double Capture => Expected == 0 ? 0 : (double)Valid / Expected;

    /// <summary>
    /// The share of the calendar year's hours (or days) with a valid value: a station that starts in May has a full
    /// reporting period, but no year.
    /// </summary>
    public double YearCapture(int year) => (double)Valid / ((DateTime.IsLeapYear(year) ? 366 : 365) * (Aggregation == "hour" ? 24 : 1));

    /// <summary>Directive 2008/50/EC Annex XI A: an annual mean needs 90 % of the year's hourly (or daily) values.</summary>
    public bool MeetsAnnualCapture(int year) => YearCapture(year) >= AirQualityMeasurements.MinCapture;
}

/// <summary>
/// Ozone in one year, by Directive 2008/50/EC Annex VII: the days whose maximum daily 8-hour mean is above the 120 µg/m³
/// target-value threshold. <paramref name="DaysAbove120"/> is null unless at least 5 of the 6 summer months (April to
/// September) have a valid maximum daily 8-hour mean on 90 % of their days (27).
/// </summary>
public sealed record OzoneSummary(int ValidDays, int ValidSummerMonths, int? DaysAbove120, double? HighestDaily8HourMean);

/// <summary>
/// Sulphur dioxide counts (2008/50/EC Annex XI B; 2030 rule from Directive (EU) 2024/2881): hours above 350 µg/m³ (null
/// for a series that does not report hourly), days whose mean (18 valid hours) is above 125 µg/m³ and above 50 µg/m³.
/// </summary>
public sealed record So2Summary(int? HoursAbove350, int DaysAbove125, int DaysAbove50);

/// <summary>
/// Carbon monoxide (mg/m³): the year's highest maximum daily 8-hour mean (Annex XI A and B: 6 hours per 8-hour mean, 18
/// means per day, each counted on the day it ends; null without hourly values) and the days whose mean is above 4 mg/m³.
/// </summary>
public sealed record CoSummary(double? HighestDaily8HourMean, int DaysAbove4);

/// <summary>
/// A pollutant sampled on some days of the year (benzo(a)pyrene and metals in PM10). <paramref name="Coverage"/> is the
/// share of the calendar year's <paramref name="StepsInYear"/> days (or hours) with a valid value; <paramref name="MinCoverage"/>
/// the minimum time coverage for the series' <paramref name="AssessmentType"/> (null when the type is not known).
/// <paramref name="ZeroValues"/> counts valid values of exactly 0; <paramref name="MonthsWithoutValues"/> lists the months
/// (1–12) with no valid value.
/// </summary>
public sealed record SampledSummary(
    string? AssessmentType, int StepsInYear, double Coverage, double? MinCoverage, int ZeroValues, IReadOnlyList<int> MonthsWithoutValues)
{
    public bool MeetsTimeCoverage => MinCoverage is { } min && Coverage >= min - 1e-12;
}
