using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

/// <summary>
/// Rows copied from the Ministry's files on data.gov.ro (Evaluarea Națională 2026, Bacalaureat 2026 session 1, school
/// network 2020-2021): school codes, statuses and grades as published. The pseudonymised candidate codes are replaced
/// by "C1"… and sex/area are blanked: a fixture in the repository must not carry personal records (ADR-0020).
/// </summary>
public class ExamFileParserTests
{
    // The 2026 header, leading spaces included (" COD SIIIR", " STATUS LIMBA MATERNA").
    private static readonly string[] EnHeader =
    [
        "COD UNIC CANDIDAT", "SEX", "MEDIU", " COD SIIIR", "STATUS ROMANA", " STATUS LIMBA MATERNA", "STATUS MATEMATICA",
        "NOTA ROMANA", "NOTA LIMBA MATERNA", "NOTA MATEMATICA", "CONTESTATIE ROMANA", "NOTA CONTESTATIE ROMANA",
        "CONTESTATIE LIMBA MATERNA", "NOTA CONTESTATIE LB MATERNA", "CONTESTATIE MATEMATICA", "NOTA CONTESTATIE MATEMATICA",
        "NOTA FINALA ROMANA", "NOTA FINALA LB MATERNA", "NOTA FINALA MATEMATICA", "MEDIA", "MEDIA V-VIII",
    ];

    internal static IReadOnlyList<string[]> EnSheet() =>
    [
        EnHeader,
        // Alba Iulia, school 0161102422: three candidates present, all with at least 5.
        ["C1", "", "", "0161102422", "PREZENT", "-", "PREZENT", "9.1999999999999993", "", "8.4499999999999993", "NU", "", "NU", "", "NU", "", "9.1999999999999993", "", "8.4499999999999993", "8.82", "9.35"],
        ["C2", "", "", "0161102422", "PREZENT", "-", "PREZENT", "7.6", "", "8.4", "NU", "", "NU", "", "NU", "", "7.6", "", "8.4", "8", "9.1999999999999993"],
        ["C3", "", "", "0161102422", "PREZENT", "-", "PREZENT", "7.1", "", "3.85", "NU", "", "NU", "", "NU", "", "7.1", "", "3.85", "5.47", "9.31"],
        // Alba Iulia, absent at both tests; Aiud, absent at Romanian only: neither has a final average.
        ["C4", "", "", "0161102933", "ABSENT", "-", "ABSENT", "", "", "", "NU", "", "NU", "", "NU", "", "", "", "", "", "7.92"],
        ["C5", "", "", "0161102856", "ABSENT", "-", "PREZENT", "", "", "3.5", "NU", "", "NU", "", "NU", "", "", "", "3.5", "", "6.99"],
        // Aiud, school 0161103328, with the mother tongue: 5.8 and 4.81.
        ["C6", "", "", "0161103328", "PREZENT", "PREZENT", "PREZENT", "5.45", "7.6", "4.3499999999999996", "NU", "", "NU", "", "NU", "", "5.45", "7.6", "4.3499999999999996", "5.8", "8.75"],
        ["C7", "", "", "0161103328", "PREZENT", "PREZENT", "PREZENT", "5.65", "4.1500000000000004", "4.6500000000000004", "NU", "", "NU", "", "NU", "", "5.65", "4.1500000000000004", "4.6500000000000004", "4.8099999999999996", "7.82"],
        // An appeal raised Romanian from 8.55 to 9.4: MEDIA uses the final grade.
        ["C8", "", "", "0161102476", "PREZENT", "PREZENT", "PREZENT", "8.5500000000000007", "7.9", "6.2", "DA", "9.4", "NU", "", "NU", "", "9.4", "7.9", "6.2", "7.83", "9.0399999999999991"],
    ];

    // The 2026 Bacalaureat header (all 52 columns); rows fill only the columns the parser reads, values as published.
    private static readonly string[] BacHeader =
    [
        "Cod unic candidat", "Sex", "Specializare", "Profil", "Fileira", "Forma de învățământ", "Mediu candidat", "Unitate (SIIIR)",
        "Unitate (SIRUES)", "Clasa", "Subiect ea", "Subiect eb", "Limba modernă", "Subiect ec", "Subiect ed", "Promoție",
        "NOTE_RECUN_A", "NOTE_RECUN_B", "NOTE_RECUN_C", "NOTE_RECUN_D", "NOTE_RECUN_EA", "NOTE_RECUN_EB", "NOTE_RECUN_EC",
        "NOTE_RECUN_ED", "STATUS_A", "STATUS_B", "STATUS_C", "STATUS_D", "STATUS_EA", "STATUS_EB", "STATUS_EC", "STATUS_ED", "ITA",
        "SCRIS_ITC", "SCRIS_PMS", "ORAL_PMO", "ORAL_IO", "NOTA_EA", "NOTA_EB", "NOTA_EC", "NOTA_ED", "CONTESTATIE_EA",
        "NOTA_CONTESTATIE_EA", "CONTESTATIE_EB", "NOTA_CONTESTATIE_EB", "CONTESTATIE_EC", "NOTA_CONTESTATIE_EC", "CONTESTATIE_ED",
        "NOTA_CONTESTATIE_ED", "PUNCTAJ DIGITALE", "STATUS", "Medie",
    ];

    private static string[] BacRow(string candidate, string school, string status, string average)
    {
        var row = new string[BacHeader.Length];
        Array.Fill(row, "");
        (row[0], row[7], row[50], row[51]) = (candidate, school, status, average);
        return row;
    }

    internal static IReadOnlyList<string[]> BacSheet() =>
    [
        BacHeader,
        BacRow("C1", "0161103495", "Promovat", "7.06"),
        BacRow("C2", "0161103495", "Nepromovat", ""),
        BacRow("C3", "0161103495", "Eliminat", ""),
        BacRow("C4", "0161103495", "Absent", ""),
        BacRow("C5", "0161100022", "Promovat", "6.78"),
        BacRow("C6", "0161100022", "Nepromovat", "5.98"),
        BacRow("C7", "0161100022", "Absent", ""),
        BacRow("C8", "0161103328", "Promovat", "7.58"),
        BacRow("C9", "0161103328", "Nepromovat", ""),
    ];

    [Fact]
    public void Counts_evaluation_candidates_per_school_from_the_final_average()
    {
        var issues = new IssueLog();
        var exam = ExamFileParser.ParseNationalEvaluation(EnSheet(), issues, "EN 2026")!;

        Assert.Equal(8, exam.Rows);
        Assert.Equal(3, exam.BySchool["0161102422"].Enrolled);
        Assert.Equal(3, exam.BySchool["0161102422"].Passed);
        Assert.Equal(22.29, exam.BySchool["0161102422"].GradeSum, 6);
        Assert.Equal(new ExamTally(1, 0, 0, 0), exam.BySchool["0161102933"]);
        Assert.Equal(new ExamTally(1, 0, 0, 0), exam.BySchool["0161102856"]);
        Assert.Equal(2, exam.BySchool["0161103328"].Present);
        Assert.Equal(1, exam.BySchool["0161103328"].Passed); // 4.81 is below 5
        Assert.Equal((8, 6, 5), (exam.Total.Enrolled, exam.Total.Present, exam.Total.Passed));
        Assert.Equal(40.73, exam.Total.GradeSum, 6);
        Assert.Empty(issues.Issues); // every MEDIA is the truncated mean of the final grades
    }

    [Fact]
    public void Reports_a_media_that_is_not_the_mean_of_the_final_grades_and_repeated_candidates()
    {
        var rows = EnSheet().ToList();
        var altered = (string[])rows[1].Clone();
        altered[19] = "9.82"; // made up: the published value is 8.82
        rows[1] = altered;
        rows.Add(rows[2]); // candidate C2 a second time

        var issues = new IssueLog();
        var exam = ExamFileParser.ParseNationalEvaluation(rows, issues, "EN 2026")!;

        Assert.Equal(8, exam.Total.Enrolled);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("for 1 candidates the final average", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.DuplicateObservation && i.Message.Contains("1 rows", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(5.31, "4.8", "4", "7.15")] // (4.8 + 4 + 7.15) / 3 = 5.3166…: truncated, not rounded
    [InlineData(8.6, "9.35", "7.85", "")]
    [InlineData(2.2, "1.4", "1.5", "3.7")]
    public void Checks_the_average_against_the_final_grades(double average, string romanian, string maths, string motherTongue) =>
        Assert.True(ExamFileParser.MatchesFinalGrades(average, romanian, maths, motherTongue));

    [Fact]
    public void Counts_baccalaureate_candidates_with_eliminated_ones_as_present()
    {
        var issues = new IssueLog();
        var exam = ExamFileParser.ParseBaccalaureate(BacSheet(), issues, "Bac 2026")!;

        Assert.Equal(new ExamTally(4, 3, 1, 0), exam.BySchool["0161103495"]);
        Assert.Equal(new ExamTally(3, 2, 1, 0), exam.BySchool["0161100022"]);
        Assert.Equal(new ExamTally(2, 2, 1, 0), exam.BySchool["0161103328"]);
        Assert.Equal(new ExamTally(9, 7, 3, 0), exam.Total);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Reads_the_2022_baccalaureate_layout_and_returns_null_for_an_unknown_one()
    {
        // The 2022 session 1 file: school "Cod SIIIR", candidate "Cod", STATUS_FINAL and MEDIA_FINALA (negative codes when
        // there is no average). Rows of the Abrud high school (0161102892) as published, candidate codes replaced.
        IReadOnlyList<string[]> rows =
        [
            ["Judet", "Localitate", "Cod SIIIR", "SCOALA", "Cod", "SEX", "MEDIU", "STATUS_INITIAL", "MEDIA_INITIALA", "STATUS_FINAL", "MEDIA_FINALA"],
            ["AB", "ABRUD", "0161102892", "", "C1", "", "", "Absent", "-2", "Absent", "-2"],
            ["AB", "ABRUD", "0161102892", "", "C2", "", "", "Eliminat", "-1", "Eliminat", "-1"],
            ["AB", "ABRUD", "0161102892", "", "C3", "", "", "Nepromovat", "-3", "Nepromovat", "-3"],
            ["AB", "ABRUD", "0161102892", "", "C4", "", "", "Promovat", "8.16", "Promovat", "8.65"],
        ];
        var issues = new IssueLog();

        var exam = ExamFileParser.ParseBaccalaureate(rows, issues, "Bac 2022")!;

        Assert.Equal(new ExamTally(4, 3, 1, 0), exam.BySchool["0161102892"]);
        Assert.Empty(issues.Issues);
        Assert.Null(ExamFileParser.ParseBaccalaureate([["Judet", "Cod SIIIR", "STATUS_INITIAL"]], new IssueLog(), "Bac"));
        Assert.Null(ExamFileParser.ParseNationalEvaluation(BacSheet(), new IssueLog(), "EN"));
    }

    [Fact]
    public void Reads_the_2014_evaluation_by_county_without_an_enrolment_count()
    {
        // The 2014 file (package evaluare-2014): county instead of school, only candidates with an average. Grades as
        // published (MEDIA V-VIII blanked).
        IReadOnlyList<string[]> rows =
        [
            ["COD UNIC CANDIDAT", "SEX", "MEDIU", "NOTA ROMANA", "NOTA LIMBA MATERNA", "NOTA MATEMATICA", "MEDIA EN", "MEDIA V-VIII", "JUDET"],
            ["C1", "", "", "9.1999999999999993", "", "8.9499999999999993", "9.07", "", "ALBA"],
            ["C2", "", "", "7.5", "", "9.6999999999999993", "8.6", "", "ALBA"],
            ["C3", "", "", "7.35", "", "6", "6.67", "", "MUNICIPIUL BUCURESTI"],
        ];
        var issues = new IssueLog();

        var exam = ExamFileParser.ParseNationalEvaluation(rows, issues, "EN 2014")!;
        var placed = ExamAggregation.Aggregate(exam, new SchoolDirectory(new Dictionary<string, IReadOnlyDictionary<string, string>>()), "2013-2014", TestGeography.Create());

        Assert.Empty(exam.BySchool);
        Assert.Equal((2, 2, 2), (exam.ByCountyName["ALBA"].Enrolled, exam.ByCountyName["ALBA"].Present, exam.ByCountyName["ALBA"].Passed));
        Assert.Equal(["en_candidates_enrolled"], exam.Lacks);
        Assert.Equal(17.67, placed.ByGeo["RO121"].GradeSum, 6);
        Assert.Equal(new ExamTally(1, 1, 1, 6.67), placed.ByGeo["RO321"]);
        Assert.Equal(3, placed.CandidatesCountyOnly);
        Assert.Empty(placed.UnmatchedSchools);
        Assert.Empty(issues.Issues);
    }

    [Theory]
    [InlineData("Rezultate Bacalaureat sesiunea 1- 2026", true)]
    [InlineData("Rezultate Bacalaureat sesiunea iunie 2025", true)]
    [InlineData("Rezultate Bacalaureat 2024 sesiunea 1", true)]
    [InlineData("Rezultate Bacalaureat Sesiunea I 2022", true)]
    [InlineData("Rezultate Bacalaureat 2018 sesiunea I", true)]
    [InlineData("Rezultate Bacalaureat Sesiunea 2 -2023", false)]
    [InlineData("Rezultate Bacalaureat sesiunea 2- 2025", false)]
    [InlineData("Rezultate Bacalaureat Sesiunea II 2014", false)]
    [InlineData("Situație rezultate Bacalaureat pentru liceele din județul Botoșani 2014-2020", false)]
    public void Recognises_first_session_baccalaureate_packages(string title, bool expected) =>
        Assert.Equal(expected, ExamResultsBuilder.IsFirstSessionBaccalaureate(title));

    [Theory]
    [InlineData("Rezultate Bacalaureat sesiunea 2- 2025", true)]
    [InlineData("Rezultate Bacalaureat - sesiunea 2 - 2021", true)]
    [InlineData("Rezultate Bacalaureat Sesiunea II 2014", true)]
    [InlineData("Rezultate Bacalaureat 2018 sesiunea II", true)]
    [InlineData("Rezultate Bacalaureat Sesiunea I 2014", false)]
    [InlineData("Rezultate Bacalaureat sesiunea iunie 2025", false)]
    [InlineData("Situație rezultate Bacalaureat pentru liceele din județul Botoșani 2014-2020", false)]
    public void Recognises_second_session_baccalaureate_packages(string title, bool expected) =>
        Assert.Equal(expected, ExamResultsBuilder.IsSecondSessionBaccalaureate(title));

    [Theory]
    [InlineData("Rezultate la Evaluarea Nationala 2026", 2026)]
    [InlineData("Rezultate Evaluarea Nationala - 2014", 2014)]
    [InlineData("Situație rezultate Bacalaureat pentru liceele din județul Botoșani 2014-2020", null)]
    public void Reads_the_exam_year_from_the_title(string title, int? expected) =>
        Assert.Equal(expected, ExamResultsBuilder.YearOf(title));
}
