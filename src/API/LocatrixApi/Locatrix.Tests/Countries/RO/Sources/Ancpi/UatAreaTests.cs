using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Ancpi;

public class UatAreaTests
{
    private static readonly GeometryFactory Factory = new();

    /// <summary>
    /// The true area of a longitude/latitude cell on the GRS 1980 ellipsoid: a²/2 · Δλ · (q(φ2) − q(φ1)), with Snyder's
    /// authalic q (Map Projections: A Working Manual, eq. 3-12), computed here independently of the projection.
    /// </summary>
    private static double EllipsoidCellKm2(double lon1, double lon2, double lat1, double lat2)
    {
        const double a = 6378137.0;
        var f = 1 / 298.257222101;
        var e2 = f * (2 - f);
        var e = Math.Sqrt(e2);
        double Q(double latDegrees)
        {
            var s = Math.Sin(latDegrees * Math.PI / 180);
            return (1 - e2) * (s / (1 - e2 * s * s) - 1 / (2 * e) * Math.Log((1 - e * s) / (1 + e * s)));
        }

        return a * a / 2 * ((lon2 - lon1) * Math.PI / 180) * (Q(lat2) - Q(lat1)) / 1e6;
    }

    /// <summary>A lon/lat cell whose four edges have <paramref name="steps"/> vertices each (meridians and parallels).</summary>
    private static Polygon Cell(double lon1, double lon2, double lat1, double lat2, int steps)
    {
        var points = new List<Coordinate>();
        for (var i = 0; i < steps; i++)
        {
            points.Add(new Coordinate(lon1 + (lon2 - lon1) * i / steps, lat1));
        }

        for (var i = 0; i < steps; i++)
        {
            points.Add(new Coordinate(lon2, lat1 + (lat2 - lat1) * i / steps));
        }

        for (var i = 0; i < steps; i++)
        {
            points.Add(new Coordinate(lon2 - (lon2 - lon1) * i / steps, lat2));
        }

        for (var i = 0; i < steps; i++)
        {
            points.Add(new Coordinate(lon1, lat2 - (lat2 - lat1) * i / steps));
        }

        points.Add(points[0].Copy());
        return Factory.CreatePolygon([.. points]);
    }

    [Fact]
    public void Measures_a_longitude_latitude_cell_in_Romania_as_the_ellipsoid_area()
    {
        // 24–25°E, 45–46°N: about 8,700 km², the size of a county. The projection is equal-area, so the projected polygon
        // keeps the ellipsoid's area (only the chords between the densified vertices differ).
        var expected = EllipsoidCellKm2(24, 25, 45, 46);
        Assert.InRange(expected, 8_600, 8_800);
        Assert.Equal(expected, UatAreaBuilder.AreaKm2(Cell(24, 25, 45, 46, 2_000)), tolerance: 0.01);

        // A small cell far from the projection centre (Sulina, 29.65°E 45.15°N): 0.01° × 0.01°, about 0.87 km².
        Assert.Equal(EllipsoidCellKm2(29.65, 29.66, 45.15, 45.16), UatAreaBuilder.AreaKm2(Cell(29.65, 29.66, 45.15, 45.16, 50)), tolerance: 1e-6);
    }

    [Fact]
    public void Sums_counties_only_when_every_uat_has_an_area_and_the_country_only_when_every_county_has_one()
    {
        var geography = TestGeography.Create();
        var issues = new IssueLog();
        var complete = UatAreaBuilder.Observations(
            new Dictionary<string, double> { ["RO_1017"] = 103.12341, ["RO_1213"] = 132.5, ["RO_179132"] = 239.9 }, geography, "2026", issues);

        // Caraș-Severin has no UAT in the test geography: no county value, so no national value either.
        Assert.Equal(
            [("RO_1017", 103.1234), ("RO_1213", 132.5), ("RO_179132", 239.9), ("RO121", 235.6234), ("RO321", 239.9)],
            complete.Select(o => (o.GeoId, Math.Round(o.Value, 4))));
        Assert.All(complete, o => Assert.Equal("2026", o.Period));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.SourceMissingPeriod && i.Message.Contains("RO422", StringComparison.Ordinal));

        var missing = UatAreaBuilder.Observations(new Dictionary<string, double> { ["RO_1017"] = 103 }, geography, "2026", new IssueLog());
        Assert.DoesNotContain(missing, o => o.GeoId == "RO121");
    }

    [Fact]
    public void Reads_the_layers_data_edit_date()
    {
        // editingInfo of the ANCPI layer as served on 2026-12-04 (all three dates were the same).
        var json = Encoding.UTF8.GetBytes("""{"name":"AUAdministrativeUnitRomania","editingInfo":{"lastEditDate":1795008616593,"schemaLastEditDate":1795008616593,"dataLastEditDate":1795008616593}}""");
        Assert.Equal(new DateTimeOffset(2026, 11, 18, 13, 30, 16, 593, TimeSpan.Zero), UatAreaBuilder.DataLastEdited(json));
        Assert.Null(UatAreaBuilder.DataLastEdited(Encoding.UTF8.GetBytes("""{"name":"x"}""")));
    }
}
