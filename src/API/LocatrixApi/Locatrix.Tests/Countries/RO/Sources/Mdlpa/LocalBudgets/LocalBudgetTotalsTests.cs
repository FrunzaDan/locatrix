using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// Totals that do not equal their parts in the Ministry's workbooks (agent C's finding, wave F3): what the reader fixes (an
/// unlabelled subtotal, a line a county sheet leaves out) and what it keeps as printed and reports (a total cell holding the
/// next column's amount).
/// </summary>
public class LocalBudgetTotalsTests
{
    // Real rows of "Venituri_si_cheltuieli_uat_anul_2017_(anexa_24).xlsx" (dpfbl.mdrap.ro, read 2026-12-06) and of
    // "Venituri si cheltuieli - anul 2008" (data.gov.ro package situatia-venituri-si-cheltuieli-uat-uri-1999-2014,
    // OGL-ROU-1.0, read 2026-12-06), as the workbook reader returns them; cells separated by '|'.
    // Rows 1–13 of county sheet "35" (Suceava): title, period, headings, budget codes, column numbers.
    private const string Suceava2017Header = """
        |||||||||||||||||||||||||||||||||||||||ANEXA nr. 24
        |Judeţul: SUCEAVA
        |Perioada: 31.12.2017

        |||||||||||SITUAŢIA PRIVIND EXECUŢIA VENITURILOR ŞI CHELTUIELILOR BUGETELOR LOCALE PE UNITĂŢI ADMINISTRATIV-TERITORIALE

        |||||||||||||||||||||||||||||||||||||||||- lei -

        DENUMIREA UNITĂŢILOR ADMINISTRATIV-TERITORIALE (în ordine alfabetică)|||VENITURI|VENITURI PROPRII|||Sume defalcate din TVA pentru finanţarea cheltuielilor descentralizate la nivelul judeţelor|Sume defalcate din TVA pentru finanţarea cheltuielilor descentralizate la nivelul comunelor, oraşelor, municipiilor,  sectoarelor şi municipiului Bucureşti|Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din TVA pentru finanţarea Programului de dezvoltare a infrastructurii şi a bazelor sportive din spaţiul rural|Sume defalcate din taxa pe valoarea adăugată pentru finanțarea învățământului particular sau confesional acreditat|Subvenţii|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari|Sume primite de la UE/alţi donatori în contul plăţilor efectuate şi prefinanţării aferente cadrului financiar 2014-2020|Alte venituri|CHELTUIELI|d i n   c a r e:  pe titluri de cheltuieli|||||||||||||d i n   c a r e:  pe parti si capitole de cheltuieli
        |||TOTALE||din care:||||||||||||TOTALE
        |||(col.2+5+...+14)|TOTAL|Cote defalcate din impozitul pe venit|Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale|||||||||||(col.16+17+...+28)|Cheltuieli de personal|Bunuri şi servicii|Dobânzi|Subvenţii|Transferuri între unităţi ale administraţiei publice|Alte transferuri|Proiecte cu finanţare din fonduri externe nerambursabile|Asistenţă socială|Proiecte cu finanţare din fonduri externe nerambursabile aferente cadrului financiar 2014-2020|Alte cheltuieli|Cheltuieli de capital|Operatiuni financiare|Plăţi  efectuate în anii precedenţi şi recuperate în anul curent|Servicii publice generale|Apărare, ordine publică şi siguranţă naţională|Învăţământ|Sănătate|Cultură, recreere şi religie|Asigurări şi asistenţă socială|Locuinte, servicii şi dezvoltare publică|Protectia mediului|Combustibili şi energie|Transporturi|Alte cheltuieli
        |||00.01.02|48.02|04.02.01|04.02.04|11.02.01|11.02.02|11.02.05|11.02.06|11.02.07|11.02.09|42.02|45.02|48.03||50.02|10|20|30|40|51|55|56|57|58|59|70|79|84|50.02|59.02|65.02|66.02|67.02|68.02|70.02|74.02|81.02|84.02
        A|||1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39
        """;

    // Rows 14–18: county total, section A, section B, the repeated heading and Municipiul Suceava.
    private const string Suceava2017Top = """
        TOTAL  JUDEŢ   (A+B+C+D)|||1816111791|613259476|243920137|85263626|133910000|571397673|12186000|170836481|0|4886400|201933797|-23041454|105580745|25162673|1699985187|789360387|285750050|7962403|29367886|119152451|7599243|12872469|168713226|23451567|29378199|205200726|26375964|-5199384|217603567|19804615|585918063|48568100|91186097|309319490|111921034|72014175|36901960|191084106|15663980
        A. Consiliul judeţean|||379570571|81173701|51728106|22967276|133910000|0|12186000|37591000|0|0|113410800|-1013252|475129|1837193|385567934|122745408|29619090|748094|0|90201026|0|3580325|118879506|401617|14525343|1507814|5221341|-1861630|27044469|578731|57789117|18978681|32910577|190047686|0|4714083|0|51881348|1623242|4437564
        B. Total  municipii|||498021956|242615855|117967176|2666432|0|214108388|0|11522000|0|4886400|22304464|2295153|84172|205524|497879020|252962715|107291062|4540555|29315786|23596334|5674033|8565965|12388780|377169|8086413|35005400|11862346|-1787538|43026536|13371108|207117521|23767624|29800331|36063204|47368264|22238213|36895960|37453617|776642
        Nr.    crt.|Cod SIRUTA
        01|146263|MUNICIPIUL SUCEAVA|272259591|143166994|74233093|696721|0|113425804|0|5063000|0|4691000|3549406|2295153|0|68234|271989969|135724423|57904505|3250942|24750087|3867172|4817801|8485858|6114753|324726|6068551|12552556|9390906|-1262311|21672541|8490080|111875526|3498891|18593907|19983373|21439651|15407180|32666129|18305207|57484
        """;

    // Rows 32–35: an unused town line, the section C subtotal and its first two towns.
    private const string Suceava2017Towns = """
        15|||0||||||||||||||0
        C. Total  oraşe|||185191724|65178920|19909739|9071848|0|89911463|0|13018000|0|0|15715684|-159376|0|1527033|184974900|100979240|33588062|851251|0|3078588|85596|149313|6847505|177938|774765|35710493|2920747|-188598|25291904|1901172|80196683|1716627|4348994|17538918|20118537|10013433|6000|19303815|4538817
        01|146584|ORASUL GURA HUMORULUI|38263803|19581242|6752924|373537|0|17712686|0|566000|0|0|114774|197242|0|91859|38668945|19830045|10533916|174148|0|265161|0|0|1505919|0|357884|4405967|1695300|-99395|3294973|761410|16011827|557327|976063|2807609|6576954|1643637|0|2106144|3933001
        02|146655|ORASUL SIRET|19524043|8509243|3865970|375411|0|10695701|0|564000|0|0|29737|-356618|0|81980|19480209|13547937|3792182|258437|0|83231|0|0|552472|177938|0|603775|488072|-23835|3359191|653750|9097067|242249|711133|2626101|563778|419158|6000|1801299|483
        """;

    // Rows 53–55: an unused town line, the communes' subtotal labelled only "09", and the first commune.
    private const string Suceava2017Communes = """
        08|||0||||||||||||||0
        09|||753327540|224291000|54315116|50558070|0|267377822|0|108705481|0|0|50502849|-24163979|105021444|21592923|631563333|312673024|115251836|1822503|52100|2276503|1839614|576866|30597435|22494843|5991678|132977019|6371530|-1361618|122240658|3953604|240814742|4105168|24126195|65669682|44434233|35048446|0|82445326|8725279
        01|146799|COMUNA ADINCATA|6996734|1861628|577187|511635|0|2478756|0|734000|0|0|1413896|0|508454||8279915|3480116|822162|14477|0|0|25500|0|177936|0|0|3661264|98460|0|1597690|0|3384045|42000|139361|667803|580766|1761524|0|97787|8939
        """;

    // Rows 1–18 of county sheet "41" (Vrancea): headings with no column for 11.02.04, county total, sections A and B, both municipalities.
    private const string Vrancea2008Top = """
        ||DIRECTIA GENERALA A FINANTELOR PUBLICE||||||||||||||||||||||||||||||||ANEXA nr. 24
        ||Judeţul: VRANCEA
        ||Perioada 01.01.2008-31.12.2008

        ||SITUATIA PRIVIND EXECUTIA VENITURILOR SI CHELTUIELILOR BUGETELOR LOCALE PE UNITATI ADMINISTRATIV-TERITORIALE



        |DENUMIREA UNITATILOR ADMINISTRATIV-TERITORIALE (in ordine alfabetica)||VENITURI|VENITURI PROPRII|||Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul judetelor si municipiului Bucuresti|Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul comunelor, oraselor, municipiilor si sectoarelor municipiului Bucuresti||Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din taxa pe valoarea adaugata pentru finantarea Programului de dezvoltare a infrastructurii din spatiul rural||Alte|CHELTUIELI|d i n   c a r e:  pe titluri de cheltuieli|||||||||d i n   c a r e:  pe parti si capitole de cheltuieli
        |||TOTALE||din care:|||||||||venituri|TOTALE
        |||(col.2+5+...+12)|TOTAL|Cote defalcate din impozitul pe venit|Sume alocate de consiliul judetean pentru echilibrarea bugetelor locale|||||||Subventii||(col.14+...+20)                   (col.21+...+29)|Cheltuieli de personal|Bunuri si servicii|Dobanzi|Subventii|Transferuri intre unitati ale administratiei publice|Alte transferuri|Asistenta sociala|Cheltuieli de capital|Alte cheltuieli|Servicii publice generale|Aparare, ordine publica si siguranta nationala|Invatamint|Sanatate|Cultura, recreere si religie|Asigurari si asistenta sociala|Servicii si dezvoltare publica, locuinte, mediu si ape|Combustibil si energie|Transporturi|Alte cheltuieli
        |||00.01.02|48.02|04.02.01|04.02.04|11.02.01|11.02.02||11.02.05|11.02.06|11.02.07|42.02||50.02|10|20|30|40|51|55|57|70||5100 02|6000 02|65.02|66.02|67.02|68.02|70.02|81.02|84.02
        |A||1|2|3|4|5|6||7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31
        |TOTAL  JUDET    (A+B+C+D)||749209215|178221255|81386113|29841575|37600000|186093651||93137849|128523982|19910009|103200447|2522022|737620903|280593939|115615065|4508641|20011064|16658210|53618926|64857754|175135038|6622266|105105765|7076657|207844001|1997412|31827677|152000306|64421515|22820826|142972819|1553925
        |A.|Consiliul judetean|246014045|26475419|17633657|8057226|37600000|||87455000|36285000||56695954|1502672|242268561|36286549|24320716|609450||6104115|52775155|29943960|89415052|2813564|19441233|712107|22370152|41748|9771923|86572435|490000||102868963
        |B.|Total  municipii|177467340|84082757|47831022|67993|0|73688398||0|3359752|0|16240379|96054|178097021|92720274|33628344|2224151|20001064|8465865|142715|7093034|13252396|569178|15836758|3318996|82001431|17082|11008302|14730659|23230507|22820826|4757391|375069
        |1|FOCSANI|149989079|73858257|43425643|50995||61369564|||973752||13786806|700|150619079|75148125|28958123|1888691|20001064|8373912|142715|5634055|10017087|455307|11608823|2929992|69190728|16033|8599415|12039657|19076703|22820826|3961833|375069
        |2|ADJUD|27478261|10224500|4405379|16998||12318834|||2386000||2453573|95354|27477942|17572149|4670221|335460||91953||1458979|3235309|113871|4227935|389004|12810703|1049|2408887|2691002|4153804||795558
        """;

    // Rows 33–34: the section C subtotal and its first town.
    private const string Vrancea2008Towns = """
        |C.|Total  orase|47275283|13681852|4354506|892415|0|16014320||500000|7985000|3464000|5223231|406880|47172017|21547656|9775094|1081171|0|66983|164606|2711538|11447819|377150|9903316|229877|15639837|365295|1729813|5013771|11646210|0|2364477|279421
        |1|MARASESTI|13656076|4494820|1705745|525061||6037560||500000|2042000||469787|111909|13628462|7981368|2893502|327800||19171||1395022|1005815|5784|3575360||4743908|63622|444792|2566454|746519||1487807
        """;

    // Rows 54–55: the section D subtotal and its first commune.
    private const string Vrancea2008Communes = """
        |D.|Total comune|278452547|53981227|11566928|20823941|0|96390933||5182849|80894230|16446009|25040883|516416|270083304|130039460|47890911|593869|10000|2021247|536450|25109222|61019771|2862374|59924458|2815677|87832581|1573287|9317639|45683441|29054798|0|32981988|899435
        |1|ANDREIASU DE JOS|3924359|342849|58563|156760||1034536||400000|1444000|551000|151974||3940858|1324508|444194|||60224||326581|1780202|5149|628967||1012009|54920|132363|451011|117950||1343103|200535
        """;

    // Row 55 (Vrancea) of the summary sheets "total municipii", "total orase" and "total comune", in that order.
    private const string Vrancea2008Summaries = """
        41|Vrancea||177467340|84082757|47831022|67993|0|73688398|0|0|3359752|0|16240379|96054|178097021|92720274|33628344|2224151|20001064|8465865|142715|7093034|13252396|569178|15836758|3318996|82001431|17082|11008302|14730659|23230507|22820826|4757391|375069
        41|Vrancea||47275283|13681852|4354506|892415|0|16014320|0|500000|7985000|3464000|5223231|406880|47172017|21547656|9775094|1081171|0|66983|164606|2711538|11447819|377150|9903316|229877|15639837|365295|1729813|5013771|11646210|0|2364477|279421
        41|Vrancea||278452547|53981227|11566928|20823941|0|96390933|0|5182849|80894230|16446009|25040883|516416|270083304|130039460|47890911|593869|10000|2021247|536450|25109222|61019771|2862374|59924458|2815677|87832581|1573287|9317639|45683441|29054798|0|32981988|899435
        """;

    // Row 34 of county sheet "31" (Prahova): Azuga, whose total expenditure (column 13) repeats "Alte venituri" (column 12).
    private const string Azuga2008 = """
        1|601|AZUGA|10340901|6225927|1521318|569236|0|1865062|0|0|1824097|362000|43815|20000|20000|3998654|2564239|114829|37440|145283|0|237191|1926780|-744|2217529|757794|2051765|144000|298419|449126|1672116|0|1432923|0
        """;

    // Row 55 of county sheet "19" (Giurgiu): Adunații-Copăceni, whose total expenditure (column 15) repeats personnel (column 16).
    private const string AdunatiiCopaceni2017 = """
        1|100781|COMUNA ADUNATII COPACENI|10931240|4112379|1311882|1154003|0|2904331|249900|1356000|0|0|7049|0|2130519|171062|3648175|3648175|2780804|0|0|0|0|0|813924|84690|120634|1325946|0|-10490|2293956|120963|2310150|8388|446988|847954|1554618|359969|0|675907|144790
        """;

    private static readonly BudgetLayout Layout2017 = LocalBudgetLayouts.ForYear("2017");
    private static readonly BudgetLayout Layout2008 = LocalBudgetLayouts.ForYear("2008");

    /// <summary>Real SIRUTA 2026-S1 entities: Suceava and Vrancea with some of their UATs.</summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO215", "RO", GeoLevels.Nuts3, "Suceava", "RO", RomanianCodes.Of(siruta: "332", nuts: "RO215", countyCode: "33")),
            new("RO226", "RO", GeoLevels.Nuts3, "Vrancea", "RO", RomanianCodes.Of(siruta: "396", nuts: "RO226", countyCode: "39")),
            new("RO_146263", "RO", GeoLevels.Lau, "Municipiul Suceava", "RO215", RomanianCodes.Of(siruta: "146263", lau: "RO_146263"), "municipiu", true),
            new("RO_146584", "RO", GeoLevels.Lau, "Oraș Gura Humorului", "RO215", RomanianCodes.Of(siruta: "146584", lau: "RO_146584"), "oraș", true),
            new("RO_146655", "RO", GeoLevels.Lau, "Oraș Siret", "RO215", RomanianCodes.Of(siruta: "146655", lau: "RO_146655"), "oraș", true),
            new("RO_146799", "RO", GeoLevels.Lau, "Adâncata", "RO215", RomanianCodes.Of(siruta: "146799", lau: "RO_146799"), "comună", false),
            new("RO_174744", "RO", GeoLevels.Lau, "Municipiul Focșani", "RO226", RomanianCodes.Of(siruta: "174744", lau: "RO_174744"), "municipiu", true),
            new("RO_174922", "RO", GeoLevels.Lau, "Oraș Mărășești", "RO226", RomanianCodes.Of(siruta: "174922", lau: "RO_174922"), "oraș", true),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(),
            RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private static List<string[]> Rows(params string[] blocks) =>
        blocks.SelectMany(b => b.Split('\n')).Select(l => l.Length == 0 ? [] : l.Split('|')).ToList();

    /// <summary>The amounts of a row from its first amount column, empty cells as 0.</summary>
    private static List<double> Amounts(string row, int first, int count) =>
        row.Split('|').Skip(first).Concat(Enumerable.Repeat("", count)).Take(count)
            .Select(c => c.Length == 0 ? 0 : double.Parse(c, CultureInfo.InvariantCulture)).ToList();

    private static double At(IReadOnlyList<double> values, BudgetLayout layout, string line) => values[layout.IndexOf(line)];

    private static Worksheet Suceava2017(string communes = Suceava2017Communes) =>
        new("35", Rows(Suceava2017Header, Suceava2017Top, Suceava2017Towns, communes));

    [Fact]
    public void Reads_a_subtotal_labelled_only_with_a_number_as_the_one_section_left_when_it_is_the_total_minus_the_others()
    {
        var sheet = LocalBudgetReader.ReadCountySheet(Suceava2017(), Layout2017, "2017");

        Assert.Equal("ABCDT", string.Concat(sheet.Subtotals.Keys.Order()));
        Assert.Equal(753327540, At(sheet.Subtotals['D'], Layout2017, "revenue"));      // row 54 of the sheet, labelled "09"
        Assert.Equal(631563333, At(sheet.Subtotals['D'], Layout2017, "expenditure"));
        Assert.Equal("BCCD", string.Concat(sheet.Rows.Select(r => r.Section)));        // Adâncata is a commune again
        Assert.Empty(sheet.UnnamedRows);
        Assert.Contains(sheet.Remarks, r => r.Contains("('09') has no section label", StringComparison.Ordinal) && r.Contains("read as section D", StringComparison.Ordinal));

        // County value (B + C + D) = county total − county council: 1,816,111,791 − 379,570,571.
        var issues = new LocalBudgetIssues();
        var edition = LocalBudgetSource.Match(new LocalBudgetWorkbook("2017", Layout2017, 1, [sheet], [], []), Geography(), issues, newest: false);
        Assert.Equal(1816111791d - 379570571, At(edition.Counties["RO215"], Layout2017, "revenue"));
        Assert.Equal(498021956d + 185191724 + 753327540, At(edition.Counties["RO215"], Layout2017, "revenue"));
        Assert.DoesNotContain(issues.Common.Issues, i => i.Message.Contains("county total (A+B+C+D)", StringComparison.Ordinal));
    }

    [Fact]
    public void Keeps_an_unnamed_row_apart_when_it_is_not_the_total_minus_the_other_sections()
    {
        var changed = Suceava2017Communes.Replace("09|||753327540|", "09|||753327541|", StringComparison.Ordinal);
        var sheet = LocalBudgetReader.ReadCountySheet(Suceava2017(changed), Layout2017, "2017");

        Assert.DoesNotContain('D', sheet.Subtotals.Keys);
        Assert.Equal('C', Assert.Single(sheet.UnnamedRows).Section);
    }

    [Fact]
    public void Takes_a_line_a_county_sheet_leaves_out_from_the_national_summary_rows_of_that_county()
    {
        var sheet = LocalBudgetReader.ReadCountySheet(new Worksheet("41", Rows(Vrancea2008Top, Vrancea2008Towns, Vrancea2008Communes)), Layout2008, "2008");
        Assert.True(double.IsNaN(At(sheet.Subtotals['B'], Layout2008, "vat_heating_systems_2006_2008"))); // no heading, no amounts

        // Without the summary sheets the county has no value for the line, and the national gap is reported.
        var alone = new LocalBudgetIssues();
        var without = LocalBudgetSource.Match(new LocalBudgetWorkbook("2008", Layout2008, 1, [sheet], [], []), Geography(), alone, newest: false);
        Assert.True(double.IsNaN(At(without.Counties["RO226"], Layout2008, "vat_heating_systems_2006_2008")));
        Assert.Contains(alone.Uat.Issues, i => i.Code == "value.national_incomplete" && i.Message.Contains("vat_heating_systems_2006_2008 (Vrancea)", StringComparison.Ordinal));

        // "total municipii", "total orase", "total comune": Vrancea's row gives 0 lei for 11.02.04 (column 7) in each.
        var rows = Vrancea2008Summaries.Split('\n').Select(r => new LocalBudgetSummaryRow("41", "Vrancea", Amounts(r, 3, Layout2008.Columns.Count))).ToList();
        LocalBudgetSummary[] summaries = [.. "BCD".Select((s, i) => new LocalBudgetSummary($"total {s}", s, null, [rows[i]]))];
        var issues = new LocalBudgetIssues();
        var edition = LocalBudgetSource.Match(new LocalBudgetWorkbook("2008", Layout2008, 1, [sheet], summaries, []), Geography(), issues, newest: false);

        var county = edition.Counties["RO226"];
        Assert.Equal(0, At(county, Layout2008, "vat_heating_systems_2006_2008"));
        Assert.Equal(177467340d + 47275283 + 278452547, At(county, Layout2008, "revenue"));         // the sheet's B + C + D, as before
        Assert.True(double.IsNaN(At(edition.Uats["RO_174744"], Layout2008, "vat_heating_systems_2006_2008"))); // Focșani: still no value
        Assert.Contains(issues.Uat.Issues, i => i.Code == "source.summary_value" && i.Message.Contains("vat_heating_systems_2006_2008 0 lei", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Uat.Issues, i => i.Code == "value.national_incomplete");
    }

    [Theory]
    [InlineData("2008", Azuga2008, "other_revenue_2007_2008")]           // Prahova towns 2008
    [InlineData("2017", AdunatiiCopaceni2017, "personnel")]               // Giurgiu communes 2017
    public void Says_when_a_total_expenditure_cell_holds_the_next_columns_amount(string year, string row, string neighbour)
    {
        var layout = LocalBudgetLayouts.ForYear(year);
        var checks = new LocalBudgetChecks(layout, 0.5, 2);
        var issues = new IssueLog();

        checks.CheckIdentities(Amounts(row, 3, layout.Columns.Count), "row", issues);

        var warning = Assert.Single(issues.Issues);
        Assert.Equal(IssueCodes.ValueInvalid, warning.Code);
        Assert.Contains($"same amount as the next column, {neighbour}", warning.Message, StringComparison.Ordinal);
    }
}
