using System.Globalization;
using System.Xml;
using System.Xml.Linq;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Overlays;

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
    public double Capture => Expected == 0 ? 0 : (double)Valid / Expected;

    /// <summary>Directive 2008/50/EC Annex XI A: an annual mean needs 90 % of the hourly (or daily) values.</summary>
    public bool MeetsAnnualCapture => Capture >= AirQualityMeasurements.MinCapture;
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

/// <summary>
/// Reads ANPM's validated primary air-quality data (EU dataflow E1a, AQD/O&amp;M GML; data.gov.ro dataset
/// <see cref="Package"/>, CC BY 4.0) and summarises each series for one year. The file is over 100 MB, so it is
/// streamed one observation at a time.
///
/// Rules (Directive 2008/50/EC, Annex XI A, read 2026-12-02 from the legislation.gov.uk copy of the EU text):
/// a 24-hour value needs 75 % of the hourly values (18 hours); an annual mean needs 90 % of the one-hour values or,
/// if not available, of the 24-hour values. The Directive does not count calibration and maintenance losses against
/// the 90 %, but they can only be told apart when flagged -99, so other gaps count as missing.
///
/// Validity codes (EEA vocabulary aq/observationvalidity, archived copy read 2026-12-02): 1 valid; 2 and 3 valid but
/// below the detection limit (the reported value is the limit or half of it); -1 not valid or missing; -99 not valid
/// because of calibration or maintenance.
/// </summary>
public static class AirQualityMeasurements
{
    public const string Package = "calitate-aer-date-de-evaluare-primare-validate-si-date-de-evaluare-primare-actualizate";

    public const double MinCapture = 0.9;
    public const int MinHoursPerDay = 18;

    /// <summary>PM10 24-hour limit value (Directive 2008/50/EC Annex XI B): 50 µg/m³, at most 35 days a year.</summary>
    public const double Pm10DailyLimit = 50;

    /// <summary>
    /// The PM10 limit of 50 µg/m³ may be exceeded on at most 35 days a year (2008/50/EC Annex XI B). The 2030 rule
    /// (45 µg/m³ on at most 18 days, Directive (EU) 2024/2881) uses another threshold, so it cannot be read from this count.
    /// </summary>
    public const int Pm10AllowedDaysAbove = 35;

    /// <summary>
    /// Annual-mean limit values: in force (2008/50/EC Annex XI B and, for PM2.5, Annex XIV stage 1) and to be attained
    /// by 1 January 2030 (Directive (EU) 2024/2881 Annex I, as tabulated in the EEA's "Air quality status report
    /// 2025", read 2026-12-02; EUR-Lex did not serve the text).
    /// </summary>
    public static readonly IReadOnlyDictionary<string, (double Current, double By2030)> AnnualLimits =
        new Dictionary<string, (double, double)>(StringComparer.Ordinal)
        {
            [Pm10] = (40, 20),
            [Pm25] = (25, 10),
            [No2] = (40, 20),
            [C6H6] = (5, 3.4),
        };

    /// <summary>How an annual mean compares with the 2030 and the current EU limit values.</summary>
    public static IReadOnlyList<ValueBand> AnnualMeanBands(string pollutant)
    {
        var (current, by2030) = AnnualLimits[pollutant];
        return
        [
            new ValueBand(by2030, BandRating.Good, "Meets the 2030 EU limit"),
            new ValueBand(current, BandRating.Fair, "Meets today's EU limit, not the 2030 one"),
            new ValueBand(null, BandRating.Poor, "Above today's EU limit"),
        ];
    }

    public static IReadOnlyList<ValueBand> Pm10DaysAboveBands { get; } =
    [
        new ValueBand(Pm10AllowedDaysAbove, BandRating.Good, "Within the 35 days the EU allows"),
        new ValueBand(null, BandRating.Poor, "More than the 35 days the EU allows"),
    ];

    /// <summary>
    /// Ozone target value for human health (2008/50/EC Annex VII B): a maximum daily 8-hour mean of 120 µg/m³, on at most
    /// 25 days per calendar year averaged over three years; 18 days from 2030 (Directive (EU) 2024/2881, as tabulated on
    /// the European Commission's "EU air quality standards" page, read 2026-12-02).
    /// </summary>
    public const double O3TargetThreshold = 120;

    public const int O3AllowedDays = 25;
    public const int O3AllowedDays2030 = 18;

    /// <summary>Annex VII A: an 8-hour mean needs 6 valid hours; a maximum daily 8-hour mean 18 valid 8-hour means.</summary>
    public const int MinHoursPer8HourMean = 6;
    public const int Min8HourMeansPerDay = 18;

    /// <summary>Annex VII A: a month counts with 90 % of its daily values ("27 available daily values per month").</summary>
    public const int MinDailyValuesPerMonth = 27;

    /// <summary>Annex VII A: exceedances per year need five of the six summer months (April to September).</summary>
    public const int MinSummerMonths = 5;

    public static IReadOnlyList<ValueBand> O3DaysAboveBands { get; } =
    [
        new ValueBand(O3AllowedDays2030, BandRating.Good, "Within the 18 days allowed from 2030"),
        new ValueBand(O3AllowedDays, BandRating.Fair, "Within today's 25 days, not the 2030 limit of 18"),
        new ValueBand(null, BandRating.Poor, "More than the 25 days allowed"),
    ];

    /// <summary>SO2 (Annex XI B): 350 µg/m³ per hour on at most 24 hours and 125 µg/m³ per day on at most 3 days.</summary>
    public const double So2HourlyLimit = 350;
    public const double So2DailyLimit = 125;

    /// <summary>SO2 from 2030 (Directive (EU) 2024/2881): 350 per hour on at most 3 hours, 50 per day on at most 18 days, 20 a year.</summary>
    public const double So2DailyLimit2030 = 50;

    public static IReadOnlyList<ValueBand> So2HoursAboveBands { get; } =
    [
        new ValueBand(3, BandRating.Good, "Within the 3 hours allowed from 2030"),
        new ValueBand(24, BandRating.Fair, "Within today's 24 hours, not the 2030 limit of 3"),
        new ValueBand(null, BandRating.Poor, "More than the 24 hours allowed"),
    ];

    public static IReadOnlyList<ValueBand> So2DaysAbove125Bands { get; } =
    [
        new ValueBand(3, BandRating.Good, "Within the 3 days allowed"),
        new ValueBand(null, BandRating.Poor, "More than the 3 days allowed"),
    ];

    public static IReadOnlyList<ValueBand> So2DaysAbove50Bands { get; } =
    [
        new ValueBand(18, BandRating.Good, "Within the 18 days allowed from 2030"),
        new ValueBand(null, BandRating.Fair, "More than the 18 days allowed from 2030 (no such limit before)"),
    ];

    /// <summary>SO2 has no annual limit for health before 2030 (20 µg/m³ is today a critical level for vegetation only).</summary>
    public static IReadOnlyList<ValueBand> So2MeanBands { get; } =
    [
        new ValueBand(20, BandRating.Good, "Meets the 2030 EU limit"),
        new ValueBand(null, BandRating.Fair, "Above the 2030 EU limit (no annual limit before 2030)"),
    ];

    /// <summary>CO (Annex XI B): a maximum daily 8-hour mean of 10 mg/m³; from 2030 also 4 mg/m³ per day on at most 18 days.</summary>
    public const double CoMax8HourLimit = 10;
    public const double CoDailyLimit2030 = 4;

    public static IReadOnlyList<ValueBand> CoMax8HourBands { get; } =
    [
        new ValueBand(CoMax8HourLimit, BandRating.Good, "Within the EU limit"),
        new ValueBand(null, BandRating.Poor, "Above the EU limit"),
    ];

    public static IReadOnlyList<ValueBand> CoDaysAbove4Bands { get; } =
    [
        new ValueBand(18, BandRating.Good, "Within the 18 days allowed from 2030"),
        new ValueBand(null, BandRating.Fair, "More than the 18 days allowed from 2030 (no such limit before)"),
    ];

    /// <summary>
    /// Benzo(a)pyrene and metals in PM10, sampled on some days only (EEA notations "BaP in PM10", "As in PM10", "Cd in PM10",
    /// "Ni in PM10", "Pb in PM10"; codes checked 2026-12-02 against the EEA download service's pollutant list).
    /// </summary>
    public const string BaP = "5029";
    public const string Arsenic = "5018";
    public const string Cadmium = "5014";
    public const string Nickel = "5015";
    public const string Lead = "5012";

    public static readonly IReadOnlySet<string> SampledPollutants = new HashSet<string>([BaP, Arsenic, Cadmium, Nickel, Lead], StringComparer.Ordinal);

    /// <summary>
    /// Annual means in force today and unchanged from 2030: the target values of Directive 2004/107/EC Annex I (BaP 1, As 6,
    /// Cd 5, Ni 20 ng/m³, total content in PM10 over a calendar year), which become limit values in 2030, and the lead limit
    /// value of Directive 2008/50/EC Annex XI B (0.5 µg/m³). The 2030 values are from Directive (EU) 2024/2881 as tabulated on
    /// the European Commission's "EU air quality standards" page (read 2026-12-02).
    /// </summary>
    public static readonly IReadOnlyDictionary<string, double> SampledLimits = new Dictionary<string, double>(StringComparer.Ordinal)
    {
        [BaP] = 1,
        [Arsenic] = 6,
        [Cadmium] = 5,
        [Nickel] = 20,
        [Lead] = 0.5,
    };

    /// <summary>How an annual mean of benzo(a)pyrene or a metal compares with its EU value (the same today and from 2030).</summary>
    public static IReadOnlyList<ValueBand> SampledMeanBands(string pollutant) => pollutant == Lead
        ?
        [
            new ValueBand(SampledLimits[Lead], BandRating.Good, "Within the EU limit (the same from 2030)"),
            new ValueBand(null, BandRating.Poor, "Above the EU limit"),
        ]
        :
        [
            new ValueBand(SampledLimits[pollutant], BandRating.Good, "Within the EU target value (a limit value from 2030)"),
            new ValueBand(null, BandRating.Poor, "Above the EU target value (a limit value from 2030)"),
        ];

    /// <summary>
    /// Minimum time coverage of an annual mean. Directive 2004/107/EC Annex IV: fixed measurements 33 % for benzo(a)pyrene and
    /// 50 % for arsenic, cadmium and nickel; indicative measurements 14 %. Directive 2008/50/EC Annex I A for lead: indicative
    /// 14 %; fixed measurements have no reduced time coverage, so they need 90 % of the year. Null for another assessment type.
    /// </summary>
    public static double? MinTimeCoverage(string pollutant, string? assessmentType) => (pollutant, assessmentType) switch
    {
        (BaP or Arsenic or Cadmium or Nickel or Lead, "indicative") => 0.14,
        (BaP, "fixed") => 0.33,
        (Arsenic or Cadmium or Nickel, "fixed") => 0.50,
        (Lead, "fixed") => MinCapture,
        _ => null,
    };

    public const string So2 = "1";
    public const string Co = "10";
    public const string C6H6 = "20";
    public const string O3 = "7";
    public const string Pm10 = "5";

    /// <summary>
    /// The unit EU reporting uses for a pollutant: mg/m³ for CO, ng/m³ for benzo(a)pyrene, arsenic, cadmium and nickel,
    /// µg/m³ for the others summarised here (lead included).
    /// </summary>
    public static string UnitOf(string pollutant) => pollutant switch
    {
        Co => "mg.m-3",
        BaP or Arsenic or Cadmium or Nickel => "ng.m-3",
        _ => "ug.m-3",
    };
    public const string Pm25 = "6001";
    public const string No2 = "8";

    private static readonly XNamespace Om = "http://www.opengis.net/om/2.0";
    private static readonly XNamespace Swe = "http://www.opengis.net/swe/2.0";
    private static readonly XNamespace Gml = "http://www.opengis.net/gml/3.2";
    private static readonly XNamespace XLink = "http://www.w3.org/1999/xlink";

    private static readonly HashSet<string> ValidCodes = new(["1", "2", "3"], StringComparer.Ordinal);
    private static readonly HashSet<string> InvalidCodes = new(["-1", "-99"], StringComparer.Ordinal);

    /// <summary>Summaries of the series of the given pollutants (EEA codes). Problems are collected, never thrown.</summary>
    public static List<SeriesSummary> Read(Stream xml, IReadOnlySet<string> pollutants, ICollection<string> problems)
    {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, IgnoreWhitespace = true, IgnoreComments = true };
        using var reader = XmlReader.Create(xml, settings);
        var result = new List<SeriesSummary>();
        reader.MoveToContent();
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "OM_Observation" && reader.NamespaceURI == Om.NamespaceName)
            {
                var observation = (XElement)XNode.ReadFrom(reader);
                if (Summarize(observation, pollutants, problems) is { } summary)
                {
                    result.Add(summary);
                }
            }
            else
            {
                reader.Read();
            }
        }

        return result;
    }

    /// <summary>One observation (series) as a yearly summary, or null when it is not wanted or cannot be read.</summary>
    public static SeriesSummary? Summarize(XElement observation, IReadOnlySet<string> pollutants, ICollection<string> problems)
    {
        var id = observation.Attribute(Gml + "id")?.Value ?? "(no id)";
        var pollutant = LastSegment(observation.Element(Om + "observedProperty")?.Attribute(XLink + "href")?.Value);
        if (pollutant is null || !pollutants.Contains(pollutant))
        {
            return null;
        }

        string? Parameter(string name) => observation.Elements(Om + "parameter")
            .Select(p => p.Element(Om + "NamedValue"))
            .Where(nv => LastSegment(nv?.Element(Om + "name")?.Attribute(XLink + "href")?.Value) == name)
            .Select(nv => LastSegment(nv!.Element(Om + "value")?.Value.Trim()))
            .FirstOrDefault();
        var samplingPoint = Parameter("SamplingPoint");
        var period = observation.Element(Om + "phenomenonTime")?.Descendants(Gml + "TimePeriod").FirstOrDefault();
        var array = observation.Element(Om + "result")?.Element(Swe + "DataArray");
        if (samplingPoint is null || period is null || array is null
            || !DateTimeOffset.TryParse(period.Element(Gml + "beginPosition")?.Value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var begin)
            || !DateTimeOffset.TryParse(period.Element(Gml + "endPosition")?.Value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var end)
            || end <= begin)
        {
            problems.Add($"{id}: no sampling point, period or data array");
            return null;
        }

        var fields = array.Descendants(Swe + "field").ToList();
        int Field(string name) => fields.FindIndex(f => f.Attribute("name")?.Value == name);
        var (startIndex, validityIndex, valueIndex) = (Field("StartTime"), Field("Validity"), Field("Value"));
        var quantity = valueIndex < 0 ? null : fields[valueIndex].Element(Swe + "Quantity");
        var aggregation = LastSegment(quantity?.Attribute("definition")?.Value);
        var unit = LastSegment(quantity?.Element(Swe + "uom")?.Attribute(XLink + "href")?.Value);
        if (startIndex < 0 || validityIndex < 0 || quantity is null)
        {
            problems.Add($"{samplingPoint}: the data record has no StartTime, Validity or Value field");
            return null;
        }

        var expected = aggregation switch
        {
            "hour" => (int)Math.Round((end - begin).TotalHours),
            "day" => (int)Math.Round((end - begin).TotalDays),
            _ => -1,
        };
        if (expected <= 0)
        {
            problems.Add($"{samplingPoint}: aggregation '{aggregation}' is not summarised");
            return null;
        }

        var encoding = array.Element(Swe + "encoding")?.Element(Swe + "TextEncoding");
        var blockSeparator = encoding?.Attribute("blockSeparator")?.Value ?? "@@";
        var tokenSeparator = encoding?.Attribute("tokenSeparator")?.Value ?? ",";
        var decimalSeparator = encoding?.Attribute("decimalSeparator")?.Value ?? ".";
        var text = array.Element(Swe + "values")?.Value ?? "";

        var seen = new HashSet<string>(StringComparer.Ordinal);
        Dictionary<DateTime, double>? hourly = pollutant is O3 or Co && aggregation == "hour" ? [] : null;
        var hoursAboveSo2Limit = 0;
        var days = new Dictionary<string, (double Sum, int Count)>(StringComparer.Ordinal);
        var zeros = 0;
        double sum = 0;
        var valid = 0;
        var (duplicates, negatives, unknownCodes, unreadable) = (0, 0, new SortedSet<string>(StringComparer.Ordinal), 0);
        foreach (var block in text.Split(blockSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var tokens = block.Split(tokenSeparator);
            if (tokens.Length <= Math.Max(startIndex, Math.Max(validityIndex, valueIndex)) || tokens[startIndex].Length < 10)
            {
                unreadable++;
                continue;
            }

            var code = tokens[validityIndex].Trim();
            if (!ValidCodes.Contains(code))
            {
                if (!InvalidCodes.Contains(code))
                {
                    unknownCodes.Add(code);
                }

                continue;
            }

            var number = decimalSeparator == "." ? tokens[valueIndex] : tokens[valueIndex].Replace(decimalSeparator, ".", StringComparison.Ordinal);
            if (!double.TryParse(number, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) || !double.IsFinite(value))
            {
                unreadable++;
                continue;
            }

            if (value < 0)
            {
                negatives++;
                continue;
            }

            if (!seen.Add(tokens[startIndex]))
            {
                duplicates++;
                continue;
            }

            sum += value;
            valid++;
            if (value == 0)
            {
                zeros++;
            }

            if (value > So2HourlyLimit && pollutant == So2 && aggregation == "hour")
            {
                hoursAboveSo2Limit++;
            }
            if (hourly is not null && DateTimeOffset.TryParse(tokens[startIndex], CultureInfo.InvariantCulture, DateTimeStyles.None, out var start))
            {
                // Wall-clock time as written in the file, like the calendar days below.
                hourly[start.DateTime] = value;
            }

            // The calendar day as written in the file (its local offset), which is how the reporting period is set.
            var day = tokens[startIndex][..10];
            var (daySum, dayCount) = days.GetValueOrDefault(day);
            days[day] = (daySum + value, dayCount + 1);
        }

        if (unknownCodes.Count > 0)
        {
            problems.Add($"{samplingPoint}: unknown validity codes {string.Join(", ", unknownCodes)} (treated as not valid)");
        }

        if (negatives > 0)
        {
            problems.Add($"{samplingPoint}: {negatives} values marked valid are negative and were left out");
        }

        if (duplicates > 0)
        {
            problems.Add($"{samplingPoint}: {duplicates} repeated time steps were counted once");
        }

        if (unreadable > 0)
        {
            problems.Add($"{samplingPoint}: {unreadable} values could not be read");
        }

        if (valid > expected)
        {
            problems.Add($"{samplingPoint}: {valid} valid values for {expected} {aggregation}s in the period; series left out");
            return null;
        }

        var sampled = SampledPollutants.Contains(pollutant)
            ? SampledOf(samplingPoint, pollutant, Parameter("AssessmentType"), aggregation!, begin, end, valid, zeros, days.Keys, problems)
            : null;
        var dailyMeans = days.Values
            .Where(d => aggregation == "day" || d.Count >= MinHoursPerDay)
            .Select(d => d.Sum / d.Count)
            .ToList();
        return new SeriesSummary(
            samplingPoint,
            pollutant,
            aggregation!,
            unit,
            expected,
            valid,
            valid == 0 ? null : sum / valid,
            dailyMeans.Count,
            pollutant == Pm10 ? dailyMeans.Count(m => m > Pm10DailyLimit) : null,
            pollutant == O3 && hourly is not null ? OzoneOf(hourly, begin.DateTime, end.DateTime) : null,
            pollutant == So2
                ? new So2Summary(aggregation == "hour" ? hoursAboveSo2Limit : null, dailyMeans.Count(m => m > So2DailyLimit), dailyMeans.Count(m => m > So2DailyLimit2030))
                : null,
            pollutant == Co
                ? new CoSummary(
                    hourly is null ? null : HighestDaily8HourMean(hourly, begin.DateTime, end.DateTime),
                    dailyMeans.Count(m => m > CoDailyLimit2030))
                : null,
            sampled);
    }

    /// <summary>
    /// Time coverage of a sampled series against its calendar year (the year the period begins in). ANPM's file lists every
    /// day of the year and marks the days not sampled -1, like lost samples, so the planned samples, and with them the 90 %
    /// data capture of Annex IV, cannot be told apart: the share of the year with a valid value is used as the time coverage.
    /// </summary>
    private static SampledSummary SampledOf(
        string samplingPoint, string pollutant, string? assessmentType, string aggregation, DateTimeOffset begin, DateTimeOffset end,
        int valid, int zeros, IEnumerable<string> days, ICollection<string> problems)
    {
        var year = begin.Year;
        if (end.DateTime > new DateTime(year + 1, 1, 1))
        {
            problems.Add($"{samplingPoint}: the period runs past {year}; only {year} is expected");
        }

        var min = MinTimeCoverage(pollutant, assessmentType);
        if (min is null)
        {
            problems.Add($"{samplingPoint}: assessment type '{assessmentType}' has no minimum time coverage; no annual mean");
        }

        var steps = (DateTime.IsLeapYear(year) ? 366 : 365) * (aggregation == "hour" ? 24 : 1);
        var months = days
            .Select(d => int.TryParse(d.AsSpan(5, 2), NumberStyles.None, CultureInfo.InvariantCulture, out var m) ? m : 0)
            .ToHashSet();
        return new SampledSummary(assessmentType, steps, (double)valid / steps, min, zeros, Enumerable.Range(1, 12).Where(m => !months.Contains(m)).ToList());
    }

    /// <summary>
    /// Ozone statistics from hourly values (wall-clock hour start → value) for the period [begin, end): 8-hour running
    /// means of hours h−7…h, valid with 6 hours and assigned to the day of hour h (the day on which the mean ends), the
    /// maximum of a day's means when it has 18 of them, then the summer months and days above 120 µg/m³ (Annex VII).
    /// </summary>
    public static OzoneSummary OzoneOf(IReadOnlyDictionary<DateTime, double> hourly, DateTime begin, DateTime end)
    {
        var dailyMax = Daily8HourMaxima(hourly, begin, end);
        var summerMonths = Enumerable.Range(4, 6)
            .Count(month => dailyMax.Keys.Count(d => d.Month == month) >= MinDailyValuesPerMonth);
        return new OzoneSummary(
            dailyMax.Count,
            summerMonths,
            summerMonths >= MinSummerMonths ? dailyMax.Values.Count(m => m > O3TargetThreshold) : null,
            dailyMax.Count == 0 ? null : dailyMax.Values.Max());
    }

    /// <summary>
    /// Maximum daily 8-hour means (2008/50/EC Annex VII A for ozone, Annex XI A and B for CO): 8-hour running means of
    /// hours h−7…h, valid with 6 hours and counted on the day of hour h (the day the mean ends); a day's maximum needs 18
    /// valid means. Hourly values are keyed by wall-clock hour start.
    /// </summary>
    public static Dictionary<DateOnly, double> Daily8HourMaxima(IReadOnlyDictionary<DateTime, double> hourly, DateTime begin, DateTime end)
    {
        var dailyMax = new Dictionary<DateOnly, double>();
        for (var day = begin.Date; day < end; day = day.AddDays(1))
        {
            var means = new List<double>(24);
            for (var hour = 0; hour < 24; hour++)
            {
                var last = day.AddHours(hour);
                var window = Enumerable.Range(0, 8)
                    .Select(i => hourly.TryGetValue(last.AddHours(-i), out var v) ? v : (double?)null)
                    .Where(v => v is not null)
                    .Select(v => v!.Value)
                    .ToList();
                if (window.Count >= MinHoursPer8HourMean)
                {
                    means.Add(window.Average());
                }
            }

            if (means.Count >= Min8HourMeansPerDay)
            {
                dailyMax[DateOnly.FromDateTime(day)] = means.Max();
            }
        }

        return dailyMax;
    }

    /// <summary>The highest maximum daily 8-hour mean of the period, or null when no day has one.</summary>
    public static double? HighestDaily8HourMean(IReadOnlyDictionary<DateTime, double> hourly, DateTime begin, DateTime end) =>
        Daily8HourMaxima(hourly, begin, end).Values is { Count: > 0 } maxima ? maxima.Max() : null;

    /// <summary>
    /// The series shown for each station and pollutant: the one with the highest data capture (time coverage for a sampled
    /// pollutant; then the lowest sampling-point id), when a station measures a pollutant with more than one instrument.
    /// </summary>
    public static Dictionary<string, Dictionary<string, SeriesSummary>> ByStation(
        IEnumerable<SeriesSummary> series, IReadOnlyDictionary<string, string> stationBySamplingPoint, ICollection<string> unmatched)
    {
        var result = new Dictionary<string, Dictionary<string, SeriesSummary>>(StringComparer.Ordinal);
        foreach (var s in series
                     .OrderByDescending(s => s.Sampled?.Coverage ?? s.Capture)
                     .ThenBy(s => s.SamplingPoint, StringComparer.Ordinal))
        {
            if (!stationBySamplingPoint.TryGetValue(s.SamplingPoint, out var station))
            {
                unmatched.Add(s.SamplingPoint);
                continue;
            }

            var byPollutant = result.TryGetValue(station, out var existing)
                ? existing
                : result[station] = new Dictionary<string, SeriesSummary>(StringComparer.Ordinal);
            byPollutant.TryAdd(s.Pollutant, s);
        }

        return result;
    }

    private static string? LastSegment(string? href) =>
        string.IsNullOrWhiteSpace(href) ? null : href.TrimEnd('/')[(href.TrimEnd('/').LastIndexOf('/') + 1)..];
}
