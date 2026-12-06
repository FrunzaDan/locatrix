using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.Domain.Build;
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
