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

    // Real rows of the 2025-2026 workbook (read 2026-12-11; telephone, fax and e-mail columns cut): Aiud (SIRUTA 1222)
    // and Alba Iulia (1026), with an attached kindergarten ("AR"), a private post-secondary school and a club.
    private const string Network2025 = """
        Generat la data: 08/10/2025 14:26
        An|Judet PJ|Denumire PJ|Localitate unitate|Cod SIRUTA unitate|Cod SIIIR unitate|Denumire lunga unitate|Tip unitate|Statut unitate|Forma proprietate|Strada|Numar
        2025-2026|AB|COLEGIUL NAȚIONAL "BETHLEN GABOR" AIUD|AIUD|1222|0161103328|COLEGIUL NAȚIONAL "BETHLEN GABOR" AIUD|Unitate de învățământ|PJ|Publică de interes naţional şi local|BETHLEN GABOR | 1
        2025-2026|AB|COLEGIUL NAȚIONAL "BETHLEN GABOR" AIUD|AIUD|1222|0162101923|GRĂDINIȚA CU PROGRAM PRELUNGIT NR. 4 AIUD|Unitate de învățământ|AR|Publică de interes naţional şi local|CUZA VODĂ|38
        2025-2026|AB|ȘCOALA POSTLICEALĂ ”MED-FARM SPERANȚA” AIUD|AIUD|1222|0161205934|ȘCOALA POSTLICEALĂ ”MED-FARM SPERANȚA” AIUD|Unitate de învățământ|PJ|Privată|ECATERINA VARGA|41
        2025-2026|AB|PALATUL COPIILOR ALBA IULIA|AIUD|1222|0152102001|CLUBUL COPIILOR AIUD|Clubul copiilor|AR|Publică de interes naţional şi local|Ecaterina Varga|31
        2025-2026|AB|LICEUL TEORETIC "SFÂNTUL IOSIF" ALBA IULIA|ALBA IULIA|1026|0161202397|LICEUL TEORETIC "SFÂNTUL IOSIF" ALBA IULIA|Unitate de învățământ|PJ|Privată|FERDINAND I| 19
        2025-2026|AB|GRĂDINIȚA CU PROGRAM PRELUNGIT NR. 13 ALBA IULIA|ALBA IULIA|1026|0162102119|GRĂDINIȚA CU PROGRAM PRELUNGIT NR. 10 ALBA IULIA|Unitate de învățământ|AR|Publică de interes naţional şi local|Gheorghe Șincai|21A
        2025-2026|AB|X|X|888888|0161100006|ȘCOALA X|Unitate de învățământ|PJ|Publică de interes naţional şi local||
        """;

    [Fact]
    public void Lists_the_units_behind_every_count_and_they_add_up_to_it()
    {
        var issues = new IssueLog();
        var geography = TestGeography.Create();
        var units = SchoolNetworkBuilder.ParseUnits(Tests.Sources.Ckan.CountyFixtures.Rows(Network2025), issues);
        var observations = SchoolNetworkBuilder.Count(units, geography, issues);

        var items = SchoolNetworkBuilder.Items(units, geography);

        IReadOnlyList<Locatrix.Domain.Items.CountedItem> List(string indicator, string uat) =>
            items.Single(e => e.Indicator == indicator && e.Place == uat && e.Period == "2025-2026").Items;
        var aiud = List("education_units", "RO_1213");
        Assert.Equal(3, aiud.Count); // the club is not counted, so not listed
        Assert.Equal(["0161103328", "0162101923", "0161205934"], aiud.Select(i => i.Ref));
        var kindergarten = aiud[1];
        Assert.Equal("GRĂDINIȚA CU PROGRAM PRELUNGIT NR. 4 AIUD", kindergarten.Name);
        Assert.Equal("COLEGIUL NAȚIONAL \"BETHLEN GABOR\" AIUD", kindergarten.Fields!["operator"]);
        Assert.Equal("attached structure", kindergarten.Fields["status"]);
        Assert.Equal("AIUD", kindergarten.Fields["locality"]);
        Assert.Equal("CUZA VODĂ 38", kindergarten.Fields["address"]);
        Assert.False(aiud[0].Fields!.ContainsKey("operator")); // a legal entity is its own
        Assert.Equal("BETHLEN GABOR 1", aiud[0].Fields!["address"]);
        Assert.Equal("ȘCOALA POSTLICEALĂ ”MED-FARM SPERANȚA” AIUD", Assert.Single(List("education_units_private", "RO_1213")).Name);
        Assert.Equal(2, List("education_units_legal_entities", "RO_1213").Count);
        Assert.Equal(2, List("education_units", "RO_1017").Count);
        Assert.DoesNotContain(items, e => e.Items.Any(i => i.Ref == "0161100006")); // in no UAT: counted nowhere, listed nowhere

        foreach (var entry in items)
        {
            Assert.Equal(observations.Single(o => o.IndicatorId == entry.Indicator && o.GeoId == entry.Place && o.Period == entry.Period).Value, entry.Items.Count);
        }

        Assert.Equal(observations.Where(o => o.Value > 0).Count(), items.Count);
    }

    [Theory]
    [InlineData("retea-scolara-2025-2026", "2025-2026")]
    [InlineData("Rețea școlară 2024_2025", "2024-2025")]
    [InlineData("2023_024_retea_scolara", null)]
    [InlineData("retea-scolara", null)]
    public void Reads_the_school_year_from_package_names(string name, string? expected) =>
        Assert.Equal(expected, SchoolYear.Of(name));
}
