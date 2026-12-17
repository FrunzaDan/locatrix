using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

public class TeachersByGradeTests
{
    // Real rows of the 2020–2021 package (numarul-de-cadre-didactice-per-grad-cu-contracte-de-munca-active-la-18-08-2021, read
    // 2026-12-04): one total per county and grade, and the Ministry's national rows.
    private const string Table2021 = """
        Judeţ|Grad Didactic|TOTAL GENERAL
        AB|Grad I|2157
        AB|Grad II|544
        AB|Debutant|352
        AB|Definitiv|550
        AB|Fara Pregatire|60
        CS|Grad I|1905
        CS|Grad II|352
        CS|Debutant|281
        CS|Definitiv|399
        CS|Fara Pregatire|66
        TOTAL|Grad I|113694
        TOTAL|Grad II|29130
        TOTAL|Debutant|19682
        TOTAL|Definitiv|34295
        TOTAL|Fara Pregatire|4811
        """;

    // Real rows of "centralizator-nr.-pers-pe-grade-did-pe-transe-varsta-la-nivel-de-judet_02.2025.xlsx" (2024–2025), ages 18–30
    // only (31–90 cut): the header row, then the age numbers in the row below it.
    private const string Table2025 = """
        Judeţ|Grad Didactic|Vârstă|||||||||||||
         | |18|19|20|21|22|23|24|25|26|27|28|29|30
        AB|Grad I|0|0|0|0|0|0|0|0|0|0|0|0|0
        AB|Grad II|0|0|0|0|0|0|0|1|5|1|2|8|14
        AB|Debutant|0|0|5|10|5|16|28|32|21|16|19|9|11
        AB|Definitiv|0|0|0|3|4|5|12|22|32|20|22|37|26
        AB|Fara Pregatire|0|0|1|1|2|2|1|1|2|2|1|2|2
        """;

    // Real rows of the 2025–2026 package, ages 18–30 only: the age numbers sit in the row above the header.
    private const string Table2026 = """
        | |Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă|Vârstă
        | |18|19|20|21|22|23|24|25|26|27|28|29|30
        Judeţ|Grad Didactic|||||||||||||
        AB|Grad I|0|0|0|0|0|0|0|0|0|1|0|1|1
        AB|Grad II|0|0|0|0|0|0|1|5|6|2|6|15|20
        AB|Debutant|0|2|4|4|14|13|17|19|14|16|15|9|8
        AB|Definitiv|0|0|3|8|5|14|23|28|28|20|27|28|20
        AB|Fara Pregatire|0|0|1|0|0|1|3|0|0|0|0|0|1
        """;

    [Fact]
    public void Reads_a_total_per_county_and_grade_and_takes_the_national_rows_as_the_ministry_gives_them()
    {
        var context = CountyFixtures.Context();

        var observations = TeachersByGradeBuilder.ReadTable(CountyFixtures.Rows(Table2021), "2020-2021", context);

        Assert.Equal(2157, CountyFixtures.Value(observations, "teachers_grade_i", "RO121", "2020-2021"));
        Assert.Equal(3663, CountyFixtures.Value(observations, "teachers", "RO121", "2020-2021"));
        Assert.Equal(3003, CountyFixtures.Value(observations, "teachers", "RO422", "2020-2021"));
        Assert.Equal(113694, CountyFixtures.Value(observations, "teachers_grade_i", "RO", "2020-2021"));
        Assert.Equal(201612, CountyFixtures.Value(observations, "teachers", "RO", "2020-2021"));
        // Bucharest has no rows in this sample: no value, reported.
        Assert.Null(CountyFixtures.Value(observations, "teachers", "RO321", "2020-2021"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceMissingPeriod && i.Message.Contains("București", StringComparison.Ordinal));
    }

    [Fact]
    public void Adds_up_the_age_columns_when_the_ages_are_in_the_row_below_the_header()
    {
        var context = CountyFixtures.Context();

        var observations = TeachersByGradeTests.Read(Table2025, "2024-2025", context);

        Assert.Equal(31, CountyFixtures.Value(observations, "teachers_grade_ii", "RO121", "2024-2025"));
        Assert.Equal(172, CountyFixtures.Value(observations, "teachers_beginners", "RO121", "2024-2025"));
        Assert.Equal(183, CountyFixtures.Value(observations, "teachers_permanent", "RO121", "2024-2025"));
        Assert.Equal(17, CountyFixtures.Value(observations, "teachers_untrained", "RO121", "2024-2025"));
        Assert.Equal(403, CountyFixtures.Value(observations, "teachers", "RO121", "2024-2025"));
    }

    [Fact]
    public void Adds_up_the_age_columns_when_the_ages_are_in_the_row_above_the_header_and_sums_the_counties_without_a_total_row()
    {
        var context = CountyFixtures.Context();

        var observations = TeachersByGradeTests.Read(Table2026, "2025-2026", context);

        Assert.Equal(3, CountyFixtures.Value(observations, "teachers_grade_i", "RO121", "2025-2026"));
        Assert.Equal(55, CountyFixtures.Value(observations, "teachers_grade_ii", "RO121", "2025-2026"));
        Assert.Equal(403, CountyFixtures.Value(observations, "teachers", "RO121", "2025-2026"));
        Assert.Equal(403, CountyFixtures.Value(observations, "teachers", "RO", "2025-2026"));
    }

    [Fact]
    public void Reports_a_county_code_that_matches_no_county()
    {
        var context = CountyFixtures.Context();

        TeachersByGradeBuilder.ReadTable(CountyFixtures.Rows("Judeţ|Grad Didactic|TOTAL GENERAL\nXX|Grad I|5"), "2020-2021", context);

        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("'XX'", StringComparison.Ordinal));
    }

    [Fact]
    public void Names_a_county_whose_teachers_jump_from_one_school_year_to_the_next()
    {
        // Dolj's teachers: 6,166 (2024–2025) → 4,296 (2025–2026), ×1.44; Iași 8,848 → 7,434 (×1.19) passes.
        var issues = new IssueLog();
        Locatrix.BusinessLogic.Core.Specs.SpecChecks.Run(new TeachersByGradeBuilder().Checks,
            [
                new("teachers", "RO121", "2024-2025", 6166), new("teachers", "RO121", "2025-2026", 4296),
                new("teachers", "RO321", "2024-2025", 8848), new("teachers", "RO321", "2025-2026", 7434),
            ],
            CountyFixtures.Context().Geography, issues);

        var issue = Assert.Single(issues.Issues);
        Assert.Equal(Locatrix.BusinessLogic.Core.Specs.SpecChecks.StepCode, issue.Code);
        Assert.Contains("RO121 2024-2025→2025-2026 (6166 → 4296, ×1.44)", issue.Message, StringComparison.Ordinal);
    }

    private static List<Locatrix.Domain.Observations.Observation> Read(string table, string period, BuildContext context) =>
        TeachersByGradeBuilder.ReadTable(CountyFixtures.Rows(table), period, context);
}
