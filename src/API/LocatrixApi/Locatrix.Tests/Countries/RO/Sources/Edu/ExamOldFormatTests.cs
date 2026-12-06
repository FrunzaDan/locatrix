using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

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
