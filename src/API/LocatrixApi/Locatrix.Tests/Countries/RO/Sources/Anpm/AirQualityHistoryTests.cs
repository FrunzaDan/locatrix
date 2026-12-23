using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Anpm;

/// <summary>The annual means of earlier years (ADR-0108), from files shaped like ANPM's dataflows D and E1a.</summary>
public sealed class AirQualityHistoryTests : IDisposable
{
    private readonly LoggingRawStore _raw = new();
    private readonly IssueLog _issues = new();

    public void Dispose() => _raw.Dispose();

    [Fact]
    public async Task Publishes_a_mean_only_for_a_station_that_measured_90_percent_of_the_year()
    {
        Year(2023, [("STA-1", "46.77 23.58"), ("STA-2", "45.80 24.15")],
            Series("STA-1", "6001", 2023, 365, "15.12345"), Series("STA-1", "5", 2023, 365, "19.8"), Series("STA-2", "6001", 2023, 300, "9"));

        var history = await LoadAsync([2023], Open("STA-1", 46.77, 23.58), Open("STA-2", 45.80, 24.15));

        // Four decimals: the page rounds once, from the value itself.
        Assert.Equal(15.1235, history.MeanOf("STA-1", AirQualityMeasurements.Pm25, 2023));
        Assert.Equal(19.8, history.MeanOf("STA-1", AirQualityMeasurements.Pm10, 2023));
        Assert.Null(history.MeanOf("STA-1", AirQualityMeasurements.No2, 2023));
        Assert.Null(history.MeanOf("STA-2", AirQualityMeasurements.Pm25, 2023));
        Assert.Contains(_issues.Issues, i => i.Code == "value.capture"
            && i.Message.StartsWith("2023: 3 PM10/PM2.5/NO2 series read; 1 have valid values on less than 90 %", StringComparison.Ordinal));
        Assert.False(_issues.HasWarnings);
    }

    [Fact]
    public async Task Names_one_property_per_pollutant_and_year_latest_first()
    {
        Year(2023, [("STA-1", "46.77 23.58")], Series("STA-1", "6001", 2023, 365, "15"), Series("STA-1", "5", 2023, 365, "20"));
        Year(2022, [("STA-1", "46.77 23.58")], Series("STA-1", "6001", 2022, 365, "12"));

        var history = await LoadAsync([2023, 2022], Open("STA-1", 46.77, 23.58));

        Assert.Equal(["pm10Mean2023", "pm25Mean2023", "pm25Mean2022"], history.Properties.Select(p => p.Property.Id));
        var pm25 = history.Properties[1].Property;
        Assert.Equal(("PM2.5 annual mean in 2023", "µg/m³", 1, "PM2.5 2023"), (pm25.Name, pm25.Unit, pm25.Decimals, pm25.Group));
        Assert.Equal(AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.Pm25), pm25.Bands);
        Assert.Contains("from 2022 to 2023", history.Note, StringComparison.Ordinal);
        Assert.Equal(4, history.Urls.Count);
    }

    /// <summary>EM-1 stood 210 km away until 2023: its older values are another place's air.</summary>
    [Fact]
    public async Task Leaves_out_a_year_in_which_the_station_stood_elsewhere_and_reports_it()
    {
        Year(2023, [("STA-1", "47.00 25.50"), ("STA-2", "45.805 24.15")],
            Series("STA-1", "6001", 2023, 365, "8"), Series("STA-2", "6001", 2023, 365, "11"));

        // STA-2's position differs by about 0.6 km: rounding between two reports, not a move.
        var history = await LoadAsync([2023], Open("STA-1", 45.43, 25.27), Open("STA-2", 45.80, 24.15));

        Assert.Null(history.MeanOf("STA-1", AirQualityMeasurements.Pm25, 2023));
        Assert.Equal(11, history.MeanOf("STA-2", AirQualityMeasurements.Pm25, 2023));
        var moved = Assert.Single(_issues.Issues, i => i.Message.Contains("stood elsewhere than now", StringComparison.Ordinal));
        Assert.Equal("warning", moved.Severity);
        Assert.Contains("2023: 1 stations", moved.Message, StringComparison.Ordinal);
        Assert.Contains("STA-1 (175.", moved.Message, StringComparison.Ordinal);
    }

    /// <summary>DB-1 was STA-RO0139A until 2021 and is STA-RO0253A since 2022: one station, at the same place.</summary>
    [Fact]
    public async Task Reads_a_station_registered_again_under_a_new_code_as_the_same_station()
    {
        // An old station with the name of an open one, but 100 km away, is another station.
        Year(2021, [("STA-OLD", "44.93 25.46"), ("STA-AWAY", "45.80 24.15")],
            [("STA-OLD", "DB-1"), ("STA-AWAY", "SB-1")],
            Series("STA-OLD", "8", 2021, 365, "23"), Series("STA-AWAY", "8", 2021, 365, "40"));

        var history = await LoadAsync([2021],
            Open("STA-NEW", 44.93, 25.46) with { Name = "DB-1" }, Open("STA-SB", 46.70, 24.15) with { Name = "SB-1" });

        Assert.Equal(23, history.MeanOf("STA-NEW", AirQualityMeasurements.No2, 2021));
        Assert.Null(history.MeanOf("STA-SB", AirQualityMeasurements.No2, 2021));
        Assert.Contains(_issues.Issues, i => i.Code == "source.station-renewed" && i.Message.Contains("DB-1 (STA-OLD, now STA-NEW)", StringComparison.Ordinal));
        Assert.Contains(_issues.Issues, i => i.Message.Contains("1 stations with measurements are closed now", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Reports_a_year_without_measurements_and_a_closed_station_and_publishes_neither()
    {
        Year(2023, [("STA-1", "46.77 23.58"), ("STA-9", "44.40 26.10")], Series("STA-9", "6001", 2023, 365, "20"));

        var history = await LoadAsync([2023, 2021], Open("STA-1", 46.77, 23.58));

        Assert.Empty(history.Properties);
        Assert.Null(history.Note);
        Assert.Null(history.MeanOf("STA-9", AirQualityMeasurements.Pm25, 2023));
        Assert.Contains(_issues.Issues, i => i.Message.Contains("1 stations with measurements are closed now", StringComparison.Ordinal));
        Assert.Contains(_issues.Issues, i => i.Severity == "warning"
            && i.Message.StartsWith("No validated measurements (dataflow E1a) for 2021", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Leaves_out_a_series_in_another_unit_or_of_an_unlisted_sampling_point_and_reports_both()
    {
        Year(2023, [("STA-1", "46.77 23.58")],
            Series("STA-1", "6001", 2023, 365, "0.015", unit: "mg.m-3"), Series("STA-7", "5", 2023, 365, "20"));

        var history = await LoadAsync([2023], Open("STA-1", 46.77, 23.58));

        Assert.Empty(history.Properties);
        var warning = Assert.Single(_issues.Issues, i => i.Severity == "warning");
        Assert.Contains("SPO-STA-1_6001: unit 'mg.m-3'", warning.Message, StringComparison.Ordinal);
        Assert.Contains("SPO-STA-7_5: not in the station list of 2023", warning.Message, StringComparison.Ordinal);
    }

    private readonly List<int> _measuredYears = [];

    /// <summary>One year's two files: the station list (D) and its measurements (E1a).</summary>
    private void Year(int year, (string Id, string Position)[] stations, params string[] series) => Year(year, stations, [], series);

    private void Year(int year, (string Id, string Position)[] stations, (string Id, string Name)[] names, params string[] series)
    {
        const string ns = AirQualityMeasurementsTests.Namespaces
            + " xmlns:aqd=\"http://dd.eionet.europa.eu/schemaset/id2011850eu-1.0\" xmlns:ef=\"http://inspire.ec.europa.eu/schemas/ef/3.0\"";
        var listed = string.Concat(stations.Select(s =>
            $"""<aqd:AQD_Station gml:id="{s.Id}"><ef:name>{names.FirstOrDefault(n => n.Id == s.Id).Name ?? s.Id}</ef:name><ef:geometry><gml:Point srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos>{s.Position}</gml:pos></gml:Point></ef:geometry></aqd:AQD_Station>"""
            + string.Concat(AirQualityHistory.Pollutants.Select(p => p.Code).Select(p =>
                $"""<aqd:AQD_SamplingPoint gml:id="SPO-{s.Id}_{p}"><ef:broader xlink:href="RO.ANPM.AQ/{s.Id}" /></aqd:AQD_SamplingPoint>"""))));
        _raw.Bodies[$"stations-{year}.xml"] = Encoding.UTF8.GetBytes($"<gml:FeatureCollection {ns}>{listed}</gml:FeatureCollection>");
        _raw.Bodies[$"measured-{year}.xml"] = Encoding.UTF8.GetBytes($"<gml:FeatureCollection {ns}>{string.Concat(series)}</gml:FeatureCollection>");
        _measuredYears.Add(year);
    }

    /// <summary>A daily series with the same value on the year's first <paramref name="days"/> days.</summary>
    private static string Series(string station, string pollutant, int year, int days, string value, string unit = "ug.m-3") =>
        AirQualityMeasurementsTests.Observation($"SPO-{station}_{pollutant}", pollutant, "day", $"{year}-01-01T00:00:00+02:00", $"{year + 1}-01-01T00:00:00+02:00",
            string.Join("@@", Enumerable.Range(0, days).Select(d => AirQualityMeasurementsTests.Day(new DateTime(year, 1, 1).AddDays(d), "1", value))), unit: unit);

    private static AirQualityStation Open(string id, double latitude, double longitude) =>
        new(id, id, null, null, null, null, null, [], null, null, longitude, latitude, Closed: false);

    private async Task<AirQualityHistory> LoadAsync(int[] years, params AirQualityStation[] open)
    {
        var resources = string.Join(",", _measuredYears.Select(y =>
            string.Create(CultureInfo.InvariantCulture, $$"""{"name":"Date validate anul {{y}}","format":"XML","url":"https://example.org/measured-{{y}}.xml"}""")));
        _raw.Bodies["package_show"] = Encoding.UTF8.GetBytes("{\"success\":true,\"result\":{\"name\":\"p\",\"title\":\"P\",\"resources\":[" + resources + "]}}");
        var context = new OverlayContext(_raw, TestGeography.Create(), _issues, null, DateTimeOffset.UnixEpoch);
        return await AirQualityHistory.LoadAsync(
            context, [.. years.Select(y => (new CkanResource($"anul {y}", "XML", $"https://example.org/stations-{y}.xml", null), y))], open, TestContext.Current.CancellationToken);
    }
}
