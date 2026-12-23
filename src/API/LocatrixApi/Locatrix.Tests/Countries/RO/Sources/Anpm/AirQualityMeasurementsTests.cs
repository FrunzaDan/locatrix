using System.Text;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Countries.RO.Sources.Anpm;

/// <summary>Dataflow E1a observations, shaped like ANPM's 2024 file (dataflow-e1a-v4corr.xml).</summary>
public class AirQualityMeasurementsTests
{
    internal const string Namespaces =
        "xmlns:gml=\"http://www.opengis.net/gml/3.2\" xmlns:om=\"http://www.opengis.net/om/2.0\" " +
        "xmlns:swe=\"http://www.opengis.net/swe/2.0\" xmlns:xlink=\"http://www.w3.org/1999/xlink\"";

    private static readonly HashSet<string> Wanted = new(["5", "6001", "8"], StringComparer.Ordinal);

    internal static string Observation(
        string samplingPoint, string pollutant, string aggregation, string begin, string end, string values,
        string tokenSeparator = ",", string decimalSeparator = ".", string unit = "ug.m-3", string assessment = "fixed") => $"""
        <om:OM_Observation gml:id="OBS_OC-{samplingPoint}">
          <om:phenomenonTime>
            <gml:TimePeriod gml:id="TP_{samplingPoint}">
              <gml:beginPosition>{begin}</gml:beginPosition>
              <gml:endPosition>{end}</gml:endPosition>
            </gml:TimePeriod>
          </om:phenomenonTime>
          <om:parameter>
            <om:NamedValue>
              <om:name xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/processparameter/AssessmentType" />
              <om:value>http://dd.eionet.europa.eu/vocabulary/aq/assessmenttype/{assessment}</om:value>
            </om:NamedValue>
          </om:parameter>
          <om:parameter>
            <om:NamedValue>
              <om:name xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/processparameter/SamplingPoint" />
              <om:value>RO.ANPM.AQ/{samplingPoint}</om:value>
            </om:NamedValue>
          </om:parameter>
          <om:observedProperty xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/pollutant/{pollutant}" />
          <om:result>
            <swe:DataArray>
              <swe:elementType name="FixedObservations">
                <swe:DataRecord>
                  <swe:field name="StartTime"><swe:Time /></swe:field>
                  <swe:field name="EndTime"><swe:Time /></swe:field>
                  <swe:field name="Verification"><swe:Category /></swe:field>
                  <swe:field name="Validity"><swe:Category /></swe:field>
                  <swe:field name="Value">
                    <swe:Quantity definition="http://dd.eionet.europa.eu/vocabulary/aq/primaryObservation/{aggregation}">
                      <swe:uom xlink:href="http://dd.eionet.europa.eu/vocabulary/uom/concentration/{unit}" />
                    </swe:Quantity>
                  </swe:field>
                </swe:DataRecord>
              </swe:elementType>
              <swe:encoding>
                <swe:TextEncoding blockSeparator="@@" tokenSeparator="{tokenSeparator}" decimalSeparator="{decimalSeparator}" />
              </swe:encoding>
              <swe:values>{values}</swe:values>
            </swe:DataArray>
          </om:result>
        </om:OM_Observation>
        """;

    private static XElement Parse(string observation) => XElement.Parse(observation.Replace("<om:OM_Observation ", $"<om:OM_Observation {Namespaces} ", StringComparison.Ordinal));

    /// <summary>"2024-01-01T05:00:00+02:00,2024-01-01T06:00:00+02:00,1,1,12.10000" (the file's block layout).</summary>
    private static string Hour(int day, int hour, string validity, string value) =>
        $"2024-01-{day:00}T{hour:00}:00:00+02:00,2024-01-{day:00}T{hour + 1:00}:00:00+02:00,1,{validity},{value}";

    [Fact]
    public void Summarizes_an_hourly_pm10_series_with_the_directive_rules()
    {
        var blocks = new List<string>();
        // Day 1: 18 valid hours of 60 and 6 invalid ones: a valid day above the 50 µg/m³ limit.
        blocks.AddRange(Enumerable.Range(0, 18).Select(h => Hour(1, h, "1", "60.00000")));
        blocks.AddRange(Enumerable.Range(18, 6).Select(h => Hour(1, h, "-1", "0")));
        // Day 2: 17 valid hours (too few for a daily mean), then values that must be left out.
        blocks.AddRange(Enumerable.Range(0, 17).Select(h => Hour(2, h, h == 16 ? "2" : "1", "10.00000")));
        blocks.Add(Hour(2, 17, "1", "-3.0"));
        blocks.Add(Hour(2, 0, "1", "1000"));
        blocks.Add(Hour(2, 18, "-99", "12"));
        blocks.Add(Hour(2, 19, "7", "12"));
        var problems = new List<string>();

        var s = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0237A_00005_101", "5", "hour", "2024-01-01T00:00:00+02:00", "2024-01-03T00:00:00+02:00", string.Join("@@", blocks))),
            Wanted, problems)!;

        Assert.Equal(("SPO-RO0237A_00005_101", "5", "hour", "ug.m-3"), (s.SamplingPoint, s.Pollutant, s.Aggregation, s.Unit));
        Assert.Equal((48, 35), (s.Expected, s.Valid));
        Assert.Equal((18 * 60 + 17 * 10) / 35.0, s.Mean!.Value, 9);
        Assert.Equal((1, 1), (s.ValidDays, s.DaysAbovePm10Limit!.Value));
        Assert.False(s.MeetsAnnualCapture(2024));
        Assert.Equal(
            [
                "SPO-RO0237A_00005_101: unknown validity codes 7 (treated as not valid)",
                "SPO-RO0237A_00005_101: 1 values marked valid are negative and were left out",
                "SPO-RO0237A_00005_101: 1 repeated time steps were counted once",
            ],
            problems);
    }

    [Fact]
    public void Streams_daily_series_with_the_declared_encoding_and_skips_other_pollutants()
    {
        var daily = Observation("SPO-RO0065A_06001_100", "6001", "day", "2024-01-01T00:00:00+02:00", "2024-01-05T00:00:00+02:00",
            "2024-01-01T00:00:00+02:00;2024-01-02T00:00:00+02:00;1;1;10,5@@2024-01-02T00:00:00+02:00;2024-01-02T00:00:00+02:00;1;1;20,5@@" +
            "2024-01-03T00:00:00+02:00;2024-01-04T00:00:00+02:00;1;3;30,5@@2024-01-04T00:00:00+02:00;2024-01-05T00:00:00+02:00;1;1;40,5",
            ";", ",");
        var ozone = Observation("SPO-RO0065A_00007_100", "7", "hour", "2024-01-01T00:00:00+02:00", "2024-01-02T00:00:00+02:00", Hour(1, 0, "1", "50"));
        var variable = Observation("SPO-RO0065A_00005_102", "5", "var", "2024-01-01T00:00:00+02:00", "2024-01-02T00:00:00+02:00", Hour(1, 0, "1", "50"));
        var xml = $"<gml:FeatureCollection {Namespaces}><gml:featureMember>{daily}</gml:featureMember><gml:featureMember>{ozone}</gml:featureMember>" +
                  $"<gml:featureMember>{variable}</gml:featureMember></gml:FeatureCollection>";
        var problems = new List<string>();

        var series = AirQualityMeasurements.Read(new MemoryStream(Encoding.UTF8.GetBytes(xml)), Wanted, problems);

        var s = Assert.Single(series);
        Assert.Equal(("day", 4, 4, 25.5), (s.Aggregation, s.Expected, s.Valid, s.Mean!.Value));
        Assert.Equal(1, s.Capture);
        // Four full days are a full reporting period, but no year.
        Assert.False(s.MeetsAnnualCapture(2024));
        Assert.Null(s.DaysAbovePm10Limit);
        Assert.Equal(["SPO-RO0065A_00005_102: aggregation 'var' is not summarised"], problems);
    }

    /// <summary>A station that starts in May has a full reporting period, but no annual mean: OT-3 and AB-4 in 2024.</summary>
    [Theory]
    [InlineData("day", 2024, 329, false)]    // 89.9 % of 366 days
    [InlineData("day", 2024, 330, true)]     // 90.2 %
    [InlineData("day", 2023, 329, true)]     // 90.1 % of 365 days
    [InlineData("hour", 2024, 7905, false)]  // 89.99 % of 8784 hours
    [InlineData("hour", 2024, 7906, true)]
    public void Needs_90_percent_of_the_calendar_year_not_of_the_reporting_period(string aggregation, int year, int valid, bool meets)
    {
        var s = new SeriesSummary("SPO-1", AirQualityMeasurements.Pm25, aggregation, "ug.m-3", valid, valid, 10, 0, null);

        Assert.Equal(1, s.Capture);
        Assert.Equal(meets, s.MeetsAnnualCapture(year));
    }

    private static readonly DateTime Year2024 = new(2024, 1, 1);

    /// <summary>Every hour from 1 April to 30 September 2024 at <paramref name="value"/>, with optional overrides.</summary>
    private static Dictionary<DateTime, double> Summer(double value)
    {
        var hourly = new Dictionary<DateTime, double>();
        for (var t = new DateTime(2024, 4, 1); t < new DateTime(2024, 10, 1); t = t.AddHours(1))
        {
            hourly[t] = value;
        }

        return hourly;
    }

    private static void Set(Dictionary<DateTime, double> hourly, DateTime from, int hours, double value)
    {
        for (var i = 0; i < hours; i++)
        {
            hourly[from.AddHours(i)] = value;
        }
    }

    [Fact]
    public void Counts_ozone_days_whose_maximum_8_hour_mean_is_above_120_and_assigns_each_mean_to_the_day_it_ends()
    {
        var hourly = Summer(60);
        Set(hourly, new DateTime(2024, 7, 10, 10, 0, 0), 8, 200);  // a whole 8-hour mean of 200 on 10 July
        Set(hourly, new DateTime(2024, 7, 20, 20, 0, 0), 8, 150);  // 20:00 on 20 July to 03:00 on 21 July: counts on 21 July
        Set(hourly, new DateTime(2024, 8, 5), 24, 120);           // exactly 120 is not above the threshold

        var ozone = AirQualityMeasurements.OzoneOf(hourly, Year2024, Year2024.AddYears(1));

        // 1 April counts from its 05:00 mean (6 hours); 1 October has only 2 means ending on it.
        Assert.Equal((183, 6, 2, 200.0), (ozone.ValidDays, ozone.ValidSummerMonths, ozone.DaysAbove120!.Value, ozone.HighestDaily8HourMean!.Value));
    }

    [Fact]
    public void Needs_6_hours_per_8_hour_mean_and_18_means_per_day()
    {
        var day = new DateTime(2024, 6, 1);
        var hours0To19 = new Dictionary<DateTime, double>();
        Set(hours0To19, day, 20, 100);
        var hours0To20 = new Dictionary<DateTime, double>(hours0To19) { [day.AddHours(20)] = 100 };

        // Means end at 05:00 (hours 0–5) to 21:00 (hours 14–19, 6 hours): 17 means, too few.
        Assert.Equal(0, AirQualityMeasurements.OzoneOf(hours0To19, Year2024, Year2024.AddYears(1)).ValidDays);
        // One more hour gives the mean ending at 22:00 (hours 15–20): 18 means.
        var oneDay = AirQualityMeasurements.OzoneOf(hours0To20, Year2024, Year2024.AddYears(1));
        Assert.Equal((1, 0, 100.0), (oneDay.ValidDays, oneDay.ValidSummerMonths, oneDay.HighestDaily8HourMean!.Value));
        Assert.Null(oneDay.DaysAbove120);
    }

    [Fact]
    public void Leaves_ozone_days_unknown_when_fewer_than_5_summer_months_have_27_daily_values()
    {
        var hourly = Summer(130);
        foreach (var t in hourly.Keys.Where(t => t is { Month: 5, Day: <= 4 }).ToList())
        {
            hourly.Remove(t);  // May keeps 27 daily values: still counted
        }

        var fiveMonths = AirQualityMeasurements.OzoneOf(hourly, Year2024, Year2024.AddYears(1));
        Assert.Equal((6, 183 - 4), (fiveMonths.ValidSummerMonths, fiveMonths.ValidDays));

        foreach (var t in hourly.Keys.Where(t => t is { Month: 6 or 7, Day: <= 5 }).ToList())
        {
            hourly.Remove(t);  // June and July keep 26 daily values: only 4 months count
        }

        var fourMonths = AirQualityMeasurements.OzoneOf(hourly, Year2024, Year2024.AddYears(1));
        Assert.Equal(4, fourMonths.ValidSummerMonths);
        Assert.Null(fourMonths.DaysAbove120);
        Assert.Equal(130, fourMonths.HighestDaily8HourMean);
    }

    [Fact]
    public void Summarizes_hourly_ozone_with_the_annex_vii_statistics_and_leaves_other_pollutants_without()
    {
        var blocks = Enumerable.Range(0, 24).Select(h => Hour(1, h, "1", "130"));
        var ozone = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0065A_00007_100", "7", "hour", "2024-01-01T00:00:00+02:00", "2024-01-02T00:00:00+02:00", string.Join("@@", blocks))),
            new HashSet<string>(["7"], StringComparer.Ordinal), new List<string>())!;

        Assert.Equal(new OzoneSummary(1, 0, null, 130), ozone.Ozone);

        var pm10 = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0237A_00005_101", "5", "hour", "2024-01-01T00:00:00+02:00", "2024-01-02T00:00:00+02:00", string.Join("@@", blocks))),
            Wanted, new List<string>())!;
        Assert.Null(pm10.Ozone);
    }

    [Fact]
    public void Counts_so2_hours_and_days_above_the_current_and_2030_limits()
    {
        var blocks = new List<string>();
        // Day 1: 18 valid hours of 400 (above 350 per hour, a valid day above 125) and 6 invalid hours.
        blocks.AddRange(Enumerable.Range(0, 18).Select(h => Hour(1, h, "1", "400")));
        blocks.AddRange(Enumerable.Range(18, 6).Select(h => Hour(1, h, "-1", "0")));
        // Day 2: a daily mean of 60, above the 2030 daily limit of 50 only.
        blocks.AddRange(Enumerable.Range(0, 24).Select(h => Hour(2, h, "1", "60")));
        // Day 3: 17 hours of 200: no hour above 350 and too few hours for a daily mean.
        blocks.AddRange(Enumerable.Range(0, 17).Select(h => Hour(3, h, "1", "200")));

        var s = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0079A_00001_100", "1", "hour", "2024-01-01T00:00:00+02:00", "2024-01-04T00:00:00+02:00", string.Join("@@", blocks))),
            new HashSet<string>(["1"], StringComparer.Ordinal), new List<string>())!;

        Assert.Equal(new So2Summary(18, 1, 2), s.So2);
        Assert.Null(s.Co);
        Assert.Null(s.DaysAbovePm10Limit);
    }

    [Fact]
    public void Takes_the_highest_daily_8_hour_mean_of_co_and_counts_days_above_4_mg()
    {
        var blocks = new List<string>();
        blocks.AddRange(Enumerable.Range(0, 24).Select(h => Hour(1, h, "1", "1")));
        // Day 2: 08:00–15:00 at 12 mg/m³ gives an 8-hour mean of 12 ending at 15:00 and a daily mean of 4.67.
        blocks.AddRange(Enumerable.Range(0, 24).Select(h => Hour(2, h, "1", h is >= 8 and <= 15 ? "12" : "1")));

        var s = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0105A_00010_100", "10", "hour", "2024-01-01T00:00:00+02:00", "2024-01-03T00:00:00+02:00", string.Join("@@", blocks), unit: "mg.m-3")),
            new HashSet<string>(["10"], StringComparer.Ordinal), new List<string>())!;

        Assert.Equal("mg.m-3", s.Unit);
        Assert.Equal(new CoSummary(12, 1), s.Co);
        Assert.Null(s.Ozone);
    }

    [Theory]
    [InlineData("10", "mg.m-3")]
    [InlineData("1", "ug.m-3")]
    [InlineData("20", "ug.m-3")]
    [InlineData("7", "ug.m-3")]
    [InlineData("5029", "ng.m-3")]
    [InlineData("5018", "ng.m-3")]
    [InlineData("5014", "ng.m-3")]
    [InlineData("5015", "ng.m-3")]
    [InlineData("5012", "ug.m-3")]
    public void Expects_co_in_milligrams_and_the_other_pollutants_in_micrograms(string pollutant, string unit) =>
        Assert.Equal(unit, AirQualityMeasurements.UnitOf(pollutant));

    /// <summary>"2024-02-10T00:00:00+02:00,2024-02-11T00:00:00+02:00,1,1,0.36540" (a daily block of the 2024 file).</summary>
    internal static string Day(DateTime day, string validity, string value) =>
        $"{day:yyyy-MM-dd}T00:00:00+02:00,{day.AddDays(1):yyyy-MM-dd}T00:00:00+02:00,1,{validity},{value}";

    [Fact]
    public void Summarizes_an_indicative_cadmium_series_against_the_calendar_year_and_counts_zero_samples()
    {
        // Real rows of SPO-RO0142A_05014_100 (cadmium in PM10, indicative): one February sampling week and two of the
        // December samples reported as valid 0; days not sampled are listed as -1, like lost samples.
        var blocks = new List<string>
        {
            Day(new DateTime(2024, 1, 1), "-1", "0.00000"),
            Day(new DateTime(2024, 2, 9), "-1", "0.00000"),
        };
        string[] february = ["0.36540", "0.28170", "0.15210", "0.31490", "0.12300", "0.23680", "0.27190"];
        blocks.AddRange(february.Select((v, i) => Day(new DateTime(2024, 2, 10 + i), "1", v)));
        blocks.Add(Day(new DateTime(2024, 12, 25), "1", "0.00000"));
        blocks.Add(Day(new DateTime(2024, 12, 26), "1", "0.00000"));
        var problems = new List<string>();

        var s = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0142A_05014_100", "5014", "day", "2024-01-01T00:00:00+02:00", "2025-01-01T00:00:00+02:00",
                string.Join("@@", blocks), unit: "ng.m-3", assessment: "indicative")),
            AirQualityMeasurements.SampledPollutants, problems)!;

        Assert.Equal(("ng.m-3", 366, 9), (s.Unit, s.Expected, s.Valid));
        Assert.Equal((0.36540 + 0.28170 + 0.15210 + 0.31490 + 0.12300 + 0.23680 + 0.27190) / 9, s.Mean!.Value, 9);
        var sampled = s.Sampled!;
        Assert.Equal(("indicative", 366, 0.14, 2), (sampled.AssessmentType, sampled.StepsInYear, sampled.MinCoverage!.Value, sampled.ZeroValues));
        Assert.Equal(9 / 366.0, sampled.Coverage, 12);
        Assert.False(sampled.MeetsTimeCoverage);
        Assert.Equal([1, 3, 4, 5, 6, 7, 8, 9, 10, 11], sampled.MonthsWithoutValues);
        Assert.Empty(problems);
    }

    [Theory]
    [InlineData(121, true)]   // 33.06 % of 366 days
    [InlineData(120, false)]  // 32.79 %
    public void Needs_33_percent_of_the_year_for_a_fixed_benzo_a_pyrene_mean(int validDays, bool meets)
    {
        // A fixed BaP series (SPO-RO0074A_05029_100 reports 1.38 ng/m³ on its January samples), sampled every second day
        // from 1 January, in a period that ends early (the year still counts in full).
        var blocks = Enumerable.Range(0, validDays).Select(i => Day(new DateTime(2024, 1, 1).AddDays(2 * i), "1", "1.38000"));

        var s = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0074A_05029_100", "5029", "day", "2024-01-01T00:00:00+02:00", "2024-12-30T00:00:00+02:00",
                string.Join("@@", blocks), unit: "ng.m-3")),
            AirQualityMeasurements.SampledPollutants, new List<string>())!;

        Assert.Equal((0.33, meets), (s.Sampled!.MinCoverage!.Value, s.Sampled.MeetsTimeCoverage));
        Assert.Equal(1.38, s.Mean!.Value, 9);
        Assert.Null(s.So2);
    }

    [Fact]
    public void Gives_no_minimum_time_coverage_for_an_unknown_assessment_type_and_says_so()
    {
        var problems = new List<string>();
        var s = AirQualityMeasurements.Summarize(
            Parse(Observation("SPO-RO0112A_05012_100", "5012", "day", "2024-01-01T00:00:00+02:00", "2025-01-01T00:00:00+02:00",
                Day(new DateTime(2024, 2, 10), "1", "0.00220"), assessment: "objective-estimation")),
            AirQualityMeasurements.SampledPollutants, problems)!;

        Assert.Null(s.Sampled!.MinCoverage);
        Assert.False(s.Sampled.MeetsTimeCoverage);
        Assert.Equal(["SPO-RO0112A_05012_100: assessment type 'objective-estimation' has no minimum time coverage; no annual mean"], problems);
    }

    [Theory]
    [InlineData("5029", "fixed", 0.33)]
    [InlineData("5018", "fixed", 0.50)]
    [InlineData("5014", "fixed", 0.50)]
    [InlineData("5015", "fixed", 0.50)]
    [InlineData("5012", "fixed", 0.90)]
    [InlineData("5029", "indicative", 0.14)]
    [InlineData("5015", "indicative", 0.14)]
    [InlineData("5012", "indicative", 0.14)]
    public void Takes_the_minimum_time_coverage_from_the_annexes(string pollutant, string type, double min) =>
        Assert.Equal(min, AirQualityMeasurements.MinTimeCoverage(pollutant, type));

    [Fact]
    public void Rates_benzo_a_pyrene_and_metals_against_values_that_do_not_change_in_2030()
    {
        var bap = AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.BaP);
        Assert.Equal([1.0, null], bap.Select(b => b.UpTo));
        Assert.Equal([BandRating.Good, BandRating.Poor], bap.Select(b => b.Rating));
        Assert.Equal([6.0, 5.0, 20.0, 0.5],
            new[] { AirQualityMeasurements.Arsenic, AirQualityMeasurements.Cadmium, AirQualityMeasurements.Nickel, AirQualityMeasurements.Lead }
                .Select(p => AirQualityMeasurements.SampledMeanBands(p)[0].UpTo!.Value));
        Assert.Equal("Within the EU limit (the same from 2030)", AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.Lead)[0].Label);
    }

    private static SeriesSummary Series(string samplingPoint, string pollutant, int valid) =>
        new(samplingPoint, pollutant, "day", "ug.m-3", 100, valid, 20, valid, null);

    [Fact]
    public void Shows_the_series_with_the_best_capture_per_station_and_reports_unknown_sampling_points()
    {
        var stations = new Dictionary<string, string>
        {
            ["SPO-A_6001_100"] = "STA-A",
            ["SPO-A_6001_101"] = "STA-A",
            ["SPO-A_6001_102"] = "STA-A",
            ["SPO-A_5_100"] = "STA-A",
        };
        var unmatched = new List<string>();

        var byStation = AirQualityMeasurements.ByStation(
            [Series("SPO-A_6001_100", "6001", 90), Series("SPO-A_6001_102", "6001", 95), Series("SPO-A_6001_101", "6001", 95),
             Series("SPO-A_5_100", "5", 50), Series("SPO-X_5_100", "5", 99)],
            2024, stations, unmatched);

        Assert.Equal("SPO-A_6001_101", byStation["STA-A"]["6001"].SamplingPoint);
        Assert.Equal("SPO-A_5_100", byStation["STA-A"]["5"].SamplingPoint);
        Assert.Equal(["SPO-X_5_100"], unmatched);
    }

    [Fact]
    public void Maps_dataflow_d_sampling_points_to_their_station()
    {
        var doc = XDocument.Parse("""
            <gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:aqd="http://dd.eionet.europa.eu/schemaset/id2011850eu-1.0"
                xmlns:ef="http://inspire.ec.europa.eu/schemas/ef/3.0" xmlns:xlink="http://www.w3.org/1999/xlink">
              <gml:featureMember><aqd:AQD_SamplingPoint gml:id="SPO-RO0070A_00005_101"><ef:broader xlink:href="RO.ANPM.AQ/STA-RO0070A" /></aqd:AQD_SamplingPoint></gml:featureMember>
              <gml:featureMember><aqd:AQD_SamplingPoint gml:id="SPO-RO0071A_00008_100"><ef:broader xlink:href="RO.ANPM.AQ/STA-RO0071A" /></aqd:AQD_SamplingPoint></gml:featureMember>
            </gml:FeatureCollection>
            """);

        var map = AirQualityStationsOverlayBuilder.StationsBySamplingPoint(doc);

        Assert.Equal("STA-RO0070A", map["SPO-RO0070A_00005_101"]);
        Assert.Equal("STA-RO0071A", map["SPO-RO0071A_00008_100"]);
    }

    [Fact]
    public void Rejects_style_hints_that_name_undeclared_or_non_numeric_properties()
    {
        static OverlayDraft Draft(OverlayStyle style) => new("aq", "AQ", "", Categories.Environment, OverlayGeometry.Point, ["anpm-air-quality"], "2024",
            [new OverlayProperty("stationType", "Station type", OverlayPropertyKind.Text), new OverlayProperty("pm10Mean", "PM10", OverlayPropertyKind.Number, "µg/m³", 1)],
            style, [], DateTimeOffset.UnixEpoch, null, [], 5);

        ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(ColorBy: "stationType", Measures: ["pm10Mean"])));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(Measures: ["stationType"]))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(Measures: ["no2Mean"]))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(SizeBy: "stationType"))));
    }

    [Fact]
    public void Rejects_a_blank_property_group()
    {
        static OverlayDraft Draft(string group) => new("aq", "AQ", "", Categories.Environment, OverlayGeometry.Point, ["anpm-air-quality"], "2024",
            [new OverlayProperty("pm10Mean", "PM10", OverlayPropertyKind.Number, "µg/m³", 1, Group: group)],
            new OverlayStyle(), [], DateTimeOffset.UnixEpoch, null, [], 5);

        ArtifactPublisher.ValidateStyle(Draft("PM10"));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(" ")));
    }

    [Fact]
    public void Rates_annual_means_against_the_current_and_2030_eu_limits()
    {
        var pm25 = AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.Pm25);
        Assert.Equal([10.0, 25.0, null], pm25.Select(b => b.UpTo));
        Assert.Equal([BandRating.Good, BandRating.Fair, BandRating.Poor], pm25.Select(b => b.Rating));
        Assert.Equal([20.0, 40.0, null], AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.No2).Select(b => b.UpTo));
        Assert.Equal([35.0, null], AirQualityMeasurements.Pm10DaysAboveBands.Select(b => b.UpTo));
    }

    [Fact]
    public void Rejects_value_bands_that_do_not_rise_or_have_no_open_end()
    {
        static OverlayDraft Draft(string kind, params ValueBand[] bands) => new("aq", "AQ", "", Categories.Environment, OverlayGeometry.Point, ["anpm-air-quality"], "2024",
            [new OverlayProperty("pm10Mean", "PM10", kind, "µg/m³", 1, bands)], new OverlayStyle(), [], DateTimeOffset.UnixEpoch, null, [], 5);
        ValueBand Band(double? upTo, string rating = BandRating.Good) => new(upTo, rating, "label");

        ArtifactPublisher.ValidateStyle(Draft(OverlayPropertyKind.Number, Band(20), Band(40, BandRating.Fair), Band(null, BandRating.Poor)));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(OverlayPropertyKind.Text, Band(20), Band(null))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(OverlayPropertyKind.Number, Band(40), Band(20), Band(null))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(OverlayPropertyKind.Number, Band(20), Band(40))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(OverlayPropertyKind.Number, Band(20), Band(null, "bad"))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(OverlayPropertyKind.Number, Band(null))));
    }
}
