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
    int? DaysAbovePm10Limit)
{
    public double Capture => Expected == 0 ? 0 : (double)Valid / Expected;

    /// <summary>Directive 2008/50/EC Annex XI A: an annual mean needs 90 % of the hourly (or daily) values.</summary>
    public bool MeetsAnnualCapture => Capture >= AirQualityMeasurements.MinCapture;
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

    public const string Pm10 = "5";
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

        var samplingPoint = observation.Elements(Om + "parameter")
            .Select(p => p.Element(Om + "NamedValue"))
            .Where(nv => LastSegment(nv?.Element(Om + "name")?.Attribute(XLink + "href")?.Value) == "SamplingPoint")
            .Select(nv => LastSegment(nv!.Element(Om + "value")?.Value.Trim()))
            .FirstOrDefault();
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
        var days = new Dictionary<string, (double Sum, int Count)>(StringComparer.Ordinal);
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
            pollutant == Pm10 ? dailyMeans.Count(m => m > Pm10DailyLimit) : null);
    }

    /// <summary>
    /// The series shown for each station and pollutant: the one with the highest data capture (then the lowest
    /// sampling-point id), when a station measures a pollutant with more than one instrument.
    /// </summary>
    public static Dictionary<string, Dictionary<string, SeriesSummary>> ByStation(
        IEnumerable<SeriesSummary> series, IReadOnlyDictionary<string, string> stationBySamplingPoint, ICollection<string> unmatched)
    {
        var result = new Dictionary<string, Dictionary<string, SeriesSummary>>(StringComparer.Ordinal);
        foreach (var s in series
                     .OrderByDescending(s => s.Capture)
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
