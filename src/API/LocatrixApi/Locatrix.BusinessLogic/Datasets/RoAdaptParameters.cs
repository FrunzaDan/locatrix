namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// The six RO-ADAPT parameters Locatrix publishes (owner, wave 15 Q16), with RO-ADAPT's codes, definitions and units from
/// its documentation (https://www.roadapt.ro/docs/docs/date/date-structura and each parameter's page, read 2026-12-04).
/// <para>
/// "Tropical days" (<c>tr</c>, defined by RO-ADAPT as days with a maximum of 30 °C or more) is not published: its values
/// are below those of <c>txge35</c> (days of 35 °C or more) in the reference period, e.g. Bucharest-Ilfov 1971–2000
/// 1.0 against 2.1 days a year, which a count of days of 30 °C or more cannot be; they look like tropical nights (minimum
/// of 20 °C or more). The hot days of <c>txge35</c> stand in for it until RO-ADAPT clarifies (owner decision).
/// </para>
/// </summary>
public static class RoAdaptParameters
{
    private const string Models2575 = "25th–75th percentile of the models";
    private const string Models1090 = "10th–90th percentile of the models";
    private const string P25 = "25th percentile of the models";
    private const string P75 = "75th percentile of the models";
    private const string P10 = "10th percentile of the models";
    private const string P90 = "90th percentile of the models";

    public static RoAdaptParameter Temperature { get; } = new(
        "tasAdjust", "temperature",
        "Mean annual air temperature, projected (RO-ADAPT)",
        "Mean annual air temperature projected by RO-ADAPT's regional climate models under the scenarios RCP4.5 and RCP8.5: 30-year averages per municipality, county and development region, with the spread of the models.",
        "Mean annual temperature",
        "The arithmetic mean of the year's daily mean air temperatures, in °C (RO-ADAPT code tasAdjust).",
        "°C", 1, "p25", "p75", Models2575, P25, P75);

    public static RoAdaptParameter Precipitation { get; } = new(
        "prAdjust", "precipitation",
        "Annual precipitation, projected (RO-ADAPT)",
        "Annual precipitation projected by RO-ADAPT's regional climate models under the scenarios RCP4.5 and RCP8.5: 30-year averages per municipality, county and development region, with the spread of the models.",
        "Annual precipitation",
        "The sum of the precipitation fallen in the year's days, in mm (1 mm = 1 l/m²; RO-ADAPT code prAdjust).",
        "mm", 0, "p25", "p75", Models2575, P25, P75);

    public static RoAdaptParameter HotDays { get; } = new(
        "txge35", "hot-days",
        "Days of 35 °C or more, projected (RO-ADAPT)",
        "Days a year with a maximum air temperature of 35 °C or more (\"zile caniculare\") projected by RO-ADAPT's regional climate models under the scenarios RCP4.5 and RCP8.5: 30-year averages per municipality, county and development region, with the spread of the models.",
        "Days of 35 °C or more",
        "The number of days in the year whose maximum air temperature is 35 °C or more (RO-ADAPT code txge35).",
        "days", 1, "p10", "p90", Models1090, P10, P90);

    public static RoAdaptParameter HeatWaves { get; } = new(
        "hwd", "heat-waves",
        "Longest heat wave, projected (RO-ADAPT)",
        "The length of the year's longest heat wave projected by RO-ADAPT's regional climate models under the scenarios RCP4.5 and RCP8.5: 30-year averages per municipality, county and development region, with the spread of the models.",
        "Longest heat wave",
        "The number of days of the year's longest heat wave, heat waves defined by the excess heat factor or the 90th percentile of the daily maximum or minimum temperature (RO-ADAPT code hwd).",
        "days", 1, "p10", "p90", Models1090, P10, P90);

    public static RoAdaptParameter DrySpells { get; } = new(
        "cdd", "dry-spells",
        "Longest dry spell, projected (RO-ADAPT)",
        "The year's longest run of consecutive days without precipitation projected by RO-ADAPT's regional climate models under the scenarios RCP4.5 and RCP8.5: 30-year averages per municipality, county and development region, with the spread of the models.",
        "Longest dry spell",
        "The number of consecutive days with less than 1 mm of precipitation in the year's longest such run (RO-ADAPT code cdd).",
        "days", 1, "p10", "p90", Models1090, P10, P90);

    public static RoAdaptParameter HeatingDegreeDays { get; } = new(
        "hddheat15_5", "heating-degree-days",
        "Heating degree days, projected (RO-ADAPT)",
        "Heating degree days (base 15.5 °C), a measure of the energy needed to heat buildings, projected by RO-ADAPT's regional climate models under the scenarios RCP4.5 and RCP8.5: 30-year averages per municipality, county and development region, with the spread of the models.",
        "Heating degree days",
        "The year's sum of the daily differences between 15.5 °C and the daily mean temperature, over the days colder than 15.5 °C (RO-ADAPT code hddheat15_5; the unit is not stated by RO-ADAPT: degree days, °C).",
        "degree days", 0, "p10", "p90", Models1090, P10, P90);

    public static IReadOnlyList<RoAdaptParameter> All { get; } =
        [Temperature, Precipitation, HotDays, HeatWaves, DrySpells, HeatingDegreeDays];
}
