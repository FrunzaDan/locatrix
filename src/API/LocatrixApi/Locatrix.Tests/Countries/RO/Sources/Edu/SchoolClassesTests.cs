using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

public class SchoolClassesTests
{
    // The headings of "2023_2024_elevi.xlsx" (read 2026-12-26), the columns that are used; numbers made up.
    private const string Named = """
        Generat la data: 07/06/2024 13:40
        Judet|Cod Unitate Plan|Localitate|Localitate superioara|Nivel|Tip predare|Clase exist anterior-formatiun|Elevi exist anterior-asoc
        AB|0161100001|ALBA IULIA|MUNICIPIUL ALBA IULIA|Primar|Normal|2|41
        AB|0161100001|ALBA IULIA|MUNICIPIUL ALBA IULIA|Primar|Simultan|0.5|6
        AB|0161100001|ALBA IULIA|MUNICIPIUL ALBA IULIA|Gimnazial|Simultan|0.5|5
        AB|0161100001|ALBA IULIA|MUNICIPIUL ALBA IULIA|Gimnazial|Suplimentar|1|0
        AB|0161100002|AIUD||Preșcolar|Normal|1|20
        AB|0161100002|AIUD|MUNICIPIUL AIUD|Clubul copiilor||4|0
        AB|0161100003|NICAIERI|NICAIERI|Liceal|Normal|1|30
        ||||||9|102
        |||||toate|99|900
        """;

    // The headings of the file of 2025-2026, which names the unit and its locality only.
    private const string ByCode = """
        Judet PJ|Cod SIIIR unitate|Localitate unitate|Nivel invatamant|Tip predare|Clase existente|Nr. elevi distincti
        AB|0161100001|ALTUNDEVA|Primar|Normal|1|20
        AB|0161100001|ALTUNDEVA|Primar|Normal|1|20
        AB|0161100002|AIUD|Primar|Normal|1|18
        """;

    [Fact]
    public void Adds_the_parts_of_a_class_and_keeps_an_unplaced_school_in_its_county()
    {
        var context = CountyFixtures.Context();

        var observations = SchoolClassesBuilder.Count(SchoolClassFiles.Read(CountyFixtures.Rows(Named)), "2023-2024", null, null, context);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2023-2024");
        Assert.Equal((3d, 2.5d, 0.5d), (Value("classes", "RO_1017"), Value("classes_primary", "RO_1017"), Value("classes_lower_secondary", "RO_1017")));
        Assert.Equal((1d, 11d, 33.3d), (Value("classes_grades_together", "RO_1017"), Value("pupils_grades_together", "RO_1017"), Value("classes_grades_together_share", "RO_1017")));
        Assert.Equal(18.8, Value("pupils_per_class_primary", "RO_1017"));
        Assert.Equal((4d, 4d, 1d), (Value("classes", "RO121"), Value("classes", "RO"), Value("classes_upper_secondary", "RO121")));
        // The school that names no place may be Aiud's: no 0 there; Aiud's own row names it by its locality.
        Assert.Null(Value("classes_upper_secondary", "RO_1213"));
        Assert.Equal((1d, 0d), (Value("kindergarten_groups", "RO_1213"), Value("classes", "RO_179132")));
        Assert.Null(Value("pupils_per_class_upper_secondary", "RO_1017"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("NICAIERI (AB) 1.0", StringComparison.Ordinal));
    }

    [Fact]
    public void Compares_with_the_first_total_row_and_leaves_extra_classes_out()
    {
        var file = SchoolClassFiles.Read(CountyFixtures.Rows(Named));

        Assert.Equal((9d, 102d, 10d, 102d), (file.TotalClasses, file.TotalPupils, file.SumClasses, file.SumPupils));
        Assert.Equal((1d, 0, 7), (file.SupplementaryClasses, file.Unreadable, file.Rows));
    }

    [Fact]
    public void Counts_a_repeated_row_once_and_places_a_school_by_its_code()
    {
        var context = CountyFixtures.Context();
        var schools = new Dictionary<string, string> { ["0161100001"] = "1026" };

        var file = SchoolClassFiles.Read(CountyFixtures.Rows(ByCode));
        var observations = SchoolClassesBuilder.Count(file, SchoolClassesBuilder.PupilBreakYear, schools, null, context);

        Assert.Equal(1, file.Repeated);
        Assert.Equal(1, CountyFixtures.Value(observations, "classes", "RO_1017", "2025-2026"));
        Assert.Equal(1, CountyFixtures.Value(observations, "classes", "RO_1213", "2025-2026"));
        Assert.All(observations.Where(o => o.IndicatorId.StartsWith("pupils", StringComparison.Ordinal)), o => Assert.Equal(SchoolClassesBuilder.PupilBreakFlag, o.Flag));
        Assert.All(observations.Where(o => o.IndicatorId.StartsWith("classes", StringComparison.Ordinal)), o => Assert.Null(o.Flag));
    }

    [Fact]
    public void Does_not_publish_grades_together_before_the_files_mark_them()
    {
        var observations = SchoolClassesBuilder.Count(SchoolClassFiles.Read(CountyFixtures.Rows(Named)), "2016-2017", null, null, CountyFixtures.Context());

        Assert.DoesNotContain(observations, o => o.IndicatorId.Contains("grades_together", StringComparison.Ordinal));
        Assert.Equal(3, CountyFixtures.Value(observations, "classes", "RO_1017", "2016-2017"));
    }

    [Fact]
    public void Takes_the_school_year_from_the_title_not_the_name()
    {
        CkanPackage Package(string name, string title) => new(name, title, null, null, [new CkanResource("r", "xlsx", $"https://data.gov.ro/{name}.xlsx", null)]);

        var editions = SchoolClassesBuilder.Editions(
        [
            Package("elevi-inmatriculati-24", "Elevi înmatriculați anul școlar 2022-2023"),
            Package("elevi-2015-2016", "Elevi înmatriculați anul școlar 2015-2016"),
            Package("elevi-limbi", "Nr. elevi care studiază limbi străine 2020-2021"),
        ]);

        Assert.Equal(["2015-2016", "2022-2023"], editions.Select(e => e.Year));
        Assert.Throws<InvalidDataException>(() => SchoolClassesBuilder.Editions([]));
    }
}
