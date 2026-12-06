using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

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
        Assert.Equal(expected, SchoolYear.Of(name));
}
