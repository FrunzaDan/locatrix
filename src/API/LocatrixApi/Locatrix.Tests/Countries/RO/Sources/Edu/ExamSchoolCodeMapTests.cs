using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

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
    internal static readonly string[] OneToOneRows =
    [
        "C1,\"\",\"Științe ale Naturii\",\"Real\",\"Teoretica\",\"Zi\",\"\",1266,\"a XII-a XII SN\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică ST-NAT\",\"Chimie anorganică TEO Nivel I/II     \",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Da\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Experimentat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Nepromovat\",\"A2\",\"B1\",\"-\",\"A2\",\"A2\",6,05,,5,4,05,\"Nu\",,\"Nu\",,\"Nu\",,\"Da\",4,35,75,\"Nepromovat\",",
        "C2,\"\",\"Filologie\",\"Uman\",\"Teoretica\",\"Zi\",\"\",1266,\"a XII-a XII FI\",\"Limba română (UMAN)\",\"\",\"Limba engleză\",\"Istorie\",\"Geografie\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Nu\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Absent\",\"Neevaluat\",\"Absent\",\"Absent\",\"A2\",\"A2\",\"-\",\"B1\",\"B1\",-2,,-2,-2,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,45,\"Absent\",",
        "C3,\"\",\"Matematica-Informatica\",\"Real\",\"Teoretica\",\"Zi\",\"\",1266,\"a XII-a XII MI\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Matematică MATE-INFO\",\"Anatomie și fiziologie umană, genetică și ecologie umană\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Da\",\"Nu\",\"Experimentat\",\"Neevaluat\",\"Calificativ\",\"Avansat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B1\",\"B2\",\"-\",\"B2\",\"B2\",6,15,,5,8,7,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,63,\"Promovat\",6,31",
        "C4,\"\",\"Teologie Ortodoxă\",\"Teologic\",\"Vocationala\",\"Zi\",\"\",1154,\"a XII-a A\",\"Limba română (REAL)\",\"\",\"Limba engleză\",\"Istorie\",\"Geografie\",\"2014-2015\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Da\",\"Nu\",\"Da\",\"Nu\",\"Avansat\",\"Neevaluat\",\"Calificativ\",\"Avansat\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"A2\",\"A2\",\"A1\",\"A1\",\"A1\",8,05,,5,2,5,45,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,56,\"Promovat\",6,23",
        "C5,\"\",\"Filologie\",\"Uman\",\"Teoretica\",\"Zi\",\"\",1154,\"a XII-a XIIF\",\"Limba română (UMAN)\",\"\",\"Limba engleză\",\"Istorie\",\"Geografie\",\"2013-2014\",\"Da\",\"Nu\",\"Da\",\"Da\",\"Nu\",\"Nu\",\"Da\",\"Da\",\"Mediu\",\"Neevaluat\",\"Calificativ\",\"Mediu\",\"Promovat\",\"Neevaluat\",\"Promovat\",\"Promovat\",\"B1\",\"B1\",\"-\",\"A2\",\"A2\",5,,5,5,\"Nu\",,\"Nu\",,\"Nu\",,\"Nu\",,45,\"Nepromovat\",5",
    ];

    // School 1408 (no candidate in session 1), 602 (two SIIIR codes in session 1) and 1340 (shares one of them with 602).
    internal static readonly string[] BrokenRows =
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

    internal static T WithFiles<T>(IEnumerable<string> session2Rows, Func<string, string, T> use)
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
