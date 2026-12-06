using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusAgeTests
{
    // Real rows of INS's RPL2021 table 1.03 (Tabel-1.03_1.3.1-si-1.03.2.xls, sheet TAB. 1.03.2_RPL2021, read 2026-12-02),
    // as the workbook reader returns them; cells separated by '|'. Column 20 repeats the name, as in the source.
    private const string Header = """
         | | | | | | | | | | | | | | | | | | | |
        1.3.2 POPULATIA REZIDENTA DUPA GRUPA DE VARSTA, PE JUDETE SI MUNICIPII, ORASE, COMUNE, LA 1 DECEMBRIE 2021| | | | | | | | | | | | | | | | | | | |
         JUDET  MUNICIPIU, ORAS, COMUNA|POPULATIA REZIDENTA   TOTAL|G R U P A   D E   V A R S T A| | | | | | | | | | | | | | | | | | JUDET  MUNICIPIU, ORAS, COMUNA
         | |0 - 4| 5 - 9| 10 - 14|15 - 19|20 - 24|25 - 29|30 - 34|35 - 39|40 - 44|45 - 49|50 - 54|55 - 59|60 - 64|65 - 69|70 - 74|75 - 79|80 - 85|85 ani|
         | |ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|ani|si peste|
        A|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|A
         | | | | | | | | | | | | | | | | | | | |
        """;

    private const string AlbaCounty = "ALBA|325941|14802|16164|17521|16978|16192|15836|20341|20136|23956|25586|27652|19922|22865|23561|17772|11383|8759|6515|ALBA";
    private const string AlbaIulia = "MUNICIPIUL ALBA IULIA|64227|3220|3635|3684|2953|2521|2724|4531|4802|5482|5009|5064|3779|4819|4976|3372|1681|1157|818|MUNICIPIUL ALBA IULIA";
    private const string Aiud = "MUNICIPIUL AIUD|21307|810|929|1031|1009|999|956|1257|1299|1531|1722|1837|1405|1700|1889|1273|730|518|412|MUNICIPIUL AIUD";
    private const string CeruBacainti = "CERU-BACAINȚI|227|*|*|4|17|8|4|10|13|20|20|21|13|11|31|18|21|6|4|CERU-BACAINȚI";
    private const string Batrana = "BATRÂNA|88|*|*|*|*|-|-|6|*|10|5|8|4|6|10|13|5|5|4|BATRÂNA";
    private const string Bucharest = "MUNICIPIUL BUCURESTI|1716961|86179|87941|89899|71671|70987|92083|135370|140487|150886|128695|145330|79501|104852|118363|87593|50368|40649|36107|MUNICIPIUL BUCURESTI";
    private const string Blank = " | | | | | | | | | | | | | | | | | | | |";
    private const string Footer = """
                Sursa: INS, Recensământul populației și locuințelor din anul 2021, date definitive| | | | | | | | | | | | | | | | | | |
                * - valoare confidentiala| | | | | | | | | | | | | | | | | | | |
        """;

    // Sheet TAB. 1.03.1_RPL2021: the first ROMANIA row (both sexes).
    private const string Romania = "ROMANIA|19053815|956715|1023532|1093655|1039083|953291|959336|1244121|1244062|1451592|1466998|1665203|1010527|1219320|1263401|990031|615581|490250|367117|ROMANIA";

    private static List<string[]> Rows(params string[] lines) =>
        lines.SelectMany(l => l.Split('\n')).Where(l => l.Length > 0).Select(l => l.Split('|')).ToList();

    private static double? Value(List<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    [Fact]
    public void Reads_county_blocks_with_confidential_cells_as_missing_and_dashes_as_zero()
    {
        var blocks = CensusAgeBuilder.ReadBlocks(Rows(Header, AlbaCounty, AlbaIulia, CeruBacainti, Blank, Batrana, Blank, Footer));

        Assert.Equal(2, blocks.Count);
        Assert.Equal("ALBA", blocks[0].County.Label);
        Assert.Equal(["MUNICIPIUL ALBA IULIA", "CERU-BACAINȚI"], blocks[0].Localities.Select(l => l.Label));
        Assert.Equal(19, blocks[0].County.Values.Count);
        Assert.Null(blocks[0].Localities[1].Values[1]); // 0–4: "*"
        Assert.Equal(4, blocks[0].Localities[1].Values[3]);

        // BATRÂNA's block has no localities here; its 20–24 band is "-" (none).
        Assert.Empty(blocks[1].Localities);
        Assert.Equal(0, blocks[1].County.Values[5]);
    }

    [Fact]
    public void Rejects_a_table_whose_age_bands_changed()
    {
        var shifted = Header.Replace("|0 - 4|", "|0 - 9|", StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => CensusAgeBuilder.ReadBlocks(Rows(shifted, AlbaCounty)));
    }

    [Fact]
    public void Sums_the_age_bands_into_broad_groups_and_uses_INS_rows_for_county_and_country()
    {
        var issues = new IssueLog();
        var observations = CensusAgeBuilder.Match(
            CensusAgeBuilder.ReadBlocks(Rows(Header, AlbaCounty, AlbaIulia, Aiud, Blank, Bucharest, Blank, Footer)),
            CensusAgeBuilder.ReadNational(Rows(Header, Romania)), TestGeography.Create(), issues);

        // Alba Iulia: 3220 + 3635 + 3684; 4976 + 3372 + 1681 + 1157 + 818; the rest is 15–64.
        Assert.Equal(64227, Value(observations, "resident_population", "RO_1017"));
        Assert.Equal(10539, Value(observations, "population_0_14", "RO_1017"));
        Assert.Equal(41684, Value(observations, "population_15_64", "RO_1017"));
        Assert.Equal(12004, Value(observations, "population_65_plus", "RO_1017"));
        Assert.All(observations, o => Assert.Equal("2021", o.Period));

        // County and country values are INS's rows, not sums of the (here incomplete) localities.
        Assert.Equal(325941, Value(observations, "resident_population", "RO121"));
        Assert.Equal(19053815, Value(observations, "resident_population", "RO"));
        Assert.Equal(3726380, Value(observations, "population_65_plus", "RO"));

        // Bucharest: one row for the county and its single UAT.
        Assert.Equal(1716961, Value(observations, "resident_population", "RO321"));
        Assert.Equal(1716961, Value(observations, "resident_population", "RO_179132"));
        Assert.Equal(333080, Value(observations, "population_65_plus", "RO_179132"));

        // Two localities are not Alba's 78 UATs, and only 2 of 42 counties: both are reported.
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("Alba total", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("national value", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "geo.single_uat_county");
    }

    [Fact]
    public void Leaves_out_only_the_broad_group_with_a_confidential_band_and_reports_unmatched_places()
    {
        var issues = new IssueLog();
        var geography = Geography(new GeoEntity("RO_3841", "RO", GeoLevels.Lau, "Ceru-Băcăinți", "RO121", RomanianCodes.Of(siruta: "3841")));
        var observations = CensusAgeBuilder.Match(
            CensusAgeBuilder.ReadBlocks(Rows(Header, AlbaCounty, CeruBacainti, "COMUNA INEXISTENTA|1|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|-|1|X" /* not a real place: must be reported */, Blank, Footer)),
            CensusAgeBuilder.ReadNational(Rows(Header, Romania)), geography, issues);

        Assert.Equal(227, Value(observations, "resident_population", "RO_3841"));
        Assert.Null(Value(observations, "population_0_14", "RO_3841"));
        Assert.Equal(137, Value(observations, "population_15_64", "RO_3841"));
        Assert.Equal(80, Value(observations, "population_65_plus", "RO_3841"));
        Assert.Contains(issues.Issues, i => i is { Code: "value.confidential", Severity: IssueSeverity.Info, Context: "RO_3841" });
        Assert.Contains(issues.Issues, i => i is { Code: IssueCodes.GeoUnmatched, Severity: IssueSeverity.Warning } && i.Message.Contains("INEXISTENTA", StringComparison.Ordinal));
    }

    [Fact]
    public void Matches_renamed_communes_through_the_checked_list_and_reports_it()
    {
        var issues = new IssueLog();
        var geography = Geography(
            new GeoEntity("RO_4981", "RO", GeoLevels.Lau, "Întregalde", "RO121", RomanianCodes.Of(siruta: "4981")),
            new GeoEntity("RO_6592", "RO", GeoLevels.Lau, "Rimetea", "RO121", RomanianCodes.Of(siruta: "6592")));
        var observations = CensusAgeBuilder.Match(
            CensusAgeBuilder.ReadBlocks(Rows(Header, AlbaCounty,
                "ÂNTREGALDE|459|9|7|15|13|19|22|16|26|17|33|43|28|35|37|48|37|27|27|ÂNTREGALDE",
                "RÂMETEA|1015|14|26|46|45|35|61|54|57|84|85|95|66|56|90|72|43|52|34|RÂMETEA", Blank, Footer)),
            CensusAgeBuilder.ReadNational(Rows(Header, Romania)), geography, issues);

        Assert.Equal(459, Value(observations, "resident_population", "RO_4981"));
        Assert.Equal(1015, Value(observations, "resident_population", "RO_6592"));
        Assert.Equal(2, issues.Issues.Count(i => i is { Code: IssueCodes.GeoFuzzyMatch, Severity: IssueSeverity.Info }));
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("matches no UAT", StringComparison.Ordinal));
    }

    [Fact]
    public void Finds_the_table_link_on_the_results_page()
    {
        // Excerpt of https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/ (read 2026-12-02).
        const string Html = """
            <p>1.3. <strong>Populaţia rezidentă pe sexe şi grupe de vârstă</strong> (Sexe, Grupe de vârstă, Macroregiuni, Regiuni de dezvoltare, Județe, Municipii, orașe și comune*) &#8211; <strong><a href="https://www.recensamantromania.ro/wp-content/uploads/2023/05/Tabel-1.03_1.3.1-si-1.03.2.xls"><span style="color: #ff6600;">Tabel 1.03_1.3.1 si 1.03.2</span></a></strong></p>
            <p>1.4. <strong>Populaţia rezidentă pe vârste şi ani de naştere</strong> &#8211; <a href="https://www.recensamantromania.ro/wp-content/uploads/2023/05/Tabel-1.04.xls">Tabel 1.04</a></p>
            """;

        var url = CensusAgeBuilder.FindTable(Html, "1.03");

        Assert.Equal("https://www.recensamantromania.ro/wp-content/uploads/2023/05/Tabel-1.03_1.3.1-si-1.03.2.xls", url);
        Assert.Equal("2023-05", CensusAgeBuilder.UploadMonth(url));
        Assert.Throws<InvalidDataException>(() => CensusAgeBuilder.FindTable(Html, "7.12"));
    }

    private static GeographyReference Geography(params GeoEntity[] uats) => new("RO", "TEST", "test://siruta",
    [
        new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
        new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
        .. uats,
    ]);
}
