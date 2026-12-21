using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusEducationTests
{
    // Real rows of INS's RPL2011 table 16 (sR_TAB_16.xls, read 2026-12-21), cells separated by '|' (column 3 is two merged
    // cells). ALBA has all its communes in the row "B. COMUNE", but the test geography holds only two of its towns, so the
    // sums of ALBA's towns and communes, and of the counties, are reported as differing (expected here).
    private const string Header2011 = """
        16. POPULATIA STABILA DE 10 ANI SI PESTE PE SEXE, DUPA NIVELUL DE EDUCATIE -
        JUDETE, MUNICIPII, ORASE, COMUNE

        MACROREGIUNEA REGIUNEA DE DEZVOLTARE JUDETUL|POPULATIA STABILA DE 10 ANI  SI PESTE   TOTAL|N I V E L U L    I N S T I T U T I E I     D E    I N V A T A M A N T    A B S O L V I T E||||||||||
        ||Superior|||Post- liceal  si de  maistri|Secundar||||Primar|Fara scoala absolvita|
        ||Total1|din care:|||Total|Superior||Inferior  (gimnazial)||Total|din care:
        |||Universitar  de  licenta||||Liceal|Profesional si de  ucenici||||Persoane analfabete2
        A|1|2|3||4|5|6|7|8|9|10|11

        """;

    private const string Romania2011 = """
        ROMANIA
             Ambele sexe|18022221|2591021|2263978||574043|11759627|4390759|2500655|4868213|2556286|541244|245387
             Masculin|8709638|1197690|1061034||278728|5960461|2125350|1665897|2169214|1053230|219529|83456
             Feminin|9312583|1393331|1202944||295315|5799166|2265409|834758|2698999|1503056|321715|161931
        """;

    private const string Alba2011 = """
        ALBA
        Ambele sexe|308551|39697|34676||10440|207915|78171|50239|79505|42171|8328|3194
        Masculin|151011|18604|16619||5584|105945|37163|34485|34297|17334|3544|1201
        Feminin|157540|21093|18057||4856|101970|41008|15754|45208|24837|4784|1993

        A. MUNICIPII SI ORASE
        Ambele sexe|178751|32518|28094||8203|116758|52485|28216|36057|17646|3626|1016
        Masculin|85803|15251|13499||4280|57296|24261|18448|14587|7385|1591|369
        Feminin|92948|17267|14595||3923|59462|28224|9768|21470|10261|2035|647
        """;

    private const string AlbaIulia2011 = """
        MUNICIPIUL ALBA IULIA
        Ambele sexe|57170|15938|13144||2771|33780|17343|8170|8267|3855|826|194
        Masculin|26933|7302|6208||1281|16316|7947|4997|3372|1644|390|77
        Feminin|30237|8636|6936||1490|17464|9396|3173|4895|2211|436|117
        """;

    private const string Aiud2011 = """
        MUNICIPIUL AIUD
        Ambele sexe|20810|3161|2831||1177|13929|6954|2950|4025|1974|569|218
        Masculin|10139|1530|1403||637|6955|3341|2065|1549|789|228|83
        Feminin|10671|1631|1428||540|6974|3613|885|2476|1185|341|135
        """;

    private const string Bucharest2011 = """
        MUNICIPIUL BUCURESTI
        Ambele sexe|1714535|577122|492471||66902|941220|519306|156488|265426|114285|15006|3342
        Masculin|784419|258232|223428||29102|445934|241531|93225|111178|44528|6623|1039
        Feminin|930116|318890|269043||37800|495286|277775|63263|154248|69757|8383|2303

        A. MUNICIPII SI ORASE
        Ambele sexe|1714535|577122|492471||66902|941220|519306|156488|265426|114285|15006|3342
        Masculin|784419|258232|223428||29102|445934|241531|93225|111178|44528|6623|1039
        Feminin|930116|318890|269043||37800|495286|277775|63263|154248|69757|8383|2303

        MUNICIPIUL BUCURESTI||||||||||||

        BUCURESTI SECTORUL 1
        Ambele sexe|205669|85317|72483||7664|97627|57489|12557|27581|13130|1931|325
        Masculin|92372|38685|33017||3077|44555|25616|7444|11495|5199|856|88
        Feminin|113297|46632|39466||4587|53072|31873|5113|16086|7931|1075|237

        B. COMUNE
        Ambele sexe|-|-|-||-|-|-|-|-|-|-|-
        Masculin|-|-|-||-|-|-|-|-|-|-|-
        Feminin|-|-|-||-|-|-|-|-|-|-|-
        """;

    private const string Footer2011 = """
        *  Număr redus de cazuri de observare (mai mic de 3)
        1) Inclusiv masterat si doctorat
        """;

    // Real rows of table 3.3 of RPL2021 (Tabel-3.03.1-si-Tabel-3.03.2.xlsx, uploaded 2023-08, read 2026-12-21).
    private const string Header2021 = """
        3.3.2 POPULATIA REZIDENTA DUPA LIMBA MATERNA SI NIVELUL DE EDUCATIE AL INSTITUTIEI DE INVATAMANT ABSOLVITE, PE JUDETE, LA 1 DECEMBRIE 2021

        MEDIU DE REZIDENTA SEXE LIMBA MATERNA|POPULATIA REZIDENTA TOTAL|CEL MAI INALT NIVEL DE EDUCATIE AL INSTITUTIEI DE INVATAMANT ABSOLVITE
        ||Superior||Postliceal si de maistri|Secundar||||Primar|Prescolar|Fara scoala absolvita||Nu este cazul (varsta sub 2 ani)
        ||Total| din care: Universitar de licenta||Total|Superior||Inferior (gimnazial)|||Total|din care: Persoane analfabete|
        ||||Postliceal și de maiștri|Total|Liceal|Profesional si de ucenici|Inferior (gimnazial)|Primar|Preșcolar|Total|Persoane analfabete|Nu este cazul (vârsta sub 2 ani)
        A|1|2|3|4|5|6|7|8|9|10|11|12|13

        """;

    private const string Romania2021 = """
        ROMÂNIA|19053815|3047113|2329713|739061|10991242|4617126|2929498|3444618|1878584|1156662|894217|134873|346936
        LIMBA MATERNA
        Româna|15153198|2588326|1925501|648836|8997368|3811781|2548926|2636661|1396242|748721|550127|36585|223578
        """;

    private const string Alba2021 = """
        ALBA|325941|47037|36835|12929|198434|84862|58851|54721|30177|17285|14627|1996|5452
        LIMBA MATERNA
        """;

    private const string Bucharest2021 = """
        MUNICIPIUL BUCURESTI|1716961|603370|426634|75931|734048|412208|139094|182746|93974|108363|70100|10391|31175
        LIMBA MATERNA
        """;

    // Table 1.03 of RPL2021: total, 0–4 and 5–9 years.
    private static readonly CensusRow RomaniaAges = new("ROMANIA", [19053815, 956715, 1023532]);
    private static readonly CensusRow AlbaAges = new("ALBA", [325941, 14802, 16164]);
    private static readonly CensusRow BucharestAges = new("MUNICIPIUL BUCURESTI", [1716961, 86179, 87941]);

    private static readonly string[] FourLevels = ["higher_education", "post_secondary", "upper_secondary", "lower_secondary_or_less"];

    private static List<string[]> Rows(params string[] blocks) =>
        blocks.SelectMany(b => b.Split('\n')).Select(l => l.Split('|')).ToList();

    private static double? Value(IEnumerable<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    private static List<Observation> Levels2011(IssueLog issues, string aiud = Aiud2011) =>
        [.. CensusEducationBuilder.Levels2011(
            CensusEducationTables.Read2011(Rows(Header2011, Romania2011, Alba2011, AlbaIulia2011, aiud, Bucharest2011, Footer2011), issues),
            TestGeography.Create(), issues)];

    [Fact]
    public void Finds_the_one_link_to_table_16_on_the_2011_results_page()
    {
        const string link = "https://www.recensamantromania.ro/wp-content/uploads/2021/11/sR_TAB_16.xls";
        const string other = "<a href=\"https://www.recensamantromania.ro/wp-content/uploads/2021/11/sR_TAB_15.xls\">15</a>";

        Assert.Equal(link, CensusEducationTables.FindTable2011($"{other}<a href=\"{link}\">16</a><a href=\"{link}\">xls</a>"));
        Assert.Throws<InvalidDataException>(() => CensusEducationTables.FindTable2011(other));
    }

    [Fact]
    public void Reads_the_places_of_2011_with_Bucharest_as_one_municipality()
    {
        var issues = new IssueLog();
        var table = CensusEducationTables.Read2011(Rows(Header2011, Romania2011, Alba2011, AlbaIulia2011, Aiud2011, Bucharest2011, Footer2011), issues);

        Assert.Equal(18022221, table.National.Values[0]);
        Assert.Equal(["ALBA", "MUNICIPIUL BUCURESTI"], table.Blocks.Select(b => b.County.Label));
        Assert.Equal(["MUNICIPIUL ALBA IULIA", "MUNICIPIUL AIUD"], table.Blocks[0].Localities.Select(l => l.Label));
        Assert.Empty(table.Blocks[1].Localities); // the sectors are only a check
        Assert.Contains(table.Subtotals, s => s.Parts.Any(p => p.Label == "BUCURESTI SECTORUL 1"));
        Assert.Empty(issues.Issues); // men and women add up in every row
    }

    [Fact]
    public void Publishes_the_levels_of_2011_per_municipality_county_and_country()
    {
        var issues = new IssueLog();
        var observations = Levels2011(issues);

        Assert.All(observations, o => Assert.Equal(("2011", null), (o.Period, o.Flag)));
        Assert.Equal(57170, Value(observations, "population_10_plus", "RO_1017"));
        Assert.Equal(15938, Value(observations, "higher_education", "RO_1017"));
        Assert.Equal(13144, Value(observations, "bachelor_level", "RO_1017"));
        Assert.Equal(2771, Value(observations, "post_secondary", "RO_1017"));
        Assert.Equal(17343 + 8170, Value(observations, "upper_secondary", "RO_1017"));
        Assert.Equal(8267 + 3855 + 826, Value(observations, "lower_secondary_or_less", "RO_1017"));
        Assert.Equal(194, Value(observations, "illiterate", "RO_1017"));
        Assert.Equal(39697, Value(observations, "higher_education", "RO121"));
        Assert.Equal(577122, Value(observations, "higher_education", "RO_179132"));
        Assert.Equal(577122, Value(observations, "higher_education", "RO321"));
        Assert.Equal(2591021, Value(observations, "higher_education", "RO"));

        // The four levels are the whole of the residents aged 10 and over.
        foreach (var geo in new[] { "RO", "RO121", "RO321", "RO_1017", "RO_1213", "RO_179132" })
        {
            Assert.Equal(Value(observations, "population_10_plus", geo), FourLevels.Sum(i => Value(observations, i, geo)));
        }

        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("ALBA IULIA", StringComparison.Ordinal));
    }

    [Fact]
    public void A_hidden_cell_of_2011_has_no_value_and_neither_has_a_group_that_needs_it()
    {
        var issues = new IssueLog();
        var aiud = Aiud2011.Replace("|1177|", "|*|", StringComparison.Ordinal).Replace("|1974|569|218", "|1974|*|*", StringComparison.Ordinal);
        var observations = Levels2011(issues, aiud);

        foreach (var hidden in new[] { "post_secondary", "less_than_primary", "illiterate", "lower_secondary_or_less" })
        {
            Assert.Null(Value(observations, hidden, "RO_1213"));
        }

        Assert.Equal(3161, Value(observations, "higher_education", "RO_1213"));
        Assert.Equal(1974, Value(observations, "primary", "RO_1213"));
        Assert.Contains(issues.Issues, i => i.Code == "value.confidential");
    }

    [Fact]
    public void Reports_men_and_women_that_do_not_add_up()
    {
        var issues = new IssueLog();
        Levels2011(issues, Aiud2011.Replace("|1531|", "|1530|", StringComparison.Ordinal).Replace("10139|1530|", "10139|1500|", StringComparison.Ordinal));

        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("MUNICIPIUL AIUD, higher_education: men and women add up to 3131, not to 3161", StringComparison.Ordinal));
    }

    [Fact]
    public void Rejects_tables_whose_layout_changed()
    {
        var issues = new IssueLog();
        Assert.Throws<InvalidDataException>(() => CensusEducationTables.Read2011(Rows(Header2011.Replace("gimnazial", "altceva", StringComparison.Ordinal), Romania2011), issues));
        Assert.Throws<InvalidDataException>(() => CensusEducationTables.Read2011(Rows(Header2011, Romania2011.Replace("Masculin", "Urban", StringComparison.Ordinal)), issues));
        Assert.Throws<InvalidDataException>(() => CensusEducationTables.Read2021(Rows(Header2021.Replace("|12|13", "|12", StringComparison.Ordinal), Romania2021)));
        Assert.Throws<InvalidDataException>(() => CensusEducationTables.Read2021(Rows(Header2021, Alba2021)));
    }

    [Fact]
    public void Replaces_the_names_SIRUTA_does_not_have_only_in_their_county_and_reports_each()
    {
        var issues = new IssueLog();
        CensusBlock County(string county) => new(new CensusRow(county, [1]), [new CensusRow("BRAZII", [1])]);
        var named = CensusEducationTables.WithSirutaNames(new CensusTableData(new CensusRow("ROMANIA", [2]), [County("ARAD"), County("IALOMITA")], []), issues);

        Assert.Equal(["BRAZII", "Rădulești"], named.Blocks.Select(b => b.Localities[0].Label));
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueCodes.GeoFuzzyMatch, IssueSeverity.Info), (issue.Code, issue.Severity));
        Assert.Contains("Law 150/2011", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Publishes_2021_for_counties_and_the_country_among_residents_aged_10_and_over()
    {
        var issues = new IssueLog();
        var (national, counties) = CensusEducationTables.Read2021(Rows(Header2021, Romania2021, Alba2021, Bucharest2021));
        var observations = CensusEducationBuilder.Levels2021(national, counties, RomaniaAges, [AlbaAges, BucharestAges], TestGeography.Create(), issues);

        Assert.Equal(["RO", "RO121", "RO321"], observations.Select(o => o.GeoId).Distinct().Order(StringComparer.Ordinal));
        Assert.All(observations, o => Assert.Equal(("2021", CensusEducationBuilder.BreakFlag), (o.Period, o.Flag)));
        Assert.Equal(325941 - 14802 - 16164, Value(observations, "population_10_plus", "RO121"));
        Assert.Equal(17073568, Value(observations, "population_10_plus", "RO"));
        Assert.Equal(3047113, Value(observations, "higher_education", "RO"));
        Assert.Equal(4617126 + 2929498, Value(observations, "upper_secondary", "RO"));
        Assert.Equal(6398, Value(observations, "less_than_primary", "RO121")); // 294,975 − 47,037 − 12,929 − 198,434 − 30,177
        Assert.Equal(54721 + 30177 + 6398, Value(observations, "lower_secondary_or_less", "RO121"));
        Assert.DoesNotContain(observations, o => o.IndicatorId == "illiterate");
        Assert.DoesNotContain(issues.Issues, i => i.Message.Contains("ALBA", StringComparison.Ordinal) || i.Message.Contains("BUCURESTI", StringComparison.Ordinal));

        // Only two of the counties are in the test: their sum is not INS's national value, and that is reported.
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("differs from the sum of the county rows", StringComparison.Ordinal));
    }

    [Fact]
    public void Leaves_a_county_without_age_bands_out_of_2021_and_says_so()
    {
        var issues = new IssueLog();
        var (national, counties) = CensusEducationTables.Read2021(Rows(Header2021, Romania2021, Alba2021, Bucharest2021));
        var observations = CensusEducationBuilder.Levels2021(national, counties, RomaniaAges, [BucharestAges], TestGeography.Create(), issues);

        Assert.DoesNotContain(observations, o => o.GeoId == "RO121");
        Assert.Contains(issues.Issues, i => i.Severity == IssueSeverity.Warning && i.Context == "RO121" && i.Message.Contains("ALBA: table 1.03 gives no residents aged 0–9", StringComparison.Ordinal));
    }

    [Fact]
    public void Reports_why_the_illiterates_of_2021_are_not_published()
    {
        var header = Header2021.Replace("3.3.2", "3.3.1", StringComparison.Ordinal);
        const string sexes = """
            Masculin|9245540|1351930|1055692|324692|5529127|2175605|1821931|1531591|800558|564099|496403|75110|178731
            Informatie nedisponibila|1221283|130209|121331|15734|577234|226673|98656|251905|153554|136329|157023|27724|51200
            Feminin|9808275|1695183|1274021|414369|5462115|2441521|1107567|1913027|1078026|592563|397814|59763|168205
            Informatie nedisponibila|1281095|164592|152833|21786|585070|250447|62980|271643|150125|189222|122148|59757|48152
            """; // the rows of the known mother tongues between them are left out here
        var (men, women) = CensusEducationTables.ReadIlliterates2021(Rows(header, sexes));

        Assert.Equal((new CensusIlliterates(75110, 27724), new CensusIlliterates(59763, 59757)), (men, women));
        var issues = new IssueLog();
        CensusEducationBuilder.ReportIlliterates(men, women, issues);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((CensusEducationBuilder.IlliteracyCode, IssueSeverity.Warning), (issue.Code, issue.Severity));
        Assert.Contains("59,763 illiterate women, of whom 6 have a known mother tongue, against 47,386 of 75,110 illiterate men", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_share_is_of_the_residents_aged_10_and_over_and_only_clear_ones_have_a_direction()
    {
        var shares = DatasetSpecs.Embedded.Of<RatioDatasetSpec>().Single(s => s.Id == "ro-census-education-shares").Ratios;

        Assert.Equal(
            [
                ("higher_education_share", "higher_education", (string?)IndicatorDirection.HigherIsBetter),
                ("post_secondary_share", "post_secondary", null),
                ("upper_secondary_share", "upper_secondary", null),
                ("lower_secondary_or_less_share", "lower_secondary_or_less", IndicatorDirection.LowerIsBetter),
                ("illiterate_share", "illiterate", IndicatorDirection.LowerIsBetter),
            ],
            shares.Select(s => (s.Indicator.Id, s.Numerator.Terms.Single().Input.IndicatorId, s.Indicator.Direction)));
        Assert.All(shares, s => Assert.Equal(
            (CensusEducationBuilder.Id, CensusEducationBuilder.Id, "population_10_plus", 100.0),
            (s.Numerator.Terms.Single().Input.DatasetId, s.Denominator.Terms.Single().Input.DatasetId, s.Denominator.Terms.Single().Input.IndicatorId, s.Scale)));
    }
}
