using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusTableTests
{
    // Real rows of INS's RPL2021 table 5.29 (Tabel_5.29.xlsx, uploaded 2024-08, read 2026-12-04), cells separated by '|'.
    // The county, urban, rural and national rows are set to the sums of the two test UATs (Alba Iulia, Aiud), as the test
    // geography has only those; the UAT and Bucharest rows are INS's.
    private const string Header529 = """
        5.29. POPULATIA REZIDENTA ACTIVA SI INACTIVA PE JUDETE, MEDII DE REZIDENTA SI LOCALITATI, LA 1 DECEMBRIE 2021
        JUDET|MEDIU DE REZIDENTA|LOCALITATE|POPULATIA REZIDENTA TOTAL|P O P U L A T I A     A C T I V A|||P O P U L A T IA     I N A C T I V A
        ||||TOTAL|Populatia ocupata Total|Someri Total|TOTAL|Elevi/Studenti|Pensionari|Casnice|Intretinuti de alte persoane|Intretinuti de stat sau de organizatii private|Intretinuti din alte surse|Alta situatie economica

        A |B|C|1|2|3|4|5|6|7|8|9|10|11|12
        """;

    private const string AlbaIulia529 = "||MUNICIPIUL ALBA IULIA|64227|31555|30818|737|32672|11570|14708|1281|3503|158|211|1241";
    private const string Aiud529 = "||MUNICIPIUL AIUD|21307|9451|9034|417|11856|3248|5955|827|960|186|173|507";
    private const string Urban529 = "|Urban||85534|41006|39852|1154|44528|14818|20663|2108|4463|344|384|1748";
    private const string Bucharest529 = "MUNICIPIUL BUCURESTI|||1716961|897436|879379|18057|819525|277205|372505|26605|101417|2232|4545|35016";
    private const string Footer529 = """
                Sursa: INS, Recensământul populației și locuințelor din anul 2021, date definitive
                * - valoare confidentiala
        """;

    // Real rows of table 1.06, sheet "tab 1.6.2" (1.06_1.06.1-si-1.06.2.xls, uploaded 2023-06, read 2026-12-04); the ALBA
    // and ROMANIA rows are the sums of the two test UATs and Bucharest.
    private const string Header106 = """
        1.6.2. POPULATIA REZIDENTA DUPA LOCUL NASTERII, PE SEXE, JUDETE SI MUNICIPII, ORASE, COMUNE, LA 1 DECEMBRIE 2021
          MEDIU DE REZIDENTA  JUDET MUNICIPIU, ORAS, COMUNA|POPULATIA REZIDENTA   TOTAL|L O C U L    N A S T E R I I    I N:
        ||LOCALITATEA DE RECENZARE|ALTA LOCALITATE DIN JUDETUL DE RECENZARE|||ALT JUDET|||ALTA TARA
        |||TOTAL|Urban|Rural|TOTAL|Urban|Rural|TOTAL|Alta tara UE|Alta tara din afara UE
        A|1|2|3|4|5|6|7|8|9|10|11

        """;

    private const string Alba106 = "ALBA|85534|44271|19487|8278|11209|20012|14752|5260|1764|1327|437";
    private const string AlbaIulia106 = "MUNICIPIUL ALBA IULIA|64227|30937|15704|7074|8630|16104|12031|4073|1482|1101|381";
    private const string Aiud106 = "MUNICIPIUL AIUD|21307|13334|3783|1204|2579|3908|2721|1187|282|226|56";
    private const string Bucharest106 = "MUNICIPIUL BUCURESTI|1716961|988742|-|-|-|690895|432231|258664|37324|9801|27523";
    private const string Footer106 = """
                Sursa: INS, Recensământul populației și locuințelor din anul 2021, date definitive
                *-valoare confidentiala
        """;

    private static List<string[]> Rows(params string[] lines) =>
        lines.SelectMany(l => l.Split('\n')).Select(l => l.Split('|')).ToList();

    private static string Sum(string a, string b, string label, int labelColumns)
    {
        var x = a.Split('|').Skip(labelColumns).Select(v => double.Parse(v, CultureInfo.InvariantCulture));
        var y = b.Split('|').Skip(labelColumns).Select(v => double.Parse(v, CultureInfo.InvariantCulture));
        return label + "|" + string.Join('|', x.Zip(y, (p, q) => (p + q).ToString(CultureInfo.InvariantCulture)));
    }

    private static double? Value(List<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    [Fact]
    public void Finds_tables_whose_file_names_have_no_Tabel_prefix_or_an_underscore()
    {
        const string html = """
            <a href="https://www.recensamantromania.ro/wp-content/uploads/2023/06/1.06_1.06.1-si-1.06.2.xls">1.06</a>
            <a href="https://www.recensamantromania.ro/wp-content/uploads/2024/08/Tabel_5.29.xlsx">5.29</a>
            <a href="https://www.recensamantromania.ro/wp-content/uploads/2024/08/Tabel_5.30.xlsx">5.30</a>
            <a href="https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-7.1.xlsx">7.1</a>
            <a href="https://www.recensamantromania.ro/wp-content/uploads/2026/02/RPL2021_Tabel-7.12.xlsx">7.12</a>
            """;

        Assert.EndsWith("/1.06_1.06.1-si-1.06.2.xls", CensusTableBuilder.FindTableFile(html, "1.06"), StringComparison.Ordinal);
        Assert.EndsWith("/Tabel_5.29.xlsx", CensusTableBuilder.FindTableFile(html, "5.29"), StringComparison.Ordinal);
        Assert.EndsWith("/RPL2021_Tabel-7.1.xlsx", CensusTableBuilder.FindTableFile(html, "7.1"), StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => CensusTableBuilder.FindTableFile(html, "5.31"));
    }

    [Fact]
    public void Reads_table_5_29_with_urban_and_rural_rows_and_checks_every_sum()
    {
        var county = Sum(AlbaIulia529, Aiud529, "JUDETUL ALBA||", 3);
        var romania = Sum(county, Bucharest529, "R O M A N I A||", 3);
        var rows = Rows(Header529, romania, Urban529, county, Urban529, AlbaIulia529, Aiud529, Bucharest529, Footer529);

        var geography = TestGeography.Create();
        var table = CensusTableBuilder.Read(rows, KindSpecs.Census("ro-census-2021-activity"), geography);
        var issues = new IssueLog();
        var observations = CensusTableBuilder.Match(table, KindSpecs.Census("ro-census-2021-activity"), geography, issues);

        Assert.Equal(2, table.Blocks.Count);
        Assert.Equal(64227, Value(observations, "resident_population", "RO_1017"));
        Assert.Equal(737, Value(observations, "unemployed", "RO_1017"));
        Assert.Equal(1241, Value(observations, "other_inactive", "RO_1017"));
        Assert.Equal(85534, Value(observations, "resident_population", "RO121"));
        Assert.Equal(897436, Value(observations, "active_population", "RO_179132"));
        Assert.Equal(897436, Value(observations, "active_population", "RO321"));
        Assert.Equal(1716961 + 85534, Value(observations, "resident_population", "RO"));

        // Only the national urban row (here the Alba one) does not add up; Caraș-Severin has no rows.
        var warnings = issues.Issues.Where(i => i.Severity == IssueSeverity.Warning).ToList();
        Assert.Contains(warnings, w => w.Message.StartsWith("ROMANIA urban + rural", StringComparison.Ordinal));
        Assert.DoesNotContain(warnings, w => w.Message.Contains("ALBA", StringComparison.Ordinal) && w.Code == IssueCodes.ValueInvalid);
    }

    // Real header and rows of table 5.30 (Tabel_5.30.xlsx, read 2026-12-26); the county, area and national rows are sums of the two test UATs.
    private const string Header530 = """
        5.30. POPULATIA REZIDENTA OCUPATA PE ACTIVITATI ALE ECONOMIEI NATIONALE, JUDETE, MEDII DE REZIDENTA SI LOCALITATI, LA 1 DECEMBRIE 2021
        JUDET|MEDIU DE REZIDENTA|LOCALITATE|POPULATIA REZIDENTA OCUPATA TOTAL|A C T I V I T A T I
        ||||Agricultura, silvicultura si pescuit|Industria extractiva|Industria prelucratoare|Productia|Distributia apei|Constructii|Comert cu ridicata si cu amanuntul|Transport si depozitare|Hoteluri|Informatii|Intermedieri|Tranzactii|Activitati profesionale|Servicii administrative|Administratie publica si aparare|Invatamant|Sanatate si asistenta sociala|Spectacole|Alte activitati ale economiei nationale
        A |B|C|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20
        """;

    private const string AlbaIulia530 = "||MUNICIPIUL ALBA IULIA|30818|317|148|7784|251|426|2781|5919|2610|626|563|540|58|1159|439|2079|1925|2116|346|731";
    private const string Aiud530 = "||MUNICIPIUL AIUD|9034|323|30|2638|110|166|978|1409|800|173|102|69|7|176|115|611|575|537|32|183";

    [Fact]
    public void Adds_columns_up_into_groups_and_marks_a_group_with_a_hidden_cell()
    {
        var spec = KindSpecs.Census("ro-census-2021-employment-by-activity");
        var county = Sum(AlbaIulia530, Aiud530, "JUDETUL ALBA||", 3);
        var hidden = Aiud530.Replace("|1409|800|173|102|69|7|", "|1409|800|173|102|69|*|", StringComparison.Ordinal);
        var rows = Rows(Header530, county.Replace("JUDETUL ALBA", "R O M A N I A", StringComparison.Ordinal), county, county.Replace("JUDETUL ALBA|", "|Urban", StringComparison.Ordinal), AlbaIulia530, hidden);

        var issues = new IssueLog();
        var observations = CensusTableBuilder.Match(CensusTableBuilder.Read(rows, spec, TestGeography.Create()), spec, TestGeography.Create(), issues);

        Assert.Equal(20, spec.Columns);
        Assert.Equal(148 + 7784 + 251 + 426, Value(observations, "employed_industry", "RO_1017"));
        Assert.Equal(2079 + 1925 + 2116, Value(observations, "employed_public_services", "RO_1017"));
        var services = Assert.Single(observations, o => o.IndicatorId == "employed_trade_services" && o.GeoId == "RO_1213");
        Assert.Equal(1409 + 800 + 173 + 102 + 69 + 176 + 115 + 32 + 183, services.Value);
        Assert.Equal(CensusTableBuilder.AtLeastFlag, services.Flag);
        Assert.Single(observations, o => o.Flag is not null);
        Assert.Contains(issues.Issues, i => i.Code == CensusConfidentialGaps.Code && i.Message.Contains("column 1: 7 persons in 1 of 2 UATs", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid);
    }

    [Fact]
    public void Repairs_a_county_row_whose_name_stands_on_its_urban_row_and_reports_it()
    {
        var spec = KindSpecs.Census("ro-census-2021-employment-by-activity");
        var county = Sum(AlbaIulia530, Aiud530, "b||", 3); // Galați's row in the real file
        var urban = Sum(AlbaIulia530, Aiud530, "JUDETUL ALBA|Urban|", 3);
        var rows = Rows(Header530, Sum(AlbaIulia530, Aiud530, "R O M A N I A||", 3), county, urban, AlbaIulia530, Aiud530);

        var issues = new IssueLog();
        var observations = CensusTableBuilder.Match(CensusTableBuilder.Read(rows, spec, TestGeography.Create()), spec, TestGeography.Create(), issues);

        Assert.Equal(317 + 323, Value(observations, "employed_farming", "RO121"));
        Assert.Contains(issues.Issues, i => i.Code == "source.label_repaired" && i.Message.Contains("JUDETUL ALBA", StringComparison.Ordinal));
        var broken = Rows(Header530, Sum(AlbaIulia530, Aiud530, "R O M A N I A||", 3), county, urban.Replace("ALBA", "NICAIERI", StringComparison.Ordinal), AlbaIulia530);
        Assert.Throws<InvalidDataException>(() => CensusTableBuilder.Read(broken, spec, TestGeography.Create()));
    }

    [Fact]
    public void Reads_the_first_block_of_table_5_16_down_to_the_counties()
    {
        // Real rows of Tabel_5.16-1.xlsx (read 2026-12-26); the region and national rows are Alba's, the only county of the block here.
        const string alba = "137135|93683|30420|26057|4363|7847|7058|789|3941|1244";
        var geography = WithRegion();
        var rows = Rows(
            "5.16. POPULATIA REZIDENTA OCUPATA DUPA LOCALIZAREA GEOGRAFICA A LOCULUI DE MUNCA",
            "JUDET|TOTAL|LOCUL DE MUNCA SITUAT IN:||||||||Fara un loc de munca fix",
            "||LOCALITATEA DE RECENZARE|ALTA LOCALITATE DIN JUDETUL DE RECENZARE|||ALT JUDET DECAT CEL DE RECENZARE|||ALTA TARA|",
            "A|1|2|3|4|5|6|7|8|9|10", "ROMANIA||||||||||", "  Ambele sexe|" + alba, " MACROREGIUNEA 1|" + alba, "  CENTRU|" + alba, "   ALBA|" + alba,
            "  Masculin|74602|48329|17550|15002|2548|5125|4577|548|2531|1067", "   ALBA|74602|48329|17550|15002|2548|5125|4577|548|2531|1067");

        var spec = KindSpecs.Census("ro-census-2021-commuting-county");
        var issues = new IssueLog();
        var observations = CensusTableBuilder.Match(CensusTableBuilder.Read(rows, spec, geography), spec, geography, issues);

        Assert.Equal(30420, Value(observations, "works_elsewhere_in_county", "RO121"));
        Assert.Equal(7847, Value(observations, "works_in_other_county", "RO12"));
        Assert.Equal(3941, Value(observations, "works_abroad", "RO"));
        Assert.Equal(15, observations.Count);
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid || i.Message.Contains("UATs have no row", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_the_first_block_of_a_table_by_urban_and_rural_places()
    {
        // Table 8.23's headings (cut) and Alba's row (read 2026-12-26): ROMANIA has the values itself, and the urban block follows.
        const string alba = "161868|0|104307|77640|4000|100|22000|900|0|0|0|0|866|500|1500|6000|50|60|45000|200|0|0|0|0|1500|9000|6000";
        var geography = WithRegion();
        var rows = Rows(
            "8.23. LOCUINTE CONVENTIONALE DUPA MODUL DE INCALZIRE",
            "JUDET|LOCUINTE CONVENTIONALE TOTAL|termoficare|centrala termica proprie|aragaz cu:|soba (semineu) cu:|nu exista incalzire deloc",
            "A|" + string.Join('|', Enumerable.Range(1, 27)), "ROMANIA|" + alba, " MACROREGIUNEA 1|" + alba, "  CENTRU|" + alba, "   ALBA|" + alba,
            "URBAN|" + alba.Replace("161868", "90000", StringComparison.Ordinal), "   ALBA|" + alba.Replace("161868", "90000", StringComparison.Ordinal));

        var spec = KindSpecs.Census("ro-census-2021-heating-county");
        var observations = CensusTableBuilder.Match(CensusTableBuilder.Read(rows, spec, geography), spec, geography, new IssueLog());

        Assert.Equal(161868, Value(observations, "dwellings_heating_total", "RO121"));
        Assert.Equal(45000, Value(observations, "dwellings_heating_wood_stove", "RO121"));
        Assert.Equal(6000, Value(observations, "dwellings_heating_none", "RO"));
    }

    private static GeographyReference WithRegion()
    {
        var known = TestGeography.Create();
        GeoEntity[] entities = [.. known.Entities, new("RO12", "RO", GeoLevels.Nuts2, "Centru", "RO", RomanianCodes.Of(nuts: "RO12"))];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    [Fact]
    public void Rejects_a_table_5_29_whose_columns_changed()
    {
        var changed = Header529.Replace("Pensionari", "Pensii", StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => CensusTableBuilder.Read(Rows(changed, "R O M A N I A|||1|1|1|0|0|0|0|0|0|0|0|0"), KindSpecs.Census("ro-census-2021-activity"), TestGeography.Create()));
    }

    [Fact]
    public void Reads_table_1_06_by_county_rows_with_confidential_cells_and_dashes()
    {
        var aiudHidden = Aiud106.Replace("|56", "|*", StringComparison.Ordinal);
        var romania = Sum(Alba106, Bucharest106.Replace("-", "0", StringComparison.Ordinal), "ROMANIA", 1);
        var rows = Rows(Header106, romania, Alba106, AlbaIulia106, aiudHidden, Bucharest106, Footer106);

        var geography = TestGeography.Create();
        var table = CensusTableBuilder.Read(rows, KindSpecs.Census("ro-census-2021-birthplace"), geography);
        var issues = new IssueLog();
        var observations = CensusTableBuilder.Match(table, KindSpecs.Census("ro-census-2021-birthplace"), geography, issues);

        Assert.Equal(["ALBA", "MUNICIPIUL BUCURESTI"], table.Blocks.Select(b => b.County.Label));
        Assert.Equal(["MUNICIPIUL ALBA IULIA", "MUNICIPIUL AIUD"], table.Blocks[0].Localities.Select(l => l.Label));
        Assert.Equal(30937, Value(observations, "born_here", "RO_1017"));
        Assert.Equal(1482, Value(observations, "born_abroad", "RO_1017"));
        Assert.Null(Value(observations, "born_outside_eu", "RO_1213"));
        Assert.Equal(226, Value(observations, "born_in_eu", "RO_1213"));
        Assert.Equal(0, Value(observations, "born_in_county", "RO_179132"));
        Assert.Equal(37324, Value(observations, "born_abroad", "RO_179132"));
        Assert.Equal(437, Value(observations, "born_outside_eu", "RO121"));
        Assert.Contains(issues.Issues, i => i.Code == "value.confidential" && i.Message.StartsWith("born_outside_eu: 1 places", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid);
    }

    [Fact]
    public void Reports_a_row_whose_columns_do_not_add_up()
    {
        var wrong = AlbaIulia106.Replace("|1101|381", "|1100|381", StringComparison.Ordinal);
        var romania = Sum(Alba106, Bucharest106.Replace("-", "0", StringComparison.Ordinal), "ROMANIA", 1);
        var geography = TestGeography.Create();
        var issues = new IssueLog();
        CensusTableBuilder.Match(
            CensusTableBuilder.Read(Rows(Header106, romania, Alba106, wrong, Aiud106, Bucharest106, Footer106), KindSpecs.Census("ro-census-2021-birthplace"), geography),
            KindSpecs.Census("ro-census-2021-birthplace"), geography, issues);

        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("columns 10 + 11 (1481) differ from column 9 (1482)", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("ALBA column 10", StringComparison.Ordinal));
    }
}
