using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Datasets;

public class LocalityToUatTests
{
    private readonly GeographyReference _geography = TestGeography.Create();

    [Theory]
    [InlineData("1017", "RO_1017")] // the UAT itself
    [InlineData("1035", "RO_1017")] // a village of Alba Iulia
    [InlineData("1222", "RO_1213")] // the town locality of Aiud
    [InlineData("179141", "RO_179132")] // Bucharest sector 1
    public void Maps_a_siruta_code_to_its_uat(string siruta, string expected) =>
        Assert.Equal(expected, _geography.MunicipalityOf(siruta)?.Id);

    [Fact]
    public void Returns_null_for_unknown_codes_and_for_county_codes()
    {
        Assert.Null(_geography.MunicipalityOf("999999"));
        Assert.Null(_geography.MunicipalityOf("10")); // county Alba
    }
}

public class XlsxReaderTests
{
    [Fact]
    public void Reads_shared_inline_and_numeric_cells_and_keeps_column_positions()
    {
        var xlsx = Workbook("""
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Cod SIRUTA</t></is></c></row>
            <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42.5</v></c><c r="C2"><v>1160</v></c></row>
            """, ["Școala", "Grădinița <b>"]);

        var rows = XlsxReader.ReadFirstSheet(xlsx);

        Assert.Equal(["Școala", "", "Cod SIRUTA"], rows[0]);
        Assert.Equal(["Grădinița <b>", "42.5", "1160"], rows[1]);
    }

    [Theory]
    [InlineData("A1", 0)]
    [InlineData("Z9", 25)]
    [InlineData("AA10", 26)]
    public void Converts_cell_references_to_column_indexes(string reference, int expected) =>
        Assert.Equal(expected, XlsxReader.ColumnIndex(reference));

    /// <summary>A minimal but complete .xlsx package (workbook, relationships, shared strings, one sheet).</summary>
    internal static byte[] Workbook(string sheetRows, string[] sharedStrings)
    {
        const string ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            void Add(string path, string xml)
            {
                using var writer = new StreamWriter(zip.CreateEntry(path).Open(), new UTF8Encoding(false));
                writer.Write(xml);
            }

            Add("xl/workbook.xml", $"""<workbook xmlns="{ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Retea" sheetId="1" r:id="rId1"/></sheets></workbook>""");
            Add("xl/_rels/workbook.xml.rels", """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/data.xml"/></Relationships>""");
            var items = string.Concat(sharedStrings.Select(s => $"<si><t>{System.Security.SecurityElement.Escape(s)}</t></si>"));
            Add("xl/sharedStrings.xml", $"""<sst xmlns="{ns}">{items}</sst>""");
            Add("xl/worksheets/data.xml", $"""<worksheet xmlns="{ns}"><sheetData>{sheetRows}</sheetData></worksheet>""");
        }

        return buffer.ToArray();
    }
}

public class SchoolNetworkTests
{
    // Header as in the 2025-2026 workbook (verified), preceded by a "generated at" line.
    private static readonly string[] Header =
    [
        "An", "Judet PJ", "Cod SIRUTA unitate", "Cod SIIIR unitate", "Tip unitate", "Statut unitate", "Forma proprietate",
    ];

    private static string[] Row(string siruta, string id, string type, string status, string owner) =>
        ["2025-2026", "AB", siruta, id, type, status, owner];

    private static IReadOnlyList<string[]> Sheet() =>
    [
        ["Generat la data: 08/10/2025 14:26"],
        Header,
        Row("1026", "0161100001", "Unitate de învățământ", "PJ", "Publică de interes naţional şi local"),
        Row("1035", "0161100002", "Unitate de învățământ", "AR", "Publică de interes naţional şi local"),
        Row("1222", "0161100003", "Unitate de învățământ", "PJ", "Privată"),
        Row("179141", "0161100004", "Unitate de învățământ", "PJ", "Privată"),
        Row("1026", "0161100005", "Clubul copiilor", "PJ", "Publică de interes naţional şi local"),
        Row("888888", "0161100006", "Unitate de învățământ", "PJ", "Publică de interes naţional şi local"),
        Row("1026", "0161100001", "Unitate de învățământ", "PJ", "Publică de interes naţional şi local"),
    ];

    [Fact]
    public void Finds_the_header_row_and_reports_duplicate_units()
    {
        var issues = new IssueLog();
        var units = SchoolNetworkBuilder.ParseUnits(Sheet(), issues);

        Assert.Equal(6, units.Count);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.DuplicateObservation && i.Message.Contains("0161100001"));
    }

    [Fact]
    public void Counts_education_units_per_uat_with_zeros_and_reports_unmatched_codes()
    {
        var issues = new IssueLog();
        var units = SchoolNetworkBuilder.ParseUnits(Sheet(), issues);
        var observations = SchoolNetworkBuilder.Count(units, TestGeography.Create(), issues);

        double Value(string indicator, string geo) =>
            observations.Single(o => o.IndicatorId == indicator && o.GeoId == geo && o.Period == "2025-2026").Value;

        Assert.Equal(2, Value("education_units", "RO_1017")); // the club is not counted
        Assert.Equal(1, Value("education_units_legal_entities", "RO_1017"));
        Assert.Equal(0, Value("education_units_private", "RO_1017"));
        Assert.Equal(1, Value("education_units_private", "RO_1213"));
        Assert.Equal(1, Value("education_units", "RO_179132")); // sector 1 → Bucharest
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("888888"));
    }

    [Theory]
    [InlineData("retea-scolara-2025-2026", "2025-2026")]
    [InlineData("Rețea școlară 2024_2025", "2024-2025")]
    [InlineData("2023_024_retea_scolara", null)]
    [InlineData("retea-scolara", null)]
    public void Reads_the_school_year_from_package_names(string name, string? expected) =>
        Assert.Equal(expected, SchoolNetworkBuilder.SchoolYearOf(name));
}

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
}
