using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Geography;

public class UatBoundaryTests
{
    private static readonly GeometryFactory Factory = new();

    private static Polygon Square(double x, double y) => Factory.CreatePolygon(
    [
        new Coordinate(x, y), new Coordinate(x + 1, y), new Coordinate(x + 1, y + 1), new Coordinate(x, y + 1), new Coordinate(x, y),
    ]);

    [Fact]
    public void Merges_sector_polygons_into_their_uat_and_reports_unknown_and_missing_uats()
    {
        var issues = new IssueLog();
        var merged = UatBoundaryBuilder.MatchAndMerge(
        [
            ("1017", Square(0, 0)),
            ("179141", Square(10, 0)),
            ("179150", Square(11, 0)),
            ("777777", Square(20, 0)),
        ], TestGeography.Create(), issues);

        Assert.Equal(["RO_1017", "RO_179132"], merged.Keys.Order());
        Assert.Equal(2, merged["RO_179132"].Area, 6);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("777777"));
        // Aiud has no polygon: 1 of 3 UATs is more than 1 %, so the step fails rather than publishing a hole.
        Assert.Contains(issues.Issues, i => i.Severity == IssueSeverity.Error && i.Message.Contains("RO_1213"));
    }

    [Fact]
    public void Repairs_invalid_polygons_and_reports_them()
    {
        // A "bow tie": the ring crosses itself, which the coverage operations cannot handle.
        var bowTie = Factory.CreatePolygon(
        [
            new Coordinate(0, 0), new Coordinate(1, 1), new Coordinate(1, 0), new Coordinate(0, 1), new Coordinate(0, 0),
        ]);
        var issues = new IssueLog();
        var result = UatBoundaryBuilder.RepairInvalid([("1017", Square(5, 5)), ("1213", bowTie)], issues);

        Assert.All(result, f => Assert.True(f.Geometry.IsValid));
        var warning = Assert.Single(issues.Issues);
        Assert.Equal(IssueSeverity.Warning, warning.Severity);
        Assert.Contains("1213", warning.Message);
        Assert.DoesNotContain("1017", warning.Message);
    }

    [Fact]
    public void Reads_codes_and_polygons_from_a_feature_service_page_and_fails_on_service_errors()
    {
        var page = """
            {"type":"FeatureCollection","crs":{"type":"name","properties":{"name":"EPSG:4326"}},"features":[
              {"type":"Feature","id":1,"geometry":{"type":"Polygon","coordinates":[[[23.6,46.1],[23.7,46.1],[23.7,46.2],[23.6,46.1]]]},
               "properties":{"nationalCode":"1017"}}]}
            """u8.ToArray();
        var features = UatBoundaryBuilder.ParsePage(page).ToList();
        Assert.Equal("1017", Assert.Single(features).Code);
        Assert.IsType<Polygon>(features[0].Geometry);

        Assert.Throws<InvalidDataException>(() =>
            UatBoundaryBuilder.ParsePage("""{"error":{"code":400,"message":"Invalid query"}}"""u8.ToArray()).ToList());
        Assert.Equal(3186, UatBoundaryBuilder.ParseCount("""{"count":3186}"""u8.ToArray()));
    }

    [Fact]
    public async Task Parses_the_polygons_once_per_run_and_every_caller_still_records_the_requests_and_gets_the_issues()
    {
        // Steps that read the full-resolution polygons (boundaries-lau, UAT area, population grid, health distance, protected
        // share, OSM, flood, placing) each parsed them again: ~2–6 s and ~0.5 GB each.
        static string Square(string code, double x) => "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[" +
            string.Create(System.Globalization.CultureInfo.InvariantCulture, $"[{x},45],[{x + 1},45],[{x + 1},46],[{x},46],[{x},45]") +
            "]]},\"properties\":{\"nationalCode\":\"" + code + "\"}}";
        var page = Encoding.UTF8.GetBytes("{\"type\":\"FeatureCollection\",\"features\":[" +
            string.Join(",", Square("1017", 20), Square("1213", 22), Square("179141", 24), Square("179150", 25)) + "]}");
        using var raw = new LoggingRawStore();
        raw.Bodies["returnCountOnly=true"] = """{"count":4}"""u8.ToArray();
        raw.Bodies["f=geojson"] = page;
        using var uats = new UatBoundaryBuilder(raw);
        var geography = TestGeography.Create();
        var ct = TestContext.Current.CancellationToken;

        var calls = new List<(Dictionary<string, Geometry> Polygons, IReadOnlyList<BuildIssue> Issues, IReadOnlyList<RawRequest> Requests)>();
        for (var i = 0; i < 3; i++)
        {
            using var step = RawRequestLog.Begin();
            var issues = new IssueLog();
            var polygons = await uats.LoadAsync(geography, issues, ct);
            calls.Add((polygons, issues.Issues, step.Log.Requests));
        }

        Assert.Equal(1, uats.PolygonLoads);
        Assert.Equal(["RO_1017", "RO_1213", "RO_179132"], calls[0].Polygons.Keys.Order(StringComparer.Ordinal));
        Assert.Contains(calls[0].Issues, i => i.Code == "geo.merged");
        Assert.All(calls, c =>
        {
            // The same issues and the same source files in each step's own requests (its sources and fingerprint, ADR-0038).
            Assert.Equal(calls[0].Issues, c.Issues);
            Assert.Equal(calls[0].Requests.Select(r => (r.Url, r.File.Sha256)), c.Requests.Select(r => (r.Url, r.File.Sha256)));
            Assert.Equal(2, c.Requests.Count);
            Assert.Same(calls[0].Polygons["RO_1017"], c.Polygons["RO_1017"]);
        });

        // Each caller gets its own dictionary: one that lets its polygons go does not empty the next caller's.
        calls[1].Polygons.Clear();
        Assert.Equal(3, (await uats.LoadAsync(geography, new IssueLog(), ct)).Count);

        // A changed source file is parsed again.
        raw.Bodies["f=geojson"] = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(page).Replace("[20,45]", "[20.5,45]", StringComparison.Ordinal));
        await uats.LoadAsync(geography, new IssueLog(), ct);
        Assert.Equal(2, uats.PolygonLoads);
    }
}
