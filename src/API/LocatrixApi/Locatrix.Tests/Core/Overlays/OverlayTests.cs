using System.Buffers.Binary;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;
using Locatrix.BusinessLogic.Sources.Usgs;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using Microsoft.Data.Sqlite;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.Tests.Core.Overlays;

public class OverlayTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static Polygon Box(double x0, double y0, double x1, double y1) =>
        Factory.CreatePolygon([new(x0, y0), new(x1, y0), new(x1, y1), new(x0, y1), new(x0, y0)]);

    /// <summary>GeoPackage blob: "GP", version 0, flags (little endian + envelope code), SRS id, envelope, WKB.</summary>
    private static byte[] GpkgBlob(Geometry geometry, int envelopeCode, bool empty = false)
    {
        var envelopeBytes = envelopeCode switch { 0 => 0, 1 => 32, 2 or 3 => 48, _ => 64 };
        var header = new byte[8 + envelopeBytes];
        header[0] = (byte)'G';
        header[1] = (byte)'P';
        header[3] = (byte)(1 | (envelopeCode << 1) | (empty ? 0b1_0000 : 0));
        BinaryPrimitives.WriteInt32LittleEndian(header.AsSpan(4), 4258);
        return [.. header, .. new WKBWriter().Write(geometry)];
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    public void Reads_geopackage_geometry_blobs_with_any_envelope(int envelopeCode)
    {
        var geometry = GeoPackageReader.ParseGeometry(GpkgBlob(Box(24, 45, 25, 46), envelopeCode));

        Assert.NotNull(geometry);
        Assert.Equal(1, geometry.Area, 9);
        Assert.Equal(4258, geometry.SRID);
    }

    [Fact]
    public void Reads_empty_geometries_as_null_and_rejects_other_blobs()
    {
        Assert.Null(GeoPackageReader.ParseGeometry(GpkgBlob(Box(0, 0, 1, 1), 0, empty: true)));
        Assert.Throws<InvalidDataException>(() => GeoPackageReader.ParseGeometry(new WKBWriter().Write(Box(0, 0, 1, 1))));
    }

    [Fact]
    public void Reads_the_feature_table_of_a_geopackage_and_fails_when_a_column_is_missing()
    {
        var path = Path.Combine(Path.GetTempPath(), $"lx-test-{Guid.NewGuid():N}.gpkg");
        try
        {
            using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
            {
                connection.Open();
                using var cmd = connection.CreateCommand();
                cmd.CommandText = """
                    CREATE TABLE gpkg_contents (table_name TEXT, data_type TEXT, last_change TEXT);
                    CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, srs_id INTEGER);
                    CREATE TABLE sites (fid INTEGER PRIMARY KEY, code TEXT, geom BLOB);
                    INSERT INTO gpkg_contents VALUES ('sites', 'features', '2025-02-06T07:22:24Z');
                    INSERT INTO gpkg_geometry_columns VALUES ('sites', 'geom', 4258);
                    INSERT INTO sites (code, geom) VALUES ('A', $a), ('B', NULL);
                    """;
                cmd.Parameters.AddWithValue("$a", GpkgBlob(Box(0, 0, 2, 1), 1));
                cmd.ExecuteNonQuery();
            }

            var table = GeoPackageReader.ReadFeatures(path, ["code"]);

            Assert.Equal("sites", table.Name);
            Assert.Equal(4258, table.SrsId);
            Assert.Equal("2025-02-06T07:22:24Z", table.LastChange);
            Assert.Equal(["A", "B"], table.Rows.Select(r => r.Attributes["code"]));
            Assert.Equal(2, table.Rows[0].Geometry!.Area, 9);
            Assert.Null(table.Rows[1].Geometry);
            Assert.Throws<InvalidDataException>(() => GeoPackageReader.ReadFeatures(path, ["code", "siteName"]));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task Reads_the_protected_areas_once_per_run_and_every_caller_still_records_the_requests_and_gets_the_issues()
    {
        // The overlay (ro-protected-areas) and the share dataset (ro-protected-area-share) each read the GeoPackage again.
        var path = Path.Combine(Path.GetTempPath(), $"lx-test-{Guid.NewGuid():N}.gpkg");
        try
        {
            using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
            {
                connection.Open();
                using var cmd = connection.CreateCommand();
                cmd.CommandText = """
                    CREATE TABLE gpkg_contents (table_name TEXT, data_type TEXT, last_change TEXT);
                    CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, srs_id INTEGER);
                    CREATE TABLE sites (fid INTEGER PRIMARY KEY, thematicIdentifier TEXT, siteName TEXT, designationScheme TEXT,
                                        designation TEXT, legalFoundationDate TEXT, geom BLOB);
                    INSERT INTO gpkg_contents VALUES ('sites', 'features', '2025-02-06T07:22:24Z');
                    INSERT INTO gpkg_geometry_columns VALUES ('sites', 'geom', 4258);
                    INSERT INTO sites (thematicIdentifier, siteName, designationScheme, designation, legalFoundationDate, geom) VALUES
                        ($code, 'Site A', 'natura2000', 'siteOfCommunityImportance', '1978-12-31T22:00:00Z', $a),
                        (NULL, 'No code', 'IUCN', 'nationalPark', NULL, $a);
                    """;
                cmd.Parameters.AddWithValue("$code", $"ROSCI{Guid.NewGuid():N}");
                cmd.Parameters.AddWithValue("$a", GpkgBlob(Box(24, 45, 25, 46), 1));
                cmd.ExecuteNonQuery();
            }

            using var raw = new LoggingRawStore();
            raw.Bodies["package_show"] = Encoding.UTF8.GetBytes("""
                {"success":true,"result":{"name":"arii-naturale-protejate-romania","title":"Arii","license_id":"CC-BY-4.0",
                 "metadata_modified":"2025-02-06T08:00:00","resources":[{"name":"gpkg","format":"GPKG","url":"https://data.gov.ro/arii.gpkg","last_modified":null}]}}
                """);
            raw.Bodies["arii.gpkg"] = await File.ReadAllBytesAsync(path, TestContext.Current.CancellationToken);
            var loads = ProtectedAreasSource.Loads;

            var calls = new List<(ProtectedSites Sites, int Rows, IReadOnlyList<BuildIssue> Issues, IReadOnlyList<string> Urls)>();
            for (var i = 0; i < 2; i++)
            {
                using var step = RawRequestLog.Begin();
                var issues = new IssueLog();
                var rows = 0;
                var sites = await ProtectedAreasSource.LoadAsync(raw, issues, n => rows = n, TestContext.Current.CancellationToken);
                calls.Add((sites, rows, issues.Issues, [.. step.Log.Requests.Select(r => r.Url)]));
            }

            Assert.Equal(loads + 1, ProtectedAreasSource.Loads);
            Assert.Single(calls[0].Sites.Sites);
            Assert.Contains(calls[0].Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("No code", StringComparison.Ordinal));
            Assert.All(calls, c =>
            {
                Assert.Same(calls[0].Sites, c.Sites);
                Assert.Equal(2, c.Rows);
                Assert.Equal(calls[0].Issues, c.Issues);
                Assert.Equal(["https://data.gov.ro/api/3/action/package_show?id=arii-naturale-protejate-romania", "https://data.gov.ro/arii.gpkg"], c.Urls);
            });
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Theory]
    [InlineData("natura2000", "siteOfCommunityImportance", "natura2000-habitats", "Natura 2000: site of community importance")]
    [InlineData("natura2000", "specialProtectionArea", "natura2000-birds", "Natura 2000: special protection area")]
    [InlineData("IUCN", "nationalPark", "national", "IUCN category: national park")]
    [InlineData("IUCN", "strictNatureReserve; naturalMonument", "national", "IUCN category: strict nature reserve; natural monument")]
    [InlineData("ramsar", "ramsar", "international", "Ramsar wetland")]
    [InlineData("UNESCOManAndBiosphereProgramme", "BiosphereReserve", "international", "UNESCO Man and the Biosphere: biosphere reserve")]
    [InlineData("emerald", "site", null, "emerald: site")]
    public void Groups_and_labels_protected_area_designations(string scheme, string designation, string? group, string label)
    {
        Assert.Equal(group, ProtectedAreasSource.GroupOf(scheme, designation));
        Assert.Equal(label, ProtectedAreasSource.DesignationLabel(scheme, designation));
    }

    [Theory]
    [InlineData("1978-12-31T22:00:00.000Z", "1979-01-01")] // local midnight in winter (UTC+2)
    [InlineData("1988-04-01T21:00:00.000Z", "1988-04-02")] // local midnight in summer (UTC+3)
    [InlineData("", null)]
    [InlineData("not a date", null)]
    public void Reads_designation_dates_as_local_calendar_dates(string value, string? expected) =>
        Assert.Equal(expected, ProtectedAreasSource.LocalDate(value));

    [Fact]
    public void Parses_usgs_events_and_skips_those_without_a_magnitude()
    {
        var json = """
            {"type":"FeatureCollection","features":[
              {"type":"Feature","id":"usp0000mtc","properties":{"mag":7.5,"place":"Vrancea","time":226351314000,"url":"https://earthquake.usgs.gov/earthquakes/eventpage/usp0000mtc","status":"reviewed","net":"us","magType":"mw","title":"M 7.5 - Romania"},"geometry":{"type":"Point","coordinates":[26.703,45.772,94.0]}},
              {"type":"Feature","id":"iscgem901696","properties":{"mag":7.74,"time":-919296000000,"net":"iscgem","magType":"mw","title":"M 7.7 - Romania"},"geometry":{"type":"Point","coordinates":[26.6,45.8,null]}},
              {"type":"Feature","id":"usx","properties":{"mag":null,"time":0,"net":"us"},"geometry":{"type":"Point","coordinates":[26,45,10]}}
            ]}
            """;

        var events = EarthquakesOverlayBuilder.Parse(Encoding.UTF8.GetBytes(json), out var total);

        Assert.Equal(3, total);
        Assert.Equal(["usp0000mtc", "iscgem901696"], events.Select(e => e.Id));
        Assert.Equal(new DateTimeOffset(1977, 3, 4, 19, 21, 54, TimeSpan.Zero), events[0].Time);
        Assert.Equal((26.703, 45.772, 94.0), (events[0].Longitude, events[0].Latitude, events[0].DepthKm!.Value));
        Assert.Equal("iscgem", events[1].Network);
        Assert.Null(events[1].DepthKm);
    }

    [Fact]
    public void Parses_anm_daily_csv_after_its_description_and_reads_trace_rain_as_zero()
    {
        var csv = """
            Acest set de date oferă date climatice zilnice
            r    - Cantitatea de precipitații (valoarea -1 indică o cantitate extrem de mică)
            wsi,an,luna,zi,ff,p,r,ta,tn,tx
            0-20000-0-15010,2025,1,1,3.8,1023.5,0.0,2.7,-3.1,7.8
            0-20000-0-15010,2025,1,2,4.7,1014.4,-1.0,6.2,1.2,11.8
            0-20000-0-15010,2025,1,3,,,,,,
            0-20000-0-99999,2025,1,4,1,1,1,1,1,1
            0-20000-0-15010,2025,2,30,1,1,1,1,1,1
            """;
        var foreign = 0;

        var days = WeatherStationsOverlayBuilder.ParseCsv(csv, "0-20000-0-15010", 2025, ref foreign).ToList();

        Assert.Equal(3, days.Count);
        Assert.Equal(2, foreign);
        Assert.Equal(0, days[1].Precipitation);
        Assert.Equal((2.7, -3.1, 7.8), (days[0].MeanTemp!.Value, days[0].MinTemp!.Value, days[0].MaxTemp!.Value));
        Assert.Null(days[2].MeanTemp);
        Assert.Throws<InvalidDataException>(() => WeatherStationsOverlayBuilder.ParseCsv("a,b\n1,2", "x", 2025, ref foreign));
    }

    [Fact]
    public void Publishes_yearly_climate_only_when_enough_days_were_measured()
    {
        var start = new DateOnly(2025, 1, 1);
        var full = Enumerable.Range(0, 365)
            .Select(i => new ClimateDay(start.AddDays(i), i % 2 == 0 ? 10 : 12, i == 40 ? -20 : 5, i == 200 ? 38.5 : 20, i % 10 == 0 ? 2.5 : 0))
            .ToList();

        var stats = WeatherStationsOverlayBuilder.Summarize(full, 2025);
        Assert.Equal((11.0, -20.0, 38.5, 92.5), (stats.MeanTemp!.Value, stats.MinTemp!.Value, stats.MaxTemp!.Value, stats.Precipitation!.Value));

        // 347 of 365 days (95 %) is enough for temperature; one day without precipitation removes the yearly total.
        var gaps = full.Select((d, i) => i < 18 ? d with { MeanTemp = null, MinTemp = null, MaxTemp = null } : d)
            .Select((d, i) => i == 300 ? d with { Precipitation = null } : d)
            .ToList();
        var partial = WeatherStationsOverlayBuilder.Summarize(gaps, 2025);
        Assert.NotNull(partial.MeanTemp);
        Assert.Equal(347, partial.TemperatureDays);
        Assert.Null(partial.Precipitation);

        var tooFew = WeatherStationsOverlayBuilder.Summarize(full.Skip(19).ToList(), 2025);
        Assert.Null(tooFew.MeanTemp);
        Assert.Null(tooFew.MinTemp);
        Assert.Null(tooFew.MaxTemp);
    }

    [Fact]
    public void Reads_air_quality_stations_with_their_current_pollutants_and_lat_lon_order()
    {
        var xml = XDocument.Parse("""
            <gml:FeatureCollection xmlns:aqd="http://dd.eionet.europa.eu/schemaset/id2011850eu-1.0" xmlns:ef="http://inspire.ec.europa.eu/schemas/ef/3.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:xlink="http://www.w3.org/1999/xlink">
              <gml:featureMember><aqd:AQD_Station gml:id="STA-RO0162A">
                <ef:name>MM-2</ef:name>
                <ef:geometry><gml:Point srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos srsDimension="2">47.651725 23.570508</gml:pos></gml:Point></ef:geometry>
                <ef:operationalActivityPeriod><ef:OperationalActivityPeriod><ef:activityTime><gml:TimePeriod>
                  <gml:beginPosition>2008-01-01T00:00:00+02:00</gml:beginPosition><gml:endPosition indeterminatePosition="unknown" />
                </gml:TimePeriod></ef:activityTime></ef:OperationalActivityPeriod></ef:operationalActivityPeriod>
                <aqd:natlStationCode>RO-MM-2</aqd:natlStationCode><aqd:municipality>BAIA MARE</aqd:municipality>
                <aqd:EUStationCode>RO0162A</aqd:EUStationCode>
                <aqd:areaClassification xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/areaclassification/urban" />
                <aqd:altitude>223.0</aqd:altitude>
              </aqd:AQD_Station></gml:featureMember>
              <gml:featureMember><aqd:AQD_Station gml:id="STA-RO0001A">
                <ef:name>XX-1</ef:name>
                <ef:geometry><gml:Point srsName="urn:ogc:def:crs:EPSG::4326"><gml:pos>45 25</gml:pos></gml:Point></ef:geometry>
                <ef:operationalActivityPeriod><ef:OperationalActivityPeriod><ef:activityTime><gml:TimePeriod>
                  <gml:beginPosition>2001-01-01T00:00:00+02:00</gml:beginPosition><gml:endPosition>2019-06-30T00:00:00+02:00</gml:endPosition>
                </gml:TimePeriod></ef:activityTime></ef:OperationalActivityPeriod></ef:operationalActivityPeriod>
              </aqd:AQD_Station></gml:featureMember>
              <gml:featureMember><aqd:AQD_SamplingPoint>
                <ef:observingCapability><ef:ObservingCapability><ef:observedProperty xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/pollutant/1" /></ef:ObservingCapability></ef:observingCapability>
                <ef:broader xlink:href="RO.ANPM.AQ/STA-RO0162A" />
                <ef:operationalActivityPeriod><ef:OperationalActivityPeriod><ef:activityTime><gml:TimePeriod><gml:beginPosition>2008-01-01</gml:beginPosition><gml:endPosition indeterminatePosition="unknown" /></gml:TimePeriod></ef:activityTime></ef:OperationalActivityPeriod></ef:operationalActivityPeriod>
                <aqd:relevantEmissions><aqd:RelevantEmissions><aqd:stationClassification xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/stationclassification/background" /></aqd:RelevantEmissions></aqd:relevantEmissions>
              </aqd:AQD_SamplingPoint></gml:featureMember>
              <gml:featureMember><aqd:AQD_SamplingPoint>
                <ef:observingCapability><ef:ObservingCapability><ef:observedProperty xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/pollutant/5" /></ef:ObservingCapability></ef:observingCapability>
                <ef:broader xlink:href="RO.ANPM.AQ/STA-RO0162A" />
                <ef:operationalActivityPeriod><ef:OperationalActivityPeriod><ef:activityTime><gml:TimePeriod><gml:beginPosition>2008-01-01</gml:beginPosition><gml:endPosition indeterminatePosition="unknown" /></gml:TimePeriod></ef:activityTime></ef:OperationalActivityPeriod></ef:operationalActivityPeriod>
                <aqd:relevantEmissions><aqd:RelevantEmissions><aqd:stationClassification xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/stationclassification/background" /></aqd:RelevantEmissions></aqd:relevantEmissions>
              </aqd:AQD_SamplingPoint></gml:featureMember>
              <gml:featureMember><aqd:AQD_SamplingPoint>
                <ef:observingCapability><ef:ObservingCapability><ef:observedProperty xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/pollutant/8" /></ef:ObservingCapability></ef:observingCapability>
                <ef:broader xlink:href="RO.ANPM.AQ/STA-RO0162A" />
                <ef:operationalActivityPeriod><ef:OperationalActivityPeriod><ef:activityTime><gml:TimePeriod><gml:beginPosition>2008-01-01</gml:beginPosition><gml:endPosition>2015-01-01</gml:endPosition></gml:TimePeriod></ef:activityTime></ef:OperationalActivityPeriod></ef:operationalActivityPeriod>
                <aqd:relevantEmissions><aqd:RelevantEmissions><aqd:stationClassification xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/stationclassification/traffic" /></aqd:RelevantEmissions></aqd:relevantEmissions>
              </aqd:AQD_SamplingPoint></gml:featureMember>
              <gml:featureMember><aqd:AQD_SamplingPoint>
                <ef:observingCapability><ef:ObservingCapability><ef:observedProperty xlink:href="http://dd.eionet.europa.eu/vocabulary/aq/pollutant/9999" /></ef:ObservingCapability></ef:observingCapability>
                <ef:broader xlink:href="RO.ANPM.AQ/STA-RO0162A" />
              </aqd:AQD_SamplingPoint></gml:featureMember>
            </gml:FeatureCollection>
            """);
        var unknown = new SortedSet<string>();

        var stations = AirQualityStationsOverlayBuilder.Parse(xml, unknown);

        var mm2 = Assert.Single(stations, s => s.Id == "STA-RO0162A");
        Assert.Equal((23.570508, 47.651725), (mm2.Longitude, mm2.Latitude));
        Assert.Equal(["PM10", "SO2", "pollutant 9999"], mm2.Pollutants);
        Assert.Equal("background", mm2.StationType);
        Assert.Equal(("urban", "2008-01-01", 223.0, false), (mm2.Area, mm2.Since, mm2.AltitudeM!.Value, mm2.Closed));
        Assert.Equal(["9999"], unknown);
        Assert.True(Assert.Single(stations, s => s.Id == "STA-RO0001A").Closed);
        Assert.Equal(2024, AirQualityStationsOverlayBuilder.YearOf("Metode de evaluare - anul 2024"));
        Assert.Null(AirQualityStationsOverlayBuilder.YearOf("dataflow-d.xml"));
    }

    private static OverlayBuildOutput Output(params OverlayFeature[] features) => new(
        new OverlayDraft("test-overlay", "Test", "", Categories.Environment, OverlayGeometry.Point, ["usgs-comcat"], "2025",
            [new OverlayProperty("magnitude", "Magnitude", OverlayPropertyKind.Number, Decimals: 1)],
            new OverlayStyle(SizeBy: "magnitude", SizeDomain: [2.5, 8]), ["https://example.org"],
            new DateTimeOffset(2026, 12, 2, 0, 0, 0, TimeSpan.Zero), null, [], 3),
        features);

    private static OverlayFeature Quake(string id, object? magnitude) =>
        new(id, $"M {magnitude}", Factory.CreatePoint(new Coordinate(26.123456, 45.654321)), new Dictionary<string, object?> { ["magnitude"] = magnitude });

    private static byte[] Write(OverlayBuildOutput output) =>
        OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(output.Overlay, ArtifactPublisher.Sources, new IssueLog()));

    [Fact]
    public void Writes_overlay_features_as_geojson_with_declared_properties_only()
    {
        using var doc = JsonDocument.Parse(Write(Output(Quake("a", 4.5), Quake("b", null))));
        var first = doc.RootElement.GetProperty("features")[0];

        Assert.Equal("a", first.GetProperty("id").GetString());
        Assert.Equal("M 4.5", first.GetProperty("properties").GetProperty("name").GetString());
        Assert.Equal(4.5, first.GetProperty("properties").GetProperty("magnitude").GetDouble());
        Assert.Equal("[26.123,45.654]", first.GetProperty("geometry").GetProperty("coordinates").GetRawText());
        Assert.Equal(JsonValueKind.Null, doc.RootElement.GetProperty("features")[1].GetProperty("properties").GetProperty("magnitude").ValueKind);

        var undeclared = Output(new OverlayFeature("c", "c", Factory.CreatePoint(new Coordinate(0, 0)), new Dictionary<string, object?> { ["depth"] = 1.0 }));
        Assert.Throws<InvalidOperationException>(() => Write(undeclared));
    }

    [Fact]
    public void Publishes_overlays_keeps_the_version_when_unchanged_and_marks_failures_stale()
    {
        var dir = Path.Combine(Path.GetTempPath(), $"lx-overlay-{Guid.NewGuid():N}");
        try
        {
            var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
            var geography = TestGeography.Create();
            var day1 = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

            var entry = publisher.PublishOverlay("test-overlay", Output(Quake("a", 4.5)), new IssueLog(), geography, null, day1)!;
            Assert.Equal(DatasetStatus.Published, entry.Status);
            Assert.Equal(("overlays/test-overlay/features.geojson", 1, "RO"), (entry.Path, entry.FeatureCount, entry.CountryCode));
            Assert.True(File.Exists(Path.Combine(dir, entry.Path)));

            var previous = new PublishedCatalog(1, day1, [], [], [], [entry]);
            var again = publisher.PublishOverlay("test-overlay", Output(Quake("a", 4.5)), new IssueLog(), geography, previous, day1.AddDays(1))!;
            Assert.Equal(entry.Version, again.Version);

            var failed = new IssueLog();
            failed.Error("build.failed", "boom");
            Assert.Equal(DatasetStatus.Stale, publisher.PublishOverlay("test-overlay", null, failed, geography, previous, day1)!.Status);
            Assert.Null(publisher.PublishOverlay("test-overlay", null, failed, geography, null, day1));

            // No features: stale (or nothing), with an error that says why.
            var empty = new IssueLog();
            Assert.Equal(DatasetStatus.Stale, publisher.PublishOverlay("test-overlay", Output(), empty, geography, previous, day1)!.Status);
            Assert.Contains(empty.Issues, i => i.Code == ArtifactPublisher.BuildEmpty && i.Severity == "error" && i.Message.Contains("previous version is kept"));
            empty = new IssueLog();
            Assert.Null(publisher.PublishOverlay("test-overlay", Output(), empty, geography, null, day1));
            Assert.Contains(empty.Issues, i => i.Code == ArtifactPublisher.BuildEmpty && i.Message.Contains("nothing was published"));
            Assert.Throws<InvalidDataException>(() =>
                publisher.PublishOverlay("test-overlay", Output(Quake("a", 1.0), Quake("a", 2.0)), new IssueLog(), geography, null, day1));
        }
        finally
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }

    [Fact]
    public void Measures_protected_share_counting_overlaps_once_and_sums_only_complete_counties()
    {
        var geography = TestGeography.Create();
        var uats = new Dictionary<string, Geometry>
        {
            ["RO_1017"] = Box(23.0, 46.0, 23.1, 46.1),
            ["RO_1213"] = Box(23.1, 46.0, 23.2, 46.1),
            ["RO_179132"] = Box(26.0, 44.4, 26.1, 44.5),
        };
        ProtectedSite Site(string code, string group, Geometry g) => new(code, code, "", "", group, null, g);
        var sites = new[]
        {
            Site("N1", "natura2000-habitats", Box(23.0, 46.0, 23.05, 46.1)), // west half of Alba Iulia
            Site("P1", "national", Box(23.0, 46.0, 23.05, 46.1)),            // the same area again: counted once
            Site("P2", "national", Box(23.15, 46.05, 23.3, 46.2)),           // a quarter of Aiud, partly outside it
        };

        var areas = ProtectedAreaShareBuilder.Compute(uats, sites);
        var issues = new IssueLog();
        var any = ProtectedAreaShareBuilder.Aggregate("protected_area_share", "2025", areas, a => a.Any, geography, issues)
            .ToDictionary(o => o.GeoId, o => o.Value);
        var natura = ProtectedAreaShareBuilder.Aggregate("natura2000_share", "2025", areas, a => a.Natura2000, geography, new IssueLog())
            .ToDictionary(o => o.GeoId, o => o.Value);

        Assert.Equal(50, any["RO_1017"], 6);
        Assert.Equal(25, any["RO_1213"], 6);
        Assert.Equal(0, any["RO_179132"], 6);
        Assert.Equal(37.5, any["RO121"], 3); // (50 + 25) / 2 for two UATs of (almost) equal area
        Assert.Equal(50, natura["RO_1017"], 6);
        Assert.Equal(0, natura["RO_1213"], 6);

        // Caraș-Severin has no UAT polygon in the fixture: no county value, so no national value either.
        Assert.False(any.ContainsKey("RO422"));
        Assert.False(any.ContainsKey("RO"));
        Assert.Contains(issues.Issues, i => i.Message.Contains("RO422", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("2025-02-06T07:22:24.216Z", "2025")]
    [InlineData(null, null)]
    [InlineData("n/a", null)]
    public void Takes_the_period_from_the_protected_area_layer_date(string? date, string? expected) =>
        Assert.Equal(expected, ProtectedAreaShareBuilder.PeriodOf(date));
}
