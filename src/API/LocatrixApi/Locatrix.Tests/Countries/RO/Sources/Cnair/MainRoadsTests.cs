using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnair;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using Microsoft.Data.Sqlite;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Cnair;

/// <summary>
/// The main roads of the noise maps on three real rows of MMAP's GeoPackage (DN2, A1, DJ592; copied unchanged into a
/// small GeoPackage): reading, the EPSG:3035 conversion, the reported defects and the overlay.
/// </summary>
public class MainRoadsTests
{
    private static string Fixture => Path.Combine(AppContext.BaseDirectory, "Fixtures", "cnair-main-roads-sample.gpkg");

    private const string PackageJson = """
        {"success":true,"result":{"name":"drumurile-principale","title":"Drumurile principale","license_id":"CC-BY-4.0",
         "metadata_modified":"2026-03-24T13:19:09","resources":[{"name":"MajorRoadSource299_outsideagg.gpkg","format":"gpkg",
         "url":"https://data.gov.ro/dataset/x/resource/y/download/majorroadsource299_outsideagg.gpkg","last_modified":"2025-02-05T14:43:11"}]}}
        """;

    [Fact]
    public void Reads_real_sections_with_their_attributes_in_wgs84()
    {
        var issues = new IssueLog();
        var (sections, rows, lastChange, version) = MainRoadsSource.Read(Fixture, issues, "test");

        Assert.Equal(3, rows);
        Assert.Equal("2024-04-12T11:06:21.041Z", lastChange);
        Assert.Equal("2024", version);
        Assert.Equal(["RD_RO_00_46", "RD_RO_00_261", "RD_RO_00_297"], sections.Select(s => s.Id));
        var dn2 = sections[0];
        Assert.Equal(("DN2", "DN2 / km 104.828 - km 106.79", "E85", 6080170L, 1962L), (dn2.Code, dn2.Name, dn2.EuroRoute, dn2.VehiclesPerYear, dn2.LengthMetres));
        var dj = sections[2];
        Assert.Equal(("DJ592", null, 5840000L, 11700L), (dj.Code, dj.EuroRoute, dj.VehiclesPerYear, dj.LengthMetres));
        Assert.Empty(issues.Issues);

        // Every vertex lies in Romania; DJ592 (km 5.1 to 16.8) runs east of Timișoara.
        Assert.All(sections, s => Assert.All(s.Geometry.Coordinates, c =>
        {
            Assert.InRange(c.X, 20.2, 29.8);
            Assert.InRange(c.Y, 43.6, 48.3);
        }));
        Assert.InRange(dj.Geometry.Centroid.X, 21.2, 21.6);
        Assert.InRange(dj.Geometry.Centroid.Y, 45.6, 45.8);
        Assert.Equal(4326, dj.Geometry.SRID);

        // The drawn lines are within 10 % of the stated lengths (DJ592 is drawn 8 % longer).
        Assert.All(sections, s => Assert.InRange(s.MappedMetres / s.LengthMetres!.Value, 0.9, 1.1));
    }

    [Fact]
    public void Converts_epsg_3035_back_to_the_longitude_and_latitude_it_came_from()
    {
        var (e, n) = Laea3035.Forward(26.1, 44.43);
        var line = new GeometryFactory(new PrecisionModel(), 3035).CreateLineString([new(e, n), new(e + 1000, n)]);

        var wgs = MainRoadsSource.ToWgs84(line);

        Assert.Equal(26.1, wgs.StartPoint.X, 1e-7); // about 1 cm
        Assert.Equal(44.43, wgs.StartPoint.Y, 1e-7);
    }

    [Theory]
    [InlineData("DN2 / km 147.87 - km 152.43", 4560d)]
    [InlineData("DJ200B / Km 3 - Km 6.200", 3200d)]
    [InlineData("A1 / km 309.235 - km 312.246", 3011d)]
    [InlineData("DJ592", null)]
    public void Reads_the_length_of_a_section_from_its_kilometre_range(string name, double? metres)
    {
        var length = MainRoadsSource.KmRangeMetres(name);
        Assert.Equal(metres is null, length is null);
        Assert.Equal(metres ?? 0, length ?? 0, 1e-6);
    }

    [Theory]
    [InlineData("A1", "motorway")]
    [InlineData("A11", "motorway")]
    [InlineData("DN1", "national")]
    [InlineData("DN28A", "national")]
    [InlineData("DJ200B", "county")]
    [InlineData("VO_ALBA", "other")]
    [InlineData("CB", "other")]
    [InlineData("CORA", "other")]
    [InlineData("C65F", "other")]
    public void Reads_the_road_category_from_the_road_number(string code, string category) =>
        Assert.Equal(category, MainRoadsSource.Category(code));

    [Fact]
    public void Reports_rows_without_a_line_or_traffic_and_lengths_far_from_the_drawn_line()
    {
        var path = Path.Combine(Path.GetTempPath(), $"lx-test-{Guid.NewGuid():N}.gpkg");
        try
        {
            File.Copy(Fixture, path);
            using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
            {
                connection.Open();
                using var cmd = connection.CreateCommand();
                cmd.CommandText = """
                    UPDATE MajorRoadSource SET centrelineGeometry = NULL WHERE roadId_identifier = 'RD_RO_00_46';
                    UPDATE MajorRoadSource SET annualTrafficFlow = NULL, roadName_localName = 'A1 / km 500 - km 520', length = 20000
                        WHERE roadId_identifier = 'RD_RO_00_261';
                    UPDATE MajorRoadSource SET length = 117000 WHERE roadId_identifier = 'RD_RO_00_297';
                    """;
                cmd.ExecuteNonQuery();
            }

            var issues = new IssueLog();
            var (sections, rows, _, _) = MainRoadsSource.Read(path, issues, "test");

            Assert.Equal(3, rows);
            Assert.Equal(["RD_RO_00_261", "RD_RO_00_297"], sections.Select(s => s.Id));
            Assert.Null(sections[0].VehiclesPerYear);
            Assert.Contains(issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("RD_RO_00_46", StringComparison.Ordinal));
            Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("traffic", StringComparison.Ordinal) && i.Message.Contains("RD_RO_00_261", StringComparison.Ordinal));

            // A1: its line is 1.9 km, but its kilometre range confirms the stated 20 km: kept and reported.
            Assert.Equal(20000L, sections[0].LengthMetres);
            Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("RD_RO_00_261 (A1: 20000 m stated", StringComparison.Ordinal));

            // DJ592: a decimal slip like the source's own (117,000 m for km 5.1 to 16.8): left out and reported.
            Assert.Null(sections[1].LengthMetres);
            Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("left out", StringComparison.Ordinal)
                                                && i.Message.Contains("RD_RO_00_297 (DJ592 / km 5.100 - km 16.800: 117000 m stated", StringComparison.Ordinal));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public async Task Builds_the_line_overlay_with_the_published_attributes_and_the_daily_average()
    {
        using var raw = new LoggingRawStore();
        raw.Bodies["package_show"] = Encoding.UTF8.GetBytes(PackageJson);
        raw.Bodies[".gpkg"] = await File.ReadAllBytesAsync(Fixture, TestContext.Current.CancellationToken);
        var issues = new IssueLog();
        var context = new OverlayContext(raw, TestGeography.Create(), issues, [20.2, 43.6, 29.8, 48.3], DateTimeOffset.UnixEpoch);

        var output = await new MainRoadsOverlayBuilder().BuildAsync(context, TestContext.Current.CancellationToken);

        Assert.Equal(3, context.RowsRead);
        Assert.Equal("ro-cnair-main-roads", output.Overlay.Id);
        Assert.Equal(["cnair-main-roads"], output.Overlay.SourceIds);
        Assert.Equal("2024-04-12T11:06:21.041Z", output.Overlay.SourceUpdatedAt);
        // Quietest first, so the busiest are drawn on top.
        Assert.Equal(["RD_RO_00_261", "RD_RO_00_297", "RD_RO_00_46"], output.Features.Select(f => f.Id));
        var dn2 = output.Features[2];
        Assert.Equal("DN2 / km 104.828 - km 106.79", dn2.Name);
        Assert.Equal("national", dn2.Properties["category"]);
        Assert.Equal(6080170L, dn2.Properties["vehiclesPerYear"]);
        Assert.Equal(16658L, dn2.Properties["vehiclesPerDay"]); // 6,080,170 / 365 = 16,658.0
        Assert.Equal(1.96, dn2.Properties["lengthKm"]);
        Assert.Equal("motorway", output.Features[0].Properties["category"]);
        Assert.Equal([8000d, 17000d], output.Overlay.Style.SizeDomain!);
        Assert.IsType<LineString>(dn2.Geometry);
        Assert.DoesNotContain(issues.Issues, i => i.Severity != IssueSeverity.Info);
    }

    [Fact]
    public async Task Refuses_a_package_whose_licence_changed()
    {
        using var raw = new LoggingRawStore();
        raw.Bodies["package_show"] = Encoding.UTF8.GetBytes(PackageJson.Replace("CC-BY-4.0", "other-closed", StringComparison.Ordinal));
        var context = new OverlayContext(raw, TestGeography.Create(), new IssueLog(), null, DateTimeOffset.UnixEpoch);

        await Assert.ThrowsAsync<InvalidDataException>(() => new MainRoadsOverlayBuilder().BuildAsync(context, TestContext.Current.CancellationToken));
    }
}
