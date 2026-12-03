using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Datasets;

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

public class SchoolDirectoryTests
{
    [Fact]
    public void Reads_school_codes_below_title_rows()
    {
        // The private-schools sheet of the 2020-2021 network (first ten columns).
        IReadOnlyList<string[]> rows =
        [
            ["", "", "", ""],
            ["Generat la data: 22/10/2020 12:17"],
            ["REȚEAUA ȘCOLARĂ A UNITĂȚILOR DE ÎNVĂȚĂMÂNT PRIVAT"],
            [],
            ["An", "Judet PJ", "Localitate PJ", "Mediu loc. PJ", "Cod SIIIR PJ", "Denumire PJ", "Localitate unitate", "Cod SIRUTA unitate", "Mediu loc. unitate", "Cod SIIIR unitate"],
            ["2020-2021", "AB", "ALBA IULIA", "URBAN", "0161202809", "GRADINITA CU PROGRAM NORMAL \"EMANUEL\" ALBA IULIA", "ALBA IULIA", "1026", "URBAN", "0161202809"],
            ["2020-2021", "AB", "ALBA IULIA", "URBAN", "0161202447", "GRADINITA CU PROGRAM NORMAL \"LICURICI\" ALBA IULIA", "ALBA IULIA", "1026", "URBAN", "0161202447"],
        ];

        var codes = SchoolDirectory.ReadCodes(rows, new IssueLog(), "2020-2021");

        Assert.Equal(2, codes.Count);
        Assert.Equal("1026", codes["0161202809"]);
    }

    [Fact]
    public void Looks_a_school_up_in_its_own_year_first_then_in_the_nearest_year()
    {
        var schools = new SchoolDirectory(new Dictionary<string, IReadOnlyDictionary<string, string>>
        {
            ["2025-2026"] = new Dictionary<string, string> { ["0161102422"] = "1026" },
            ["2024-2025"] = new Dictionary<string, string> { ["0161102422"] = "1222", ["0161102856"] = "1222" },
            ["2021-2022"] = new Dictionary<string, string> { ["0161102856"] = "1035", ["1661305949"] = "69900" },
        });

        Assert.Equal(("1026", "2025-2026"), schools.Locate("0161102422", "2025-2026")!.Value);
        Assert.Equal(("1222", "2024-2025"), schools.Locate("0161102856", "2025-2026")!.Value);
        Assert.Equal(("69900", "2021-2022"), schools.Locate("1661305949", "2025-2026")!.Value);
        Assert.Null(schools.Locate("4061304226", "2025-2026"));
        Assert.Equal("2025-2026", SchoolDirectory.SchoolYearOfExam(2026));
    }
}

public class ExamAggregationTests
{
    private static readonly SchoolDirectory Schools = new(new Dictionary<string, IReadOnlyDictionary<string, string>>
    {
        // Real codes and localities (2025-2026 network): Alba Iulia (1026) and Aiud (1222).
        ["2025-2026"] = new Dictionary<string, string> { ["0161102422"] = "1026", ["0161100022"] = "1026", ["0161103328"] = "1222" },
        ["2024-2025"] = new Dictionary<string, string> { ["0161102856"] = "1222" },
    });

    private static ExamFile File()
    {
        var bySchool = new Dictionary<string, ExamTally>
        {
            ["0161102422"] = new(12, 11, 9, 77.0),
            ["0161100022"] = new(3, 3, 2, 18.0),
            ["0161103328"] = new(9, 9, 5, 54.0),
            ["0161102856"] = new(1, 0, 0, 0),
            ["4061304226"] = new(5, 5, 4, 30.0), // a UCECOM school missing from every network
        };
        return new ExamFile(bySchool, bySchool.Values.Aggregate(ExamTally.Zero, ExamTally.Add) + new ExamTally(2, 1, 1, 6.0), 32);
    }

    [Fact]
    public void Adds_schools_up_per_uat_and_county_and_keeps_every_candidate_in_the_national_total()
    {
        var placed = ExamAggregation.Aggregate(File(), Schools, "2025-2026", TestGeography.Create());

        Assert.Equal(new ExamTally(15, 14, 11, 95.0), placed.ByGeo["RO_1017"]);
        Assert.Equal(new ExamTally(10, 9, 5, 54.0), placed.ByGeo["RO_1213"]);
        Assert.Equal(new ExamTally(25, 23, 16, 149.0), placed.ByGeo["RO121"]);
        Assert.Equal(new ExamTally(32, 29, 21, 185.0), placed.ByGeo["RO"]); // with the unmatched school and 2 without a code
        Assert.Equal(5, placed.UnmatchedSchools["4061304226"]);
        Assert.Equal(1, placed.CandidatesByFallbackYear["2024-2025"]);
    }

    [Fact]
    public void Withholds_values_from_fewer_than_ten_candidates_and_their_only_county_partner()
    {
        var geography = TestGeography.Create();
        var placed = ExamAggregation.Aggregate(File(), Schools, "2025-2026", geography);
        var issues = new IssueLog();

        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.NationalEvaluationSpec.Indicators, placed.ByGeo, "2026", geography, issues, "EN 2026");

        double? Value(string indicator, string geo) =>
            observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

        // Aiud: 10 enrolled (counts published), 9 present (every result withheld).
        Assert.Equal(10, Value("en_candidates_enrolled", "RO_1213"));
        Assert.Equal(9, Value("en_candidates_present", "RO_1213"));
        Assert.Null(Value("en_share_average_5", "RO_1213"));
        Assert.Null(Value("en_mean_average", "RO_1213"));
        Assert.Null(Value("en_candidates_average_5", "RO_1213"));

        // Aiud is Alba's only withheld UAT: Alba Iulia's results are withheld too, or Aiud's would follow from the county's.
        Assert.Equal(14, Value("en_candidates_present", "RO_1017"));
        Assert.Null(Value("en_candidates_average_5", "RO_1017"));
        Assert.Null(Value("en_share_average_5", "RO_1017"));

        // The county and the country count every candidate.
        Assert.Equal(69.5652, Value("en_share_average_5", "RO121")); // 16 / 23
        Assert.Equal(72.4138, Value("en_share_average_5", "RO")); // 21 / 29
        Assert.Equal(6.3793, Value("en_mean_average", "RO")); // 185 / 29

        var withheld = Assert.Single(issues.Issues);
        Assert.Equal(IssueCodes.PrivacyWithheld, withheld.Code);
        Assert.Equal(IssueSeverity.Info, withheld.Severity);
        Assert.Contains("en_share_average_5 2 (1 secondary)", withheld.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("en_candidates_enrolled", withheld.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Computes_uat_rates_and_means_from_counts_when_no_value_is_withheld()
    {
        var byGeo = new Dictionary<string, ExamTally>
        {
            ["RO_1017"] = new(15, 14, 11, 95.0),
            ["RO_1213"] = new(12, 12, 6, 60.0),
            ["RO121"] = new(27, 26, 17, 155.0),
        };
        var issues = new IssueLog();

        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.NationalEvaluationSpec.Indicators, byGeo, "2026", TestGeography.Create(), issues, "EN 2026");

        Assert.Contains(new Observation("en_share_average_5", "RO_1017", "2026", 78.5714), observations); // 11 / 14
        Assert.Contains(new Observation("en_mean_average", "RO_1017", "2026", 6.7857), observations); // 95 / 14
        Assert.Contains(new Observation("en_share_average_5", "RO121", "2026", 65.3846), observations); // 17 / 26
        Assert.Equal(15, observations.Count);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Computes_the_pass_rate_from_counts_and_never_publishes_an_empty_group()
    {
        var geography = TestGeography.Create();
        var byGeo = new Dictionary<string, ExamTally>
        {
            ["RO_1017"] = new(12, 0, 0, 0), // everyone absent: no rate
            ["RO121"] = new(40, 30, 21, 0),
        };

        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.BaccalaureateSpec.Parts[0].Indicators, byGeo, "2026", geography, new IssueLog(), "Bac 2026");

        Assert.DoesNotContain(observations, o => o.GeoId == "RO_1017" && o.IndicatorId == "bac_pass_rate");
        Assert.Contains(new Observation("bac_pass_rate", "RO121", "2026", 70), observations);
        Assert.Contains(new Observation("bac_candidates_present", "RO_1017", "2026", 0), observations);
    }
}

public class XlsxStreamingTests
{
    [Fact]
    public void Streams_the_same_rows_as_the_document_reader()
    {
        var xlsx = XlsxReaderTests.Workbook("""
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Cod SIRUTA</t></is></c></row>
            <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42.5</v></c><c r="C2"><v>1160</v></c></row>
            <row r="3"/>
            """, ["Școala", "Grădinița <b>"]);
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllBytes(path, xlsx);

            Assert.Equal(1, XlsxReader.SheetCount(path));
            Assert.Equal(XlsxReader.ReadFirstSheet(xlsx), XlsxReader.StreamRows(path).ToList());
            Assert.Throws<ArgumentOutOfRangeException>(() => XlsxReader.StreamRows(path, 1).ToList());
        }
        finally
        {
            File.Delete(path);
        }
    }
}

/// <summary>
/// The older files (2014–2019, OGL-ROU-1.0 packages): semicolon and comma CSVs with decimal commas, UTF-16 tab files,
/// an OpenDocument sheet and the 2013–2020 network exports. Values as published; candidate codes replaced by "C1"…,
/// sex, area, birth date and descriptive columns blanked (ADR-0020).
/// </summary>
public class ExamOldFormatTests
{
    private static readonly string[] BacHeader2016 =
    [
        "Cod unic candidat", "Sex", "Specializare", "Profil", "Fileira", "Forma de învățământ", "Mediu candidat", "Unitate (SIIIR)",
        "Unitate (SIRUES)", "Clasa", "Subiect ea", "Subiect eb", "Limba modernă", "Subiect ec", "Subiect ed", "Promoție",
        "NOTE_RECUN_A", "NOTE_RECUN_B", "NOTE_RECUN_C", "NOTE_RECUN_D", "NOTE_RECUN_EA", "NOTE_RECUN_EB", "NOTE_RECUN_EC",
        "NOTE_RECUN_ED", "STATUS_A", "STATUS_B", "STATUS_C", "STATUS_D", "STATUS_EA", "STATUS_EB", "STATUS_EC", "STATUS_ED", "ITA",
        "SCRIS_ITC", "SCRIS_PMS", "ORAL_PMO", "ORAL_IO", "NOTA_EA", "NOTA_EB", "NOTA_EC", "NOTA_ED", "CONTESTATIE_EA",
        "NOTA_CONTESTATIE_EA", "CONTESTATIE_EB", "NOTA_CONTESTATIE_EB", "CONTESTATIE_EC", "NOTA_CONTESTATIE_EC", "CONTESTATIE_ED",
        "NOTA_CONTESTATIE_ED", "PUNCTAJ DIGITALE", "STATUS", "Medie",
    ];

    private static string Temp(string name, Action<string> write)
    {
        var path = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}-{name}");
        write(path);
        return path;
    }

    private static ExamFile? Parse(string path, Func<IEnumerable<string[]>, IssueLog, string, ExamFile?> parse, IssueLog issues)
    {
        try
        {
            return ExamTables.Read(path).Select(rows => parse(rows, issues, "test")).FirstOrDefault(e => e is not null);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void Reads_the_2015_evaluation_csv_with_decimal_commas_and_absent_written_as_the_average()
    {
        // evnat-2015.csv: semicolon-separated, decimal commas, "Absent" in MEDIA; DATA NASTERE is never read (blanked here).
        const string csv = """
            COD UNIC CANDIDAT;SEX;DATA NASTERE;MEDIU;COD SIIIR; STATUS ROMANA; STATUS LIMBA MATERNA; STATUS MATEMATICA; NOTA ROMANA; NOTA LIMBA MATERNA; NOTA MATEMATICA; CONTESTATIE ROMANA; NOTA CONTESTATIE ROMANA; CONTESTATIE LIMBA MATERNA; NOTA CONTESTATIE LB MATERNA; CONTESTATIE MATEMATICA; NOTA CONTESTATIE MATEMATICA; NOTA FINALA ROMANA; NOTA FINALA LB MATERNA; NOTA FINALA MATEMATICA; MEDIA
            C1;;;;4061103713;Prezent;;Prezent;1,75;;4;NU;;NU;;NU;;1,75;;4;2,87
            C2;;;;4061103713;Prezent;;Prezent;5,4;;4,75;NU;;NU;;NU;;5,4;;4,75;5,07
            C3;;;;4061103161;Absent;;Absent;;;;NU;;NU;;NU;;;;;Absent
            C4;;;;4061100298;Prezent;;Absent;2,4;;;NU;;NU;;NU;;2,4;;;Absent
            """;
        var issues = new IssueLog();

        var exam = Parse(Temp("en2015.csv", p => File.WriteAllText(p, csv)), ExamFileParser.ParseNationalEvaluation, issues)!;

        Assert.Equal(new ExamTally(2, 2, 1, 7.94), exam.BySchool["4061103713"] with { GradeSum = Math.Round(exam.BySchool["4061103713"].GradeSum, 6) });
        Assert.Equal(new ExamTally(1, 0, 0, 0), exam.BySchool["4061103161"]);
        Assert.Equal((4, 2), (exam.Total.Enrolled, exam.Total.Present));
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Realigns_the_2016_baccalaureate_csv_whose_unquoted_grades_split_at_the_decimal_comma()
    {
        // 2016sesiuneai.csv: text quoted, numbers unquoted with a decimal comma, so "6,31" is two fields.
        var header = string.Join(',', BacHeader2016.Select(h => $"\"{h}\""));
        const string blanks = "\"\",\"\",\"\",\"\",\"\",\"\"";
        var csv = string.Join("\r\n",
            header,
            $"C1,{blanks},\"1561101281\",\"1181435\",\"\",\"\",\"\",\"\",\"\",\"\",\"2015-2016\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B1\",\"B1\",\"A2\",\"B1\",\"A2\",7,,5,35,6,6,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,32,\"Promovat\",6,31",
            $"C2,{blanks},\"0361104127\",\"30336095\",\"\",\"\",\"\",\"\",\"\",\"\",\"2015-2016\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Experimentat\",\"Neevaluat\",\"Calificativ\",\"Experimentat\",\"Promovat\",\"Neevaluat\",\"Nepromovat\",\"Promovat\",\"B1\",\"A2\",\"A1\",\"A2\",\"B1\",7,4,,3,8,8,4,\"Nu\",,\"Nu\",,\"Da\",4,35,\"Nu\",,83,\"Nepromovat\",",
            $"C3,{blanks},\"3361108096\",\"332000004\",\"\",\"\",\"\",\"\",\"\",\"\",\"2015-2016\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Experimentat\",\"Neevaluat\",\"Calificativ\",\"Avansat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B2\",\"B1\",\"B2\",\"B2\",\"B2\",9,5,,8,8,8,9,\"Nu\",,\"Nu\",,\"Nu\",,\"Da\",8,55,58,\"Promovat\",9,06");
        var issues = new IssueLog();

        var exam = Parse(Temp("bac2016.csv", p => File.WriteAllText(p, csv)), ExamFileParser.ParseBaccalaureate, issues)!;

        Assert.Equal(new ExamTally(1, 1, 1, 0), exam.BySchool["1561101281"]);
        Assert.Equal(new ExamTally(1, 1, 0, 0), exam.BySchool["0361104127"]);
        Assert.Equal(new ExamTally(1, 1, 1, 0), exam.BySchool["3361108096"]);
        Assert.Empty(issues.Issues); // both "Promovat" have an average of at least 6 once "6,31" and "9,06" are rejoined
    }

    [Fact]
    public void Reads_the_utf16_tab_separated_2015_baccalaureate_file()
    {
        // bacinscriere2015sesiuneai00.csv: UTF-16 with a byte-order mark, tab-separated, "Cod unic candidat " with a space.
        const string text = "Cod unic candidat \tUnitate (SIIIR)\tSTATUS\tMedie\r\nC1\t3561101077\tNepromovat\t\r\nC2\t3561101077\tPromovat\t7,43\r\n";
        var issues = new IssueLog();

        var exam = Parse(Temp("bac2015.csv", p => File.WriteAllText(p, text, System.Text.Encoding.Unicode)), ExamFileParser.ParseBaccalaureate, issues)!;

        Assert.Equal(new ExamTally(2, 2, 1, 0), exam.BySchool["3561101077"]);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Streams_the_first_table_of_an_opendocument_sheet()
    {
        // evnat2017.ods: " COD SIIIR" written with <text:s/>, numbers in office:value, trailing repeated empty cells, and a
        // second table (the export query) that is not read.
        const string content = """
            <?xml version="1.0" encoding="UTF-8"?>
            <office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:spreadsheet>
            <table:table table:name="export"><table:table-column table:number-columns-repeated="16384"/>
            <table:table-row><table:table-cell office:value-type="string"><text:p>COD UNIC CANDIDAT</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p><text:s/>COD SIIIR</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>NOTA FINALA ROMANA</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>NOTA FINALA LB MATERNA</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>NOTA FINALA MATEMATICA</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>MEDIA</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16378"/></table:table-row>
            <table:table-row><table:table-cell office:value-type="string"><text:p>C1</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>2761102756</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="7.9"><text:p>7,9</text:p></table:table-cell><table:table-cell/><table:table-cell office:value-type="float" office:value="8.1"><text:p>8,1</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="8"><text:p>8</text:p></table:table-cell><table:table-cell table:number-columns-repeated="16378"/></table:table-row>
            <table:table-row table:number-rows-repeated="1048574"><table:table-cell table:number-columns-repeated="16384"/></table:table-row>
            </table:table>
            <table:table table:name="query"><table:table-row><table:table-cell office:value-type="string"><text:p>select …</text:p></table:table-cell></table:table-row></table:table>
            </office:spreadsheet></office:body></office:document-content>
            """;
        var path = Temp("en2017.ods", p =>
        {
            using var zip = System.IO.Compression.ZipFile.Open(p, System.IO.Compression.ZipArchiveMode.Create);
            using (var writer = new StreamWriter(zip.CreateEntry("mimetype").Open()))
            {
                writer.Write("application/vnd.oasis.opendocument.spreadsheet");
            }

            using (var writer = new StreamWriter(zip.CreateEntry("content.xml").Open()))
            {
                writer.Write(content);
            }
        });
        try
        {
            var rows = OdsReader.StreamRows(path).ToList();

            Assert.Equal(2, rows.Count);
            Assert.Equal(" COD SIIIR", rows[0][1]);
            Assert.Equal(["C1", "2761102756", "7.9", "", "8.1", "8"], rows[1]);
            var exam = ExamTables.Read(path).Select(t => ExamFileParser.ParseNationalEvaluation(t, new IssueLog(), "EN 2017")).Single()!;
            Assert.Equal(new ExamTally(1, 1, 1, 8), exam.BySchool["2761102756"]);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void Reads_the_2013_to_2020_network_exports_with_numeric_codes()
    {
        // Exports of 2015-2016 ("Cod SIRUTA", codes without the leading zero) and 2013-2014 (xlsx numbers as "1026.0").
        IReadOnlyList<string[]> spec2015 =
        [
            ["Județ", "Cod SIIIR", "Cod SIRUES", "Denumire unitate", "DESCRIPTION", "Cod SIIIR unitate superioară", "Localitate", "Cod SIRUTA", "Nivel"],
            ["ALBA", "161100022", "1180223", "", "", "", "ALBA IULIA", "1026", "Gimnazial"],
            ["ALBA", "161100022", "1180223", "", "", "", "ALBA IULIA", "1026", "Liceal"],
        ];
        IReadOnlyList<string[]> export2013 =
        [
            ["Judet", "Cod SIIIR", "Cod SIRUES", "Denumire", "Statut", "Cod SIIIR unitate superioară", "Localitate", "Cod siruta"],
            ["ALBA", "0161100022", "1180223", "", "", "", "ALBA IULIA", "1026.0"],
        ];
        IReadOnlyList<string[]> namesOnly =
        [
            ["Cod SIIIR", "Cod SIRUES", "Denumire scurtă", "Denumire", "Localitate", "Localitate superioară"],
            ["0121100011", "1", "ISJ ALBA", "ISJ ALBA", "ALBA IULIA", "MUNICIPIUL ALBA IULIA"],
        ];

        Assert.Equal("1026", SchoolDirectory.ReadCodes(spec2015, new IssueLog(), "2015-2016")["0161100022"]);
        Assert.Equal("1026", SchoolDirectory.ReadCodes(export2013, new IssueLog(), "2013-2014")["0161100022"]);
        Assert.Empty(SchoolDirectory.ReadCodes(namesOnly, new IssueLog(), "2015-2016"));
    }

    [Fact]
    public void Prefers_a_file_on_data_gov_ro_and_xlsx_over_csv_over_ods()
    {
        CkanResource Resource(string url) => new(null, null, url, null);
        var old = new CkanPackage("retea_scolara_2013-2014", "Rețeaua școlară 2013-2014", "uk-ogl", null,
        [
            Resource("http://date.edu.ro/sites/default/files/Retea_2013_2014.csv"),
            Resource("https://data.gov.ro/dataset/20359067-8191-42e4-8fef-5e414467a9ae/resource/6d4546be-0139-420c-9bca-6d5975e219a5/download/2013-2014export-retea.xlsx"),
        ]);
        var csvOds = new CkanPackage("rezultatele-la-evaluarea-nationala-2016", "Rezultatele la Evaluarea Națională 2016", "uk-ogl", null,
        [
            Resource("https://data.gov.ro/dataset/5eac43d1-b364-468f-bdff-18e668abfb20/resource/x/download/evnat2016.ods"),
            Resource("https://data.gov.ro/dataset/5eac43d1-b364-468f-bdff-18e668abfb20/resource/9e5ebaf7-a3ab-485b-b5ae-bed06c128c9a/download/evnat20162.csv"),
        ]);
        var offSite = new CkanPackage("rezultatele-la-evaluarea-nationala-2014", "Rezultatele la Evaluarea Nationala 2014", "uk-ogl", null,
            [Resource("http://date.edu.ro/sites/default/files/Evaluare%20nationala_date_2014.csv")]);

        Assert.EndsWith("2013-2014export-retea.xlsx", ExamResultsBuilder.FileOf(old)!.Url, StringComparison.Ordinal);
        Assert.EndsWith("evnat20162.csv", ExamResultsBuilder.FileOf(csvOds)!.Url, StringComparison.Ordinal);
        Assert.Null(ExamResultsBuilder.FileOf(offSite));
    }
}

/// <summary>The county of a school in no UAT, from the first two digits of its SIIIR code (observed rule, ADR-0020 privacy).</summary>
public class ExamCountyPrefixTests
{
    private static SchoolDirectory Schools(params (string Code, string Siruta)[] codes) =>
        new(new Dictionary<string, IReadOnlyDictionary<string, string>>
        {
            ["2025-2026"] = codes.ToDictionary(c => c.Code, c => c.Siruta),
        });

    [Fact]
    public void Checks_the_prefix_against_every_school_whose_locality_is_known()
    {
        var geography = TestGeography.Create();

        // Real: Alba Iulia (01 → Alba) and Bucharest sector 1 (40 → Bucharest). Locality 99999 is in no UAT: not compared.
        var holds = Schools(("0161102422", "1026"), ("4061100016", "179141"), ("0161199999", "99999")).CheckCountyPrefix(geography);
        // Made up: a code starting with 11 (Caraș-Severin) in Alba Iulia.
        var broken = Schools(("0161102422", "1026"), ("1161102422", "1026")).CheckCountyPrefix(geography);

        Assert.Equal((2, 0, true), (holds.Checked, holds.Mismatches, holds.Holds));
        Assert.Equal((2, 1, false), (broken.Checked, broken.Mismatches, broken.Holds));
        Assert.Contains("1161102422", broken.Examples[0], StringComparison.Ordinal);
    }

    [Fact]
    public void Counts_a_school_in_no_network_in_its_county_and_hides_it_like_a_withheld_uat()
    {
        var geography = TestGeography.Create();
        var schools = Schools(("0161102422", "1026"), ("0161103328", "1222"));
        var bySchool = new Dictionary<string, ExamTally>
        {
            ["0161102422"] = new(30, 28, 20, 0),
            ["0161103328"] = new(12, 12, 8, 0),
            ["0161206017"] = new(4, 4, 3, 0), // made up: an Alba code (prefix 01) in no network
            ["4061304226"] = new(5, 5, 4, 0), // UCECOM "Spiru Haret", Bucharest
            ["X1"] = new(2, 2, 1, 0), // no valid code: national only
        };
        var file = new ExamFile(bySchool, bySchool.Values.Aggregate(ExamTally.Zero, ExamTally.Add), 53);
        var issues = new IssueLog();

        var placed = ExamAggregation.Aggregate(file, schools, "2025-2026", geography, countyByPrefix: true);
        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.BaccalaureateSpec.Parts[0].Indicators, placed.ByGeo, "2026", geography, issues, "Bac 2026", placed.CountyOnlyByCounty);

        Assert.Equal(new ExamTally(46, 44, 31, 0), placed.ByGeo["RO121"]);
        Assert.Equal(new ExamTally(5, 5, 4, 0), placed.ByGeo["RO321"]);
        Assert.Equal(new ExamTally(4, 4, 3, 0), placed.CountyOnlyByCounty["RO121"]);
        Assert.Equal(["0161206017", "4061304226"], placed.CountyOnlySchools.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(2, Assert.Single(placed.UnmatchedSchools).Value);
        Assert.Equal(9, placed.CandidatesCountyOnly);

        // Alba's 4 candidates in no UAT would follow from the county minus its UATs: Aiud (the smallest UAT) is withheld.
        Assert.DoesNotContain(observations, o => o.GeoId == "RO_1213");
        Assert.Contains(observations, o => o.GeoId == "RO_1017" && o.IndicatorId == "bac_pass_rate");
        Assert.Contains(new Observation("bac_candidates_enrolled", "RO121", "2026", 46), observations);
        Assert.Contains(issues.Issues, i => i.Message.Contains("(lau,", StringComparison.Ordinal)
            && i.Message.Contains("bac_candidates_enrolled 1 (1 secondary)", StringComparison.Ordinal)
            && i.Message.Contains("bac_pass_rate 1 (1 secondary)", StringComparison.Ordinal));

        // Bucharest has only the 5 UCECOM candidates: below 10, so the county value itself is withheld.
        Assert.DoesNotContain(observations, o => o.GeoId == "RO321");
    }
}

/// <summary>
/// The Bacalaureat session 2 file of 2015 (2015sesiuneaii.csv, OGL-ROU-1.0) names schools by an internal number (SCOALA),
/// linked to SIIIR codes through the candidates also in session 1 (bacinscriere2015sesiuneai00.csv). Rows copied from both
/// files; candidate codes replaced by "C1"… consistently across the two, sex and area blanked (ADR-0020).
/// </summary>
public class ExamSchoolCodeMapTests
{
    private const string Session2Header =
        "\"CNP\",\"SEX\",\"SPECIALIZARE\",\"PROFIL\",\"FILIERA\",\"FORMA_DE_INV\",\"MEDIU\",\"SCOALA\",\"CLASA\",\"SUBIECT_ROMANA\",\"SUBIECT_MATERNA\",\"SUBIECT_MODERNA\",\"SUBIEC_EC\",\"SUBIEC_ED\",\"PROMOTIA\",\"NOTE_RECUN_A\",\"NOTE_RECUN_B\",\"NOTE_RECUN_C\",\"NOTE_RECUN_D\",\"NOTE_RECUN_EA\",\"NOTE_RECUN_EB\",\"NOTE_RECUN_EC\",\"NOTE_RECUN_ED\",\"STATUS_A\",\"STATUS_B\",\"STATUS_C\",\"STATUS_D\",\"STATUS_EA\",\"STATUS_EB\",\"STATUS_EC\",\"STATUS_ED\",\"ITA\",\"SCRIS_ITC\",\"SCRIS_PMS\",\"ORAL_PMO\",\"ORAL_IO\",\"NOTA_EA\",\"NOTA_EB\",\"NOTA_EC\",\"NOTA_ED\",\"CONTESTATIE_EA\",\"NOTA_CONTESTATIE_EA\",\"CONTESTATIE_EB\",\"NOTA_CONTESTATIE_EB\",\"CONTESTATIE_EC\",\"NOTA_CONTESTATIE_EC\",\"CONTESTATIE_ED\",\"NOTA_CONTESTATIE_ED\",\"NOTA_COMP_DIGITALE\",\"STATUS_FINAL\",\"MEDIA_FINALA\"";

    // Schools 1266 and 1154; C2 and C5 are not in session 1. Grades unquoted with a decimal comma, as published.
    private static readonly string[] OneToOneRows =
    [
        "C1,\"\",\"Științe ale Naturii\",\"Real\",\"Teoretica\",\"Zi\",\"\",1266,\"a XII-a XII SN\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică ST-NAT\",\"Chimie anorganică TEO Nivel I/II     \",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Da\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Experimentat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Nepromovat\",\"A2\",\"B1\",\"-\",\"A2\",\"A2\",6,05,,5,4,05,\"Nu\",,\"Nu\",,\"Nu\",,\"Da\",4,35,75,\"Nepromovat\",",
        "C2,\"\",\"Filologie\",\"Uman\",\"Teoretica\",\"Zi\",\"\",1266,\"a XII-a XII FI\",\"Limba română (UMAN)\",\"\",\"Limba engleză\",\"Istorie\",\"Geografie\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Absent\",\"Neevaluat\",\"Absent\",\"Absent\",\"A2\",\"A2\",\"-\",\"B1\",\"B1\",-2,,-2,-2,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,45,\"Absent\",",
        "C3,\"\",\"Matematica-Informatica\",\"Real\",\"Teoretica\",\"Zi\",\"\",1266,\"a XII-a XII MI\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică MATE-INFO\",\"Anatomie și fiziologie umană, genetică și ecologie umană\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Da\",\"Nu\",\"Experimentat\",\"Neevaluat\",\"Calificativ\",\"Avansat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B1\",\"B2\",\"-\",\"B2\",\"B2\",6,15,,5,8,7,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,63,\"Promovat\",6,31",
        "C4,\"\",\"Teologie Ortodoxă\",\"Teologic\",\"Vocationala\",\"Zi\",\"\",1154,\"a XII-a A\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Istorie\",\"Geografie\",\"2014-2015\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Da\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Avansat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"A2\",\"A2\",\"A1\",\"A1\",\"A1\",8,05,,5,2,5,45,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,56,\"Promovat\",6,23",
        "C5,\"\",\"Filologie\",\"Uman\",\"Teoretica\",\"Zi\",\"\",1154,\"a XII-a XIIF\",\"Limba română (UMAN)\",\"\",\"Limba engleză\",\"Istorie\",\"Geografie\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Da\",\"Da\",\"Mediu\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B1\",\"B1\",\"-\",\"A2\",\"A2\",5,,5,5,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,45,\"Nepromovat\",5",
    ];

    // School 1408 (no candidate in session 1), 602 (two SIIIR codes in session 1) and 1340 (shares one of them with 602).
    private static readonly string[] BrokenRows =
    [
        "C6,\"\",\"Tehnician în gastronomie\",\"Servicii\",\"Tehnologica\",\"Zi\",\"\",1408,\"a XII-a A\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică TEHN\",\"Geografie\",\"2014-2015\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Incepator\",\"Absent\",\"Neevaluat\",\"Absent\",\"Absent\",\"A1\",\"A1\",\"-\",\"A1\",\"A1\",-2,,-2,-2,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,11,\"Absent\",",
        "C7,\"\",\"Științe ale Naturii\",\"Real\",\"Teoretica\",\"Zi\",\"\",602,\"a XII-a Y\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică ST-NAT\",\"Biologie vegetală și animală\",\"2012-2013\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Da\",\"Experimentat\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B1\",\"A2\",\"-\",\"A1\",\"A2\",7,1,,5,4,6,35,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,,\"Promovat\",6,28",
        "C8,\"\",\"Tehnician transporturi\",\"Tehnic\",\"Tehnologica\",\"Zi\",\"\",602,\"a XII-a Y\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică TEHN\",\"Biologie vegetală și animală\",\"2012-2013\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Da\",\"Da\",\"Experimentat\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Absent\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"A2\",\"B2\",\"A2\",\"A2\",\"B1\",-2,,5,5,15,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,38,\"Absent\",",
        "C9,\"\",\"Tehnician în activități economice\",\"Servicii\",\"Tehnologica\",\"Zi\",\"\",1340,\"a XII-a A\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică TEHN\",\"Geografie\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Da\",\"Mediu\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Promovat\",\"Neevaluat\",\"Nepromovat\",\"Promovat\",\"A2\",\"B1\",\"A1\",\"A2\",\"A2\",5,4,,4,2,5,4,\"Nu\",,\"Nu\",,\"Da\",4,\"Nu\",,45,\"Nepromovat\",",
    ];

    // Session 1 (UTF-16, tab-separated; only the columns read), the same candidates' rows as published.
    private const string Session1 =
        "Cod unic candidat \tUnitate (SIIIR)\tSTATUS\tMedie\r\n" +
        "C1\t3261101602\tNepromovat\t\r\n" +
        "C3\t3261101602\tNepromovat\t5,85\r\n" +
        "C4\t1561101783\tNepromovat\t\r\n" +
        "C7\t5261100799\tNepromovat\t\r\n" +
        "C8\t5261100781\tNepromovat\t5,18\r\n" +
        "C9\t5261100799\tNepromovat\t\r\n";

    private static T WithFiles<T>(IEnumerable<string> session2Rows, Func<string, string, T> use)
    {
        var dir = Directory.CreateTempSubdirectory("exam-map-");
        try
        {
            var session2 = Path.Combine(dir.FullName, "2015sesiuneaii.csv");
            var session1 = Path.Combine(dir.FullName, "bacinscriere2015sesiuneai00.csv");
            File.WriteAllText(session2, string.Join("\r\n", [Session2Header, .. session2Rows]) + "\r\n");
            File.WriteAllText(session1, Session1, System.Text.Encoding.Unicode);
            return use(session2, session1);
        }
        finally
        {
            dir.Delete(recursive: true);
        }
    }

    private static ExamSchoolCodeMap Link(string session2, string session1) =>
        ExamTables.Read(session2).Select(t => ExamSchoolCodeMap.Link(t, ExamTables.Read(session1))).Single()!;

    [Fact]
    public void Keeps_the_unquoted_school_number_when_a_row_is_realigned()
    {
        var rows = WithFiles(OneToOneRows, (s2, _) => ExamTables.ReadDelimited(s2).ToList());

        Assert.Equal(["1266", "1266", "1266", "1154", "1154"], rows.Skip(1).Select(r => r[7]));
        Assert.Equal(("Promovat", "6,31"), (rows[3][49], rows[3][50]));
    }

    [Fact]
    public void Maps_school_numbers_to_siiir_codes_through_the_candidates_of_session_1()
    {
        var (map, exam, issues) = WithFiles(OneToOneRows, (s2, s1) =>
        {
            var map = Link(s2, s1);
            var issues = new IssueLog();
            var exam = ExamTables.Read(s2).Select(t => ExamFileParser.ParseBaccalaureate(t, issues, "Bac session 2 2015", map.OneToOne)).Single()!;
            return (map, exam, issues);
        });

        Assert.True(map.IsOneToOne);
        Assert.Equal(new Dictionary<string, string> { ["1266"] = "3261101602", ["1154"] = "1561101783" }, map.OneToOne);
        Assert.Equal(new ExamTally(3, 2, 1, 0), exam.BySchool["3261101602"]);
        Assert.Equal(new ExamTally(2, 2, 1, 0), exam.BySchool["1561101783"]);
        Assert.Equal(new ExamTally(5, 4, 2, 0), exam.Total);
        Assert.Empty(issues.Issues); // both "Promovat" have an average of at least 6 once realigned
    }

    [Fact]
    public void Is_not_one_to_one_when_a_number_has_no_link_two_codes_or_a_code_shared_with_another_number()
    {
        var map = WithFiles([.. OneToOneRows, .. BrokenRows], Link);

        Assert.False(map.IsOneToOne);
        Assert.Equal(["1408"], map.Unlinked);
        Assert.Equal(["602"], map.Ambiguous);
        Assert.Equal(["1340", "602"], map.Shared["5261100799"]);
        Assert.Equal(["1154", "1266"], map.OneToOne.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(
            "5 school numbers (9 candidates): 2 map one-to-one (5 candidates); 1 have no candidate in the linked file (1 candidates) [number (candidates): 1408 (1)]; "
            + "1 are linked to more than one SIIIR code [number → SIIIR code (candidates linked): 602 → 5261100781 (1), 5261100799 (1)]; "
            + "1 SIIIR codes are linked from more than one number [SIIIR code ← number (candidates linked): 5261100799 ← 1340 (1), 602 (1)]",
            map.Describe());
    }

    [Fact]
    public void Ignores_a_file_with_siiir_codes()
    {
        IReadOnlyList<string[]> rows = [["Cod unic candidat", "Unitate (SIIIR)", "STATUS", "Medie"], ["C1", "3261101602", "Promovat", "7"]];

        Assert.Null(ExamSchoolCodeMap.Link(rows, []));
    }
}
