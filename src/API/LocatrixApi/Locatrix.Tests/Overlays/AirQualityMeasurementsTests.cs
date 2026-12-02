using System.Text;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Overlays;

/// <summary>Dataflow E1a observations, shaped like ANPM's 2024 file (dataflow-e1a-v4corr.xml).</summary>
public class AirQualityMeasurementsTests
{
    private const string Namespaces =
        "xmlns:gml=\"http://www.opengis.net/gml/3.2\" xmlns:om=\"http://www.opengis.net/om/2.0\" " +
        "xmlns:swe=\"http://www.opengis.net/swe/2.0\" xmlns:xlink=\"http://www.w3.org/1999/xlink\"";

    private static readonly HashSet<string> Wanted = new(["5", "6001", "8"], StringComparer.Ordinal);

    private static string Observation(
        string samplingPoint, string pollutant, string aggregation, string begin, string end, string values,
        string tokenSeparator = ",", string decimalSeparator = ".") => $"""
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
              <om:value>http://dd.eionet.europa.eu/vocabulary/aq/assessmenttype/fixed</om:value>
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
                      <swe:uom xlink:href="http://dd.eionet.europa.eu/vocabulary/uom/concentration/ug.m-3" />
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
        Assert.False(s.MeetsAnnualCapture);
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
        Assert.True(s.MeetsAnnualCapture);
        Assert.Null(s.DaysAbovePm10Limit);
        Assert.Equal(["SPO-RO0065A_00005_102: aggregation 'var' is not summarised"], problems);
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
            stations, unmatched);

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
