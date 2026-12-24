using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

public class LocalBudgetTests
{
    // Real rows of MDLPA's "Situația veniturilor și cheltuielilor - 2024.xlsx" (data.gov.ro package
    // politici-fiscale-si-bugetare-locale, read 2026-12-03), as the workbook reader returns them; cells separated by '|',
    // line breaks inside heading cells replaced by spaces.
    // Rows 1–13 of county sheet "1" (Alba): title, period, headings, budget codes and the column numbers. Empty lines are empty rows.
    private const string Header = """
        ||||||||||||||||||||||||||||||||||||||||||||||||||ANEXA nr. 24
        |Judeţul: ALBA
        |Perioada: 31.12.2024

        ||||||||||||||SITUAŢIA PRIVIND EXECUŢIA VENITURILOR ŞI CHELTUIELILOR BUGETELOR LOCALE PE UNITĂŢI ADMINISTRATIV-TERITORIALE

        ||||||||||||||||||||||||||||||||||||||||||||||||||||- lei -

        DENUMIREA UNITĂŢILOR ADMINISTRATIV-TERITORIALE (în ordine alfabetică)|||VENITURI|VENITURI PROPRII||||||Sume defalcate din TVA pentru finanţarea cheltuielilor descentralizate la nivelul judeţelor|Sume defalcate din TVA pentru finanţarea cheltuielilor descentralizate la nivelul comunelor, oraşelor, municipiilor,  sectoarelor şi municipiului Bucureşti|Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din TVA pentru finanţarea Programului de dezvoltare a infrastructurii şi a bazelor sportive din spaţiul rural|Sume defalcate din taxa pe valoarea adăugată pentru finanțarea învățământului particular sau confesional acreditat|Transferuri voluntare, altele decat subventiile|Venituri din valorificarea unor bunuri |Subvenţii de la bugetul de stat|Subvenţii de la alte administratii|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari|Alte sume primite de la UE|Sume primite de la UE/alţi donatori în contul plăţilor efectuate şi prefinanţării aferente cadrului financiar 2014-2020|Alte venituri|CHELTUIELI|d i n   c a r e:  pe titluri de cheltuieli|||||||||||||||d i n   c a r e:  pe parti si capitole de cheltuieli
        |||TOTALE||din care:|||||||||||||||||||TOTALE
        |||(col.2+5+...+14)|TOTAL|Cote defalcate din impozitul pe venit|Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale|Sume repartizate din Fondul la dispozitia Consiliului Judetean|Sume repartizate pentru finantarea institutiilor de spectacole si concerte|Sume repartizate Cons Jud Ilfov|||||||||||||||(col.16+17+...+28)|Cheltuieli de personal|Bunuri şi servicii|Dobânzi|Subvenţii|Transferuri între unităţi ale administraţiei publice|Alte transferuri|Proiecte cu finanţare din fonduri externe nerambursabile|Asistenţă socială|Proiecte cu finanţare din fonduri externe nerambursabile aferente cadrului financiar 2014-2020|Alte cheltuieli|Proiecte cu finantare din sumele reprezentând asistenţa financiară nerambursabilă aferentă PNRR|Proiecte cu finantare din sumele aferente componentei de împrumut a PNRR|Cheltuieli de capital|Operatiuni financiare|Plăţi  efectuate în anii precedenţi şi recuperate în anul curent|Servicii publice generale|Apărare, ordine publică şi siguranţă naţională|Învăţământ|Sănătate|Cultură, recreere şi religie|Asigurări şi asistenţă socială|Servicii şi dezvoltare publică, locuințe, mediu și ape|Protectia mediului|Actiuni generale economice, comerciale si de munca |Combustibili şi energie|Agricultura, silvicultura, piscicultura si vanatoare |Transporturi|Alte actiuni economice 
        |||00.01.02|49.90|04.02.01|04.02.04|04.02.05|04.02.06|04.02.07|11.02.01|11.02.02|11.02.05|11.02.06|11.02.07|11.02.09|37.02|39.02|42.02|43.02|45.02|46.02|48.02||50.02|10|20|30|40|51|55|56|57|58|59|60|61|70|79|85|50.02|59.02|65.02|66.02|67.02|68.02|70.02|74.02|80.02|81.02|83.02|84.02|87.02
        A|||1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37|38|39|40|41|42|43|44|45|46|47|48|49|50
        """;

    // Alba (sheet "1"): county total, county council, the four municipalities (complete section B), section C with its first
    // town only, section D with Ciugud only.
    private const string AlbaTotal = "TOTAL  JUDEŢ   (A+B+C+D)|||2109325065|799832779|377908355|67829705|37496452|4277000|0|111057884|224185897|28748810|240771870|0|6711961|1624717|5687125|438451841|74104096|78520367|0|105314843|0|2092392165|460523093|360495806|22320047|31077346|151079120|20788854|162078329|118020613|64987731|65989467|43849595|81051209|469490465|47126642|-6486152|322118167|41174317|220078734|46107858|194915058|353997153|262365293|108569587|611344|0|16835046|522255671|3363937";

    private const string AlbaCouncil = "A. Consiliul judeţean|||471110222|103676757|72674684|10174607|0|4277000|0|111057884|0|18000000|68998000|0|0|50000|27160|71532291|886927|54657949|0|42250414||442141360|65297560|95480893|3045830|0|37157422|6532813|108649223|8320029|4336051|39710757|889930|950549|63541058|9556064|-1326819|46628530|3108763|5258593|14322415|68930609|98713792|5758348|2469626|0|0|0|196135577|815107";

    private const string AlbaMunicipalities = "B. Total  municipii|||658082126|358416225|211464441|0|8234012|0|0|0|80283367|700000|31499000|0|5887961|439800|1635121|92029823|29981279|9252060|0|49592611|0|651495426|146807530|98176230|13669883|28096928|98580100|10992274|35047511|36793717|26767581|8656185|18542447|41957023|67887549|22009790|-2489322|87934361|23170691|100300351|16606825|66616312|98666882|140812618|15918270|0|0|1261074|100208042|0";

    private const string RepeatedHeading = "Nr.    crt.|Cod SIRUTA";

    private const string AlbaIulia = "1|1017|ALBA  IULIA|360835146|193020460|118408580|0|2208482|0|0|0|39762916|0|20999000|0|4675946|64500|276681|53768856|18271904|3964816|0|26306748||362888158|79927284|62431717|6877268|28016893|23654539|9520013|16453214|18679228|22545610|4887289|12277487|27621151|36290706|15088938|-1383179|37749445|16043733|68090048|7084911|38215267|51888782|77902918|12267430|0|0|1261074|52384550|0";

    private const string Aiud = "2|1213|AIUD|67467476|33835475|19189292|0|2008510|0|0|0|14136482|200000|3350000|0|0|12500|32725|4119495|7342529|3396433|0|1074562||64543611|23902842|5543417|936954|80035|8979543|0|17484757|5729022|1190|299423|0|464889|631095|618500|-128056|10975305|1626962|8269902|2460646|2963728|14658054|7019740|428280|0|0|0|16140994|0";

    private const string Blaj = "3|1348|BLAJ|101346919|50162468|26870797|0|2008510|0|0|0|10481597|500000|4400000|0|0|0|1173172|26123551|3689580|1890811|0|4098912||102652808|15380610|13242024|3520179|0|16324927|113272|911449|5355976|56000|1332964|4692938|13870983|23489058|4570000|-207572|21810674|1417541|9198754|1170848|18028390|9646923|10522251|2279505|0|0|0|28577922|0";

    private const string Sebes = "4|1874|SEBES|128432585|81397822|46995772|0|2008510|0|0|0|15902372|0|2750000|0|1212015|362800|152543|8017921|677266|0|0|18112389||121410849|27596794|16959072|2335482|0|49621091|1358989|198091|7029491|4164781|2136509|1572022|0|7476690|1732352|-770515|17398937|4082455|14741647|5890420|7408927|22473123|45367709|943055|0|0|0|3104576|0";

    private const string AlbaTowns = "C. Total  oraşe|||225527635|100304644|45105123|6372361|7709920|0|0|0|36691485|1375000|22441820|0|342000|317185|446559|43000157|7764925|12376481|0|913938|0|229816205|70001930|30307022|4544163|0|13986161|1516140|18150562|19756144|8866572|2940946|7181215|18578729|24947339|9638162|-598880|44337643|7834687|39050489|9686403|15414004|42275743|36624699|6205414|0|0|186031|28058605|142487";

    private const string Abrud = "1|1151|ABRUD|24062675|7411289|3682681|28978|1108560|0|0|0|3166978|150000|3108220|0|0|11842|24182|10919789|1845671|2226628|0|-4777742||28807382|7479142|1981679|203541|0|857850|0|4365410|1722572|128295|279942|3672980|6548217|1124467|482513|-39226|6412472|537734|10958572|2433914|294874|3721543|3185383|0|0|0|166031|1096859|0";

    private const string AlbaCommunes = "D. Total comune|||754605082|237435153|48664107|51282737|21552520|0|0|0|107211045|8673810|117833050|0|482000|817732|3578285|231889570|35470965|2233877|0|12557880|0|768939174|178416073|136531661|1060171|2980418|1355437|1747627|231033|53150723|25017527|14681579|17236003|19564908|313114519|5922626|-2071131|143217633|7060176|75469301|5492215|43954133|114340736|79169628|83976277|611344|0|15387941|197853447|2406343";

    private const string Ciugud = "14|1071|CIUGUD|25813909|15237816|4220014|0|383560|0|0|0|2303898|350000|1000000|0|0|128500|2667425|5612236|0|0|0|1181459||21608425|3240900|3967267|154771|358352|30000|140757|0|1499829|0|1341730|1461796|777223|6617504|2054485|-36189|3254391|7265|2703730|100295|2013788|2430942|3849858|751718|0|0|39712|6447615|9111";

    // Bucharest (sheet "42", complete): every row from the county total to section D (unused numbered lines left out).
    private const string Bucharest = """
        TOTAL  JUDEŢ   (A+B+C+D)|||16759363981|12443195478|4835003243|5108413657|0|0|0|0|1274153812|0|263576464|0|245576628|2497900|11084841|1522484321|320148585|128631172|7629158|428907089|122563374|17228952331|2120016725|3706375292|637635095|2590744342|1744190728|283760512|386609834|1291022038|42080329|459821504|90969303|879533280|2663684456|452211427|-119702534|2627124431|313696732|2211499362|663339355|1691713531|2457405087|1605090450|1409593154|0|1344543775|3958061|2900946743|41650
        A. Consiliul judeţean|||0|||||||||||||||||||||0
        B. Total  municipii|||16759363981|12443195478|4835003243|5108413657|0|0|0|0|1274153812|0|263576464|0|245576628|2497900|11084841|1522484321|320148585|128631172|7629158|428907089|122563374|17228952331|2120016725|3706375292|637635095|2590744342|1744190728|283760512|386609834|1291022038|42080329|459821504|90969303|879533280|2663684456|452211427|-119702534|2627124431|313696732|2211499362|663339355|1691713531|2457405087|1605090450|1409593154|0|1344543775|3958061|2900946743|41650
        Nr.    crt.|Cod SIRUTA
        1|179132| Bucuresti|6478669635|5170465151|4835003243|0|0|0||0|114237840|0|50500000|0|0|2487900|9284904|494910590|233430490|126543337|5950017|179580936|100563374|6593533395|424387954|385998627|268118070|2586199800|921133950|34981681|383259584|502546810|1544518|278154308|3683887|20468|769620931|111228205|-77345398|749239414|72645266|51226060|500349590|554908156|696079840|257576833|112029699|0|1344543775|3958061|2250935051|41650
        2|179141|sector 1|1434018986|1175727580||661036091|||||198160000||||54424045|2000|1165515|3497926|45565|127635||2034235||1570340182|316470492|704744815|20389798||110328977|55501527|28895|129164095||65978788|6297400||84175929|83413185|-6153719|129268883|53607663|485139025|140508890|98314268|303312392|91627542|246815860||||21745659
        3|179150|Sector 2|1702129985|1246932734||863037276|||||229333084||13859000||23996498|8000|42408|103915425|6833|1720257|1674077|80684077||1776524992|347073834|424120719|40629752||333377664|24911173|33334|128311193|29277544|54763261|19530960|67916131|264311206|48437788|-6169567|202385501|63158361|521532733|2003058|222156147|353462607|89808614|204498206||||117519765
        4|179169|Sector 3|2289390801|1537675531||1151693145|||||199919233||18956000||81102343||507756|338623764|1538483||5064|111570383||2296964336|313208688|544339254|101911123||165044871|81264343||146862187|172017|39905874|10724284|225432829|649616084|22158598|-3675816|734093548|3024686|534100192|162454|216558597|272726388|216548626|178356843||||141393002
        5|179178|Sector 4|2014865504|1161560721||789349130|||||168170610||121650628||23197052||16171|495443960|40035306|52905||4754322||2097875679|172174190|694915590|84191319|||23197155||112268672|73329|2617079|50236143|514415719|381649620|79806834|-17669971|227979341|17069015|262069368|2446034|230989309|206142772|623875065|278541834||||248762941
        6|179187| Sector 5|1127925267|892008770||709759992|||||160466583||40840836||10309000||56062|25450993||||-1150915|0|1178089274|223449828|555899546|74929057||17589028|10309000||130098876|240734|4280286|443023|211049|135369840|31289444|-6020437|362099583|43562055|82277096|17741322|138611249|259064318|103320541|165538992||||5874118
        7|179196| Sector 6|1712363803|1258824991||933538023|||||203866462||17770000||52547690||12025|60641663|45091908|187038||51434051|22000000|1715624473|323251739|396356741|47465976|4544542|196716238|53595633|3288021|141770205|10772187|14121908|53606|71537084|378940846|75877373|-2667626|222058161|60629686|275154888|128007|230175805|366616770|222333229|223811720||||114716207
        C. Total  oraşe|||0|0|0|0||0||0|0|0|0|0|||0||0||0|0|0|0
        D. Total comune|||0|0|0|0||0||0|0|0|0|0|||0||0||0|0|0|0
        """;

    // Botoșani (sheet "7") row 39: a commune named in section C (towns) with no amount; its real row is in section D.
    private const string BotosaniEmptyRow = "6|36373|CONSILIUL LOCAL BRAESTI|0|||||||||||||||||||||0";

    // Bacău (sheet "4") row 21: an unnumbered line of section B with only a negative column 1 (not in the Ministry's subtotal).
    private const string BacauUnnamedRow = "4|||-2401655|||||||||||||||||||||0";

    private static readonly string[] Sectors = ["179141", "179150", "179169", "179178", "179187", "179196"];

    // Real rows of "Venituri si cheltuieli - anul 1999" (data.gov.ro package situatia-venituri-si-cheltuieli-uat-uri-1999-2014,
    // OGL-ROU-1.0, read 2026-12-03), county sheet "01 Alba": title, headings, column numbers, the county total, section A,
    // section B (complete but for two unused lines), and a few rows of sections C and D. Amounts in millions of old lei; the
    // sheet states no unit (the other 41 sheets of the year state "milioane lei").
    private const string Alba1999 = """
        |JUDEŢUL : ALBA

        SITUAŢIA VENITURILOR ŞI CHELTUIELILOR REALIZATE
        LA 31 DECEMBRIE 1999, PE COMUNE, ORAŞE, MUNICIPII ŞI LA NIVELUL CONSILIULUI JUDEŢEAN

        Localitatea||VENITURI TOTALE|Venituri proprii|Cote def.      din imp.        pe salarii|Sume defalcate         din imp.           pe salarii|Sume def.        pt. energie termică|Subv. pt. stingere obligaţii|Subv. pt. investitii din surse externe|Alte venituri|CHELTUIELI   TOTALE|Chelt. de personal|Chelt. mat. şi servicii|Subvenţii|Chelt. de capital|Alte chelt.|NUMĂR POPULAŢIE
        |0|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15

        |T O T A L    J U D E Ţ|297831.9|130725.9|93616.5|53583.4|3334.8|13409.4|0|3161.899999999998|289586.4|80455.09999999999|116320.00000000001|32650.899999999998|47476.40000000001|12683.99999999999|401687
        A.|Consiliul judetean|53746.9|11898.9|26253|13395||||2200|52224.5|19044.6|14795|1495|8950|7939.9000000000015|0
        B.|Total  municipii|113665.2|58719.399999999994|36931.4|5831|1486|10571.3|0|126.09999999999468|113117.4|15353.5|57856.50000000001|21119.399999999998|17628.9|1159.0999999999913|123511
        1|ALBA IULIA|76451.7|40133.4|26477.2|2942|602.5|6296.6||-5.4569682106375694E-12|76140.9|7542.2|42259.4|13049.5|12659.6|630.1999999999953|72405
        2|AIUD|22391.7|10302.8|5471.4|2357|482.8|3777.7||1.8189894035458565E-12|22389.8|4657.1|9659.7|5424.1|2531.8|117.09999999999582|29172
        3|BLAJ|14821.8|8283.2|4982.8|532|400.7|497||126.09999999999832|14586.7|3154.2|5937.4|2645.8|2437.5|411.8000000000002|21934
        4|||||||||0||||||0
        C.|Total  orase|69793.7|36289.700000000004|20281.7|8535.4|1848.8|2838.1|0|2.7640112421067897E-12|64481.9|15396.199999999997|24492.600000000002|8868.3|14194.2|1530.5999999999983|113323
        1|ABRUD|5576.8|1641.2|1386.2|2029|461|59.4||5.471179065352771E-13|5576.1|2091|2649.9|633.9|144.2|57.10000000000031|7011
        D.|TOTAL COMUNE|60626.100000000006|23817.9|10150.400000000001|25822|0|0|0|835.8000000000001|59762.60000000001|30660.8|19175.900000000005|1168.2|6703.300000000001|2054.4|164853
        14|CIUGUD|1579.6999999999998|1272.1|61.6|234||||12|1564.6999999999998|406.2|117|0|1016.4|25.1|2469
        22|GALDA|7077.3|957.7|294.6|5825||||0|7067.099999999999|4284.4|2185.7|123.8|451.2|22|4669
        """;

    /// <summary>Real SIRUTA 2026-S1 entities and links: Alba, some of its UATs, Bucharest and its six sectors.</summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO_1017", "RO", GeoLevels.Lau, "Municipiul Alba Iulia", "RO121", RomanianCodes.Of(siruta: "1017", lau: "RO_1017"), "municipiu", true),
            new("RO_1213", "RO", GeoLevels.Lau, "Municipiul Aiud", "RO121", RomanianCodes.Of(siruta: "1213", lau: "RO_1213"), "municipiu", true),
            new("RO_1071", "RO", GeoLevels.Lau, "Ciugud", "RO121", RomanianCodes.Of(siruta: "1071", lau: "RO_1071"), "comună", false),
            new("RO_1455", "RO", GeoLevels.Lau, "Oraș Câmpeni", "RO121", RomanianCodes.Of(siruta: "1455", lau: "RO_1455"), "oraș", true),
            new("RO_4366", "RO", GeoLevels.Lau, "Galda De Jos", "RO121", RomanianCodes.Of(siruta: "4366", lau: "RO_4366"), "comună", false),
            new("RO_4525", "RO", GeoLevels.Lau, "Gârda De Sus", "RO121", RomanianCodes.Of(siruta: "4525", lau: "RO_4525"), "comună", false),
            new("RO_179132", "RO", GeoLevels.Lau, "Municipiul București", "RO321", RomanianCodes.Of(siruta: "179132", lau: "RO_179132"), "municipiu", true),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, Sectors.ToDictionary(s => s, _ => "179132"),
            RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private static List<string[]> Rows(params string[] blocks) =>
        blocks.SelectMany(b => b.Split('\n')).Select(l => l.Length == 0 ? [] : l.Split('|')).ToList();

    private static string BucharestHeader => Header
        .Replace("|Judeţul: ALBA", "|MUNICIPIUL BUCURESTI", StringComparison.Ordinal)
        .Replace("|||00.01.02|49.90|", "|||49.90|48.02|", StringComparison.Ordinal);

    private static readonly BudgetLayout Layout2024 = LocalBudgetLayouts.ForYear("2024");

    private static Worksheet AlbaSheet(params string[] extra) => new("1", Rows(
        [Header, AlbaTotal, AlbaCouncil, AlbaMunicipalities, RepeatedHeading, AlbaIulia, Aiud, Blaj, Sebes, AlbaTowns, Abrud, .. extra, AlbaCommunes, Ciugud]));

    private static Worksheet BucharestSheet() => new("42", Rows(BucharestHeader, Bucharest));

    private static LocalBudgetSheet Read2024(Worksheet sheet) => LocalBudgetReader.ReadCountySheet(sheet, Layout2024, "2024");

    private static LocalBudgetEdition Match2024(LocalBudgetIssues issues, params LocalBudgetSheet[] sheets) =>
        LocalBudgetSource.Match(new LocalBudgetWorkbook("2024", Layout2024, 1, sheets, [], []), Geography(), issues, newest: true);

    private static double At(IReadOnlyList<double> values, string line, BudgetLayout? layout = null) => values[(layout ?? Layout2024).IndexOf(line)];

    private static double Headline(IReadOnlyList<double> values, string indicator, BudgetLayout? layout = null) =>
        LocalBudgetBuilder.ValuesOf(LocalBudgetView.Headline, layout ?? Layout2024, values).Single(v => v.Indicator == indicator).Value;

    [Theory]
    [InlineData("Situația veniturilor și cheltuielilor - 2024.xlsx", "2024")]
    [InlineData("Situatia veniturilor si cheltuielilor - 2025.xlsx", "2025")]
    [InlineData("Venituri si cheltuieli - anul 1999", "1999")]
    [InlineData("Venituri si cheltuieli - anul 2014", "2014")]
    [InlineData("Populația definitivă a României la 1 ianuarie 2024.xlsx", null)]
    [InlineData(null, null)]
    public void Finds_the_year_of_a_budget_resource(string? name, string? year) =>
        Assert.Equal(year, LocalBudgetSource.YearOf(name));

    [Fact]
    public void Every_year_has_one_layout_and_every_line_one_meaning()
    {
        foreach (var year in Enumerable.Range(1999, 27).Select(y => y.ToString(System.Globalization.CultureInfo.InvariantCulture)))
        {
            var layout = LocalBudgetLayouts.ForYear(year);
            Assert.Contains(year, layout.Years);
            Assert.True(layout.Has("revenue") && layout.Has("expenditure"), year);
            Assert.Equal(layout.Columns.Count, layout.Columns.Select(c => c.Id).Distinct().Count());
        }

        // A line id keeps one heading across the years it appears in; a changed line gets its own id.
        Assert.All(LocalBudgetLayouts.All.SelectMany(l => l.Columns).GroupBy(c => c.Id), g => Assert.Single(g.Select(c => (c.Heading, c.Group, c.Within)).Distinct()));
        Assert.Equal(50, Layout2024.Columns.Count);

        // Column counts of the Ministry's tables 2015–2023 (dpfbl.mdrap.ro workbooks, sheet "1", read 2026-12-06).
        Assert.Equal(
            [36, 39, 39, 39, 40, 40, 40, 42, 49],
            Enumerable.Range(2015, 9).Select(y => LocalBudgetLayouts.ForYear(y.ToString(System.Globalization.CultureInfo.InvariantCulture)).Columns.Count));
        Assert.Equal(Layout2024.Columns, LocalBudgetLayouts.ForYear("2025").Columns); // 2025: the 2024 columns in stacked sheets
        Assert.Throws<InvalidDataException>(() => LocalBudgetLayouts.ForYear("2026"));
    }

    [Fact]
    public void Reads_a_county_sheet_by_its_headings_and_sections()
    {
        var sheet = Read2024(AlbaSheet());

        Assert.Equal("1", sheet.Number);
        Assert.Equal("ABCDT", string.Concat(sheet.Subtotals.Keys.Order()));
        Assert.Equal(["ALBA  IULIA", "AIUD", "BLAJ", "SEBES", "ABRUD", "CIUGUD"], sheet.Rows.Select(r => r.Name));
        Assert.Equal("BBBBCD", string.Concat(sheet.Rows.Select(r => r.Section)));
        Assert.Equal("lei", sheet.Unit);
        Assert.Empty(sheet.Problems ?? []);

        var albaIulia = sheet.Rows[0];
        Assert.Equal("1017", albaIulia.Siruta);
        Assert.Equal(50, albaIulia.Values.Count);
        Assert.Equal(360835146, At(albaIulia.Values, "revenue"));           // column 1
        Assert.Equal(193020460, At(albaIulia.Values, "own_revenue"));       // column 2
        Assert.Equal(118408580, At(albaIulia.Values, "income_tax_shares")); // column 3, 04.02.01
        Assert.Equal(362888158, At(albaIulia.Values, "expenditure"));       // column 22
        Assert.Equal(36290706, At(albaIulia.Values, "capital"));            // column 35
        Assert.Equal(2208482, At(albaIulia.Values, "county_fund"));         // column 5, 04.02.05
        Assert.Equal(-4777742, At(sheet.Rows[4].Values, "eu_amounts_2014_2020")); // Abrud, column 20, negative in the source
    }

    [Fact]
    public void Reads_empty_cells_as_zero_and_keeps_rows_with_no_amount_apart()
    {
        var sheet = Read2024(AlbaSheet(BotosaniEmptyRow));

        var empty = Assert.Single(sheet.EmptyRows);
        Assert.Equal("CONSILIUL LOCAL BRAESTI", empty.Name);
        Assert.Equal('C', empty.Section);
        Assert.DoesNotContain(sheet.Rows, r => r.Siruta == "36373");
    }

    [Fact]
    public void Keeps_an_unnamed_line_with_an_amount_apart()
    {
        var rows = Rows(Header, AlbaTotal, AlbaCouncil, AlbaMunicipalities, AlbaIulia, BacauUnnamedRow, AlbaTowns, AlbaCommunes);
        var sheet = Read2024(new Worksheet("1", rows));

        var unnamed = Assert.Single(sheet.UnnamedRows);
        Assert.Equal('B', unnamed.Section);
        Assert.Equal(-2401655, unnamed.Values[0]);
    }

    [Fact]
    public void Rejects_a_column_whose_heading_and_code_both_changed()
    {
        var changed = Header.Replace("Cheltuieli de personal", "Cheltuieli materiale", StringComparison.Ordinal)
            .Replace("||50.02|10|20|", "||50.02|11|20|", StringComparison.Ordinal);
        var error = Assert.Throws<InvalidDataException>(() => Read2024(new Worksheet("1", Rows(changed, AlbaTotal))));
        Assert.Contains("column 23", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_a_column_by_its_code_when_only_the_heading_differs_and_says_so()
    {
        // Bihor 2013: a heading copied from the next column over a column whose budget code is right.
        var changed = Header.Replace("Cheltuieli de personal", "Cheltuieli materiale", StringComparison.Ordinal);
        var sheet = Read2024(new Worksheet("1", Rows(changed, AlbaTotal, AlbaCouncil, AlbaMunicipalities, AlbaIulia)));

        Assert.Contains(sheet.Remarks, r => r.Contains("column 23", StringComparison.Ordinal) && r.Contains("personnel", StringComparison.Ordinal));
        Assert.Equal(79927284, At(sheet.Rows[0].Values, "personnel"));
    }

    [Fact]
    public void Reports_a_sheet_that_is_not_a_full_year()
    {
        var partial = Header.Replace("Perioada: 31.12.2024", "Perioada: 30.09.2024", StringComparison.Ordinal);
        var sheet = Read2024(new Worksheet("1", Rows(partial, AlbaTotal, AlbaCouncil, AlbaMunicipalities, AlbaIulia)));

        Assert.Contains(sheet.Problems ?? [], p => p.Contains("not the full year 2024", StringComparison.Ordinal));
    }

    [Fact]
    public void Real_rows_satisfy_the_revenue_and_expenditure_identities()
    {
        var sheet = Read2024(AlbaSheet());
        var checks = new LocalBudgetChecks(Layout2024, 0.5, 2);
        var issues = new IssueLog();
        foreach (var row in sheet.Rows)
        {
            checks.CheckIdentities(row.Values, row.Name, issues);
        }

        foreach (var values in sheet.Subtotals.Values)
        {
            checks.CheckIdentities(values, "subtotal", issues);
        }

        Assert.Empty(issues.Issues);

        var changed = sheet.Rows[0].Values.ToArray();
        changed[Layout2024.IndexOf("personnel")] += 1000; // the titles no longer add up to total expenditure (beyond rounding)
        checks.CheckIdentities(changed, "Alba Iulia", issues);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("expenditure", StringComparison.Ordinal));
    }

    [Fact]
    public void Matches_rows_by_SIRUTA_code_keeps_the_county_council_apart_and_checks_the_subtotals()
    {
        var issues = new LocalBudgetIssues();
        var edition = Match2024(issues, Read2024(AlbaSheet()));

        // Alba Iulia (SIRUTA 1017), hand-checked against the sheet: columns 1, 2, 22, 23, 35, 29 + 31, 33 + 34.
        var albaIulia = edition.Uats["RO_1017"];
        Assert.Equal(360835146, Headline(albaIulia, "local_budget_revenue"));
        Assert.Equal(193020460, Headline(albaIulia, "local_budget_own_revenue"));
        Assert.Equal(362888158, Headline(albaIulia, "local_budget_expenditure"));
        Assert.Equal(79927284, Headline(albaIulia, "local_budget_personnel_expenditure"));
        Assert.Equal(36290706, Headline(albaIulia, "local_budget_capital_expenditure"));
        Assert.Equal(16453214 + 22545610, Headline(albaIulia, "local_budget_eu_projects_expenditure"));
        Assert.Equal(12277487 + 27621151, Headline(albaIulia, "local_budget_pnrr_projects_expenditure"));
        // Own revenue without the income-tax shares: column 2 − columns 3 to 7 (04.02.01, .04, .05, .06, .07).
        Assert.Equal(193020460 - 118408580 - 0 - 2208482 - 0 - 0, Headline(albaIulia, "local_budget_own_revenue_excl_income_tax"));

        // Ciugud, a commune: SIRUTA 1071 in section D.
        Assert.Equal(25813909, Headline(edition.Uats["RO_1071"], "local_budget_revenue"));
        Assert.Equal(15237816 - 4220014 - 383560, Headline(edition.Uats["RO_1071"], "local_budget_own_revenue_excl_income_tax"));

        // The county council's own budget (row A) is its own series; the county's UAT value is B + C + D, not the total.
        var council = edition.Councils["RO121"];
        Assert.Equal(471110222, Headline(council, "local_budget_revenue"));
        Assert.Equal(103676757 - 72674684 - 10174607 - 0 - 4277000 - 0, Headline(council, "local_budget_own_revenue_excl_income_tax"));
        Assert.Equal(658082126d + 225527635 + 754605082, At(edition.Counties["RO121"], "revenue"));
        Assert.Equal(2109325065 - 471110222, At(edition.Counties["RO121"], "revenue"));
        Assert.Equal(council, edition.NationalCouncils); // the sum of the test geography's one county council (no "total CJ" row to check)

        // Section B is complete (its four municipalities); C and D hold one row each here, so their subtotals differ.
        var subtotalWarnings = issues.Uat.Issues.Concat(issues.Common.Issues).Where(i => i.Message.Contains("subtotal", StringComparison.Ordinal)).Select(i => i.Message).ToList();
        Assert.Contains(subtotalWarnings, m => m.Contains("section C", StringComparison.Ordinal));
        Assert.Contains(subtotalWarnings, m => m.Contains("section D", StringComparison.Ordinal));
        Assert.DoesNotContain(subtotalWarnings, m => m.Contains("section B", StringComparison.Ordinal));

        // Blaj, Sebeș and Abrud are not in the test geography: unmatched and reported, never dropped silently.
        Assert.Contains(issues.Uat.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("BLAJ", StringComparison.Ordinal));
    }

    [Fact]
    public void Sums_the_general_budget_and_the_six_sectors_into_Bucharest()
    {
        var sheet = Read2024(BucharestSheet());
        var issues = new LocalBudgetIssues();
        var edition = Match2024(issues, sheet);

        Assert.Equal(7, sheet.Rows.Count);
        var bucharest = edition.Uats["RO_179132"];
        // The sheet's county total (= the section B subtotal of sheet 42).
        Assert.Equal(16759363981, Headline(bucharest, "local_budget_revenue"));
        Assert.Equal(12443195478, Headline(bucharest, "local_budget_own_revenue"));
        Assert.Equal(17228952331, Headline(bucharest, "local_budget_expenditure"));
        Assert.Contains(issues.Uat.Issues, i => i.Code == "geo.single_uat_county");
        Assert.DoesNotContain(edition.Councils, c => c.Value.Any(v => v != 0)); // Bucharest has no county council
        Assert.DoesNotContain(issues.Uat.Issues.Concat(issues.Common.Issues), i => i.Message.Contains("differ", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_a_1999_sheet_in_millions_of_old_lei_by_its_own_layout()
    {
        var layout = LocalBudgetLayouts.ForYear("1999");
        var sheet = LocalBudgetReader.ReadCountySheet(new Worksheet("01 Alba", Rows(Alba1999)), layout, "1999");

        Assert.Equal("1", sheet.Number);
        Assert.Null(sheet.Unit); // the Alba sheet states no unit …
        Assert.Throws<InvalidDataException>(() => LocalBudgetReader.ReadWorkbook([new Worksheet("01 Alba", Rows(Alba1999))], "1999")); // … and a year must state one
        Assert.Equal(100, LocalBudgetReader.UnitScale("milioane lei", "1999")); // 1,000,000 old lei = 100 lei
        Assert.Equal(1, LocalBudgetReader.UnitScale("lei", "2005"));
        Assert.Throws<InvalidDataException>(() => LocalBudgetReader.UnitScale("milioane lei", "2005"));

        Assert.Equal("ABCDT", string.Concat(sheet.Subtotals.Keys.Order()));
        Assert.Equal(["ALBA IULIA", "AIUD", "BLAJ", "ABRUD", "CIUGUD", "GALDA"], sheet.Rows.Select(r => r.Name));
        var albaIulia = sheet.Rows[0].Values;
        Assert.Equal(76451.7, At(albaIulia, "revenue", layout));
        Assert.Equal(40133.4, At(albaIulia, "own_revenue_1999_2003", layout)); // without the wage-tax shares: its own line
        Assert.Equal(76140.9, At(albaIulia, "expenditure", layout));
        Assert.Equal(72405, At(albaIulia, "population_1999", layout)); // read, checked against nothing, never published

        // 1999–2003 "own revenue" leaves out the tax shares that 2004 onwards include: no headline own revenue for 1999.
        var headline = LocalBudgetBuilder.ValuesOf(LocalBudgetView.Headline, layout, albaIulia).Select(v => v.Indicator).ToList();
        Assert.Equal(["local_budget_revenue", "local_budget_expenditure", "local_budget_personnel_expenditure", "local_budget_capital_expenditure"], headline);
        Assert.DoesNotContain(LocalBudgetBuilder.ValuesOf(LocalBudgetView.Old, layout, albaIulia), v => v.Indicator == "population_1999");

        var checks = new LocalBudgetChecks(layout, 0.05, 0.5);
        var issues = new IssueLog();
        foreach (var row in sheet.Rows)
        {
            checks.CheckIdentities(row.Values, row.Name, issues);
        }

        Assert.Empty(issues.Issues);
    }

    // Real rows of the county councils' summary sheet ("cons jud") for Alba: "Venituri si cheltuieli - anul 2004" (millions
    // of old lei) and "… - anul 2005" (lei), data.gov.ro package situatia-venituri-si-cheltuieli-uat-uri-1999-2014, read 2026-12-03.
    private const string AlbaCouncil2004 = "535102.3|177674.1|23399.1|3981.4|2.4|80423.2|69868|142622.3|0|89822.8|124983.1|518950.1|129705.9|218003.8|130981.9|37992.5|2266|54184.5|64724.7|63447.9|193348.6|23650|73930.9|45663.5";
    private const string AlbaCouncil2005 = "81538589|19509113|0|9985368|5809022|16754422|0|0|6899992|23042728|0|103037|15229297|81414949|19079345|38343178|15974134|7828255|190037|7844341|7763306|7473430|28459400|4993029|0|19490455|5390988";

    private static List<double> Values(string row, double scale = 1) =>
        row.Split('|').Select(v => Math.Round(double.Parse(v, System.Globalization.CultureInfo.InvariantCulture) * scale, 2)).ToList();

    [Fact]
    public void Own_revenue_without_the_income_tax_shares_in_2004_and_2005_subtracts_the_lines_listed_within_own_revenue()
    {
        var layout2004 = LocalBudgetLayouts.ForYear("2004");
        var alba2004 = Values(AlbaCouncil2004, 100);
        Assert.Equal(layout2004.Columns.Count, alba2004.Count);
        var issues = new IssueLog();
        new LocalBudgetChecks(layout2004, 5, 50).CheckIdentities(alba2004, "Alba 2004", issues);
        Assert.Empty(issues.Issues);

        // 177,674.1 − 2.4 (32.02 wage tax) − 80,423.2 (31.02.01) − 69,868 (31.02.03) million old lei = 27,380.5 = current
        // revenue 23,399.1 + capital revenue 3,981.4 (00.02 + 30.00), × 100 lei.
        Assert.Equal(17767410, Headline(alba2004, "local_budget_own_revenue", layout2004));
        Assert.Equal(2738050, Headline(alba2004, "local_budget_own_revenue_excl_income_tax", layout2004), 2);
        Assert.Equal(At(alba2004, "current_revenue_2004", layout2004) + At(alba2004, "capital_revenue_2004", layout2004), Headline(alba2004, "local_budget_own_revenue_excl_income_tax", layout2004), 2);

        // 2005, in lei: 19,509,113 − 0 (32.02) − 9,985,368 (31.02.01) − 5,809,022 (31.02.03).
        var layout2005 = LocalBudgetLayouts.ForYear("2005");
        var alba2005 = Values(AlbaCouncil2005);
        Assert.Equal(layout2005.Columns.Count, alba2005.Count);
        Assert.Equal(3714723, Headline(alba2005, "local_budget_own_revenue_excl_income_tax", layout2005));

        // 1999–2003 tables have no own revenue with the shares, so neither indicator.
        Assert.DoesNotContain(LocalBudgetBuilder.ValuesOf(LocalBudgetView.Headline, LocalBudgetLayouts.ForYear("2003"), new double[LocalBudgetLayouts.ForYear("2003").Columns.Count]),
            v => v.Indicator.StartsWith("local_budget_own_revenue", StringComparison.Ordinal));
    }

    /// <summary>Real SIRUTA 2026-S1 entities of Bihor and Iași: two renamed communes (Sâniob, Ungheni) and a neighbour.</summary>
    private static GeographyReference RenameGeography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO111", "RO", GeoLevels.Nuts3, "Bihor", "RO", RomanianCodes.Of(siruta: "264", nuts: "RO111", countyCode: "5")),
            new("RO213", "RO", GeoLevels.Nuts3, "Iași", "RO", RomanianCodes.Of(siruta: "225", nuts: "RO213", countyCode: "22")),
            new("RO_28610", "RO", GeoLevels.Lau, "Sâniob", "RO111", RomanianCodes.Of(siruta: "28610", lau: "RO_28610"), "comună", false),
            new("RO_96003", "RO", GeoLevels.Lau, "Ungheni", "RO213", RomanianCodes.Of(siruta: "96003", lau: "RO_96003"), "comună", false),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    [Fact]
    public void Matches_an_old_name_through_a_cited_rename_only_within_the_renamed_UATs_county()
    {
        var geography = RenameGeography();
        var bihor = geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == "RO111");
        var iasi = geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == "RO213");
        var layout = LocalBudgetLayouts.ForYear("2005");
        var issues = new IssueLog();
        LocalBudgetRow Row(string name) => new(26, 'D', "", name, new double[layout.Columns.Count]);

        // "Venituri si cheltuieli - anul 2005", Bihor sheet row 26: CIUHOI (Law 214/2012: renamed Sâniob).
        Assert.Equal("RO_28610", LocalBudgetUatMatcher.Row(geography, bihor, Row("CIUHOI"), [], [], issues, "2005 Bihor", layout)?.Id);
        var info = Assert.Single(issues.Issues);
        Assert.Equal("geo.renamed", info.Code);
        Assert.Contains("Law 214/2012", info.Message, StringComparison.Ordinal);
        Assert.Contains("legislatie.just.ro", info.Message, StringComparison.Ordinal);

        // "COMUNA BOSIA" (Iași 2006–2011): the prefix is stripped, then Law 35/1996 (Bosia renamed Ungheni).
        Assert.Equal("RO_96003", LocalBudgetUatMatcher.Row(geography, iasi, Row("COMUNA BOSIA"), [], [], issues, "2006 Iași", layout)?.Id);

        // A rename is never used in another county, and a name with no cited act stays unmatched and reported.
        Assert.Null(LocalBudgetUatMatcher.Row(geography, iasi, Row("CIUHOI"), [], [], issues, "2005 Iași", layout));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("CIUHOI", StringComparison.Ordinal));
        Assert.All(LocalBudgetRenames.All, r => Assert.StartsWith("https://legislatie.just.ro/Public/DetaliiDocument/", r.Url, StringComparison.Ordinal));
    }

    [Fact]
    public void The_national_county_council_value_is_the_sum_of_the_councils_and_needs_every_council()
    {
        var alba = Read2024(AlbaSheet());
        var bucharest = Read2024(BucharestSheet());
        var council = alba.Subtotals['A'];

        // A "total CJ" row holding more than the councils (as 2000–2009 hold Bucharest's general budget): the sum is
        // published and the difference reported.
        var total = council.Select(v => v * 2).ToList();
        var workbook = new LocalBudgetWorkbook("2024", Layout2024, 1, [alba, bucharest],
            [new LocalBudgetSummary("total CJ", 'A', total, [new LocalBudgetSummaryRow("1", "Alba", council)])], []);
        var issues = new LocalBudgetIssues();
        var edition = LocalBudgetSource.Match(workbook, Geography(), issues, newest: true);
        Assert.Equal(council, edition.NationalCouncils);
        Assert.Contains(issues.Council.Issues, i => i.Code == "source.national_total_differs");

        // The national value of the county council datasets is labelled as computed by Locatrix (a derived level).
        Assert.All(LocalBudgetBuilder.HeadlineIndicators(LocalBudgetLevel.CountyCouncil), i => Assert.Equal([GeoLevels.Country], i.DerivedLevels));
        // The county councils' lines say whose budget they are; the municipalities' keep the bare name.
        Assert.All(LocalBudgetBuilder.HeadlineIndicators(LocalBudgetLevel.CountyCouncil), i => Assert.StartsWith("County council: ", i.Name, StringComparison.Ordinal));
        Assert.DoesNotContain(LocalBudgetBuilder.HeadlineIndicators(LocalBudgetLevel.Uat), i => i.Name.StartsWith("County council", StringComparison.Ordinal));

        // Bucharest alone: no county council has a value, so no national value, and a report entry.
        var none = new LocalBudgetIssues();
        Assert.Null(Match2024(none, bucharest).NationalCouncils);
        Assert.Contains(none.Council.Issues, i => i.Code == "value.national_incomplete");
    }

    [Fact]
    public void Matches_an_older_spelling_or_a_shorter_name_only_when_one_UAT_fits()
    {
        var geography = Geography();
        var alba = geography.AtLevel(GeoLevels.Nuts3).Single(c => c.Id == "RO121");

        Assert.Equal("RO_4366", LocalBudgetUatMatcher.LooseMatch(geography, alba, "GALDA")?.Id);   // Galda de Jos (1999)
        Assert.Equal("RO_1455", LocalBudgetUatMatcher.LooseMatch(geography, alba, "CIMPENI")?.Id); // î for â before 1993
        Assert.Equal("RO_4525", LocalBudgetUatMatcher.LooseMatch(geography, alba, "GIRDA")?.Id);
        Assert.Null(LocalBudgetUatMatcher.LooseMatch(geography, alba, "GALDA DE SUS"));
        Assert.Null(LocalBudgetUatMatcher.LooseMatch(geography, alba, "BLAJ"));
    }

    [Theory]
    [InlineData("CONSILIUL LOCAL AL MUNICIPIULUI BOTOSANI", "BOTOSANI")]
    [InlineData("CONSILIUL LOCAL BRAESTI", "BRAESTI")]
    [InlineData("CONSILIUL MUNICIPAL GIURGIU", "GIURGIU")]
    [InlineData("PRIMARIA BAIA MARE", "BAIA MARE")]
    [InlineData("U. A. T. COMUNA  GURA VAII", "GURA VAII")]
    [InlineData("U. A.T. A COMUNEI  PARINCEA", "PARINCEA")]
    [InlineData("ORS. HUEDIN", "HUEDIN")]
    [InlineData("C.L. AGAS", "AGAS")]
    [InlineData("C.L.BACAU", "BACAU")]
    [InlineData("Comuna Buzoiesti", "BUZOIESTI")]
    [InlineData("1. CAMIN", "CAMIN")]
    [InlineData("10. VIILE SATU MARE", "VIILE SATU MARE")]
    [InlineData("1 DEC", "1 DEC")]
    [InlineData("CALAFAT(MUNICIPIU)", "CALAFAT")]
    [InlineData("CHIºINEU CRIº", "CHISINEU CRIS")]
    [InlineData("MUNICIPIU DROBETA TR.SEVERIN", "DROBETA TR SEVERIN")]
    [InlineData("MUNTENI DE JOS", "MUNTENI DE JOS")]
    [InlineData("ORASU NOU", "ORASU NOU")]
    [InlineData("MUNICIPIULUI MANGALIA", "MANGALIA")] // Constanța 2025
    [InlineData("SECTORUL 2 AL MUNICIPIULUI BUCURESTI", "SECTORUL 2 AL MUNICIPIULUI BUCURESTI")]
    public void Strips_institutional_prefixes_from_row_names(string name, string expected) =>
        Assert.Equal(expected, LocalBudgetBuilder.CleanName(name));

    [Theory]
    [InlineData("A. Consiliul judeţean", 'A')]
    [InlineData("A. Primaria Mun.Bucuresti", 'A')]
    [InlineData("TOTAL BUGET PROPRIU", 'A')]
    [InlineData("289 A Consiliul judeţean", 'A')]
    [InlineData("cod siruta 298   Consiliul judeţean", 'A')]
    [InlineData("B. Total  municipii", 'B')]
    [InlineData("B. Total Sectoare", 'B')]
    [InlineData("TOTAL COMUNE", 'D')]
    [InlineData("T O T A L    J U D E Ţ", 'T')]
    [InlineData("C. A. Rosetti", null)]
    [InlineData("1 3627315 CONSILIUL JUDETEAN MM", null)]
    public void Recognises_section_rows(string label, char? section) =>
        Assert.Equal(section, LocalBudgetReader.SectionOf(label));

    [Fact]
    public void Publishes_every_line_in_one_dataset_per_group_and_level()
    {
        Assert.Equal(10, KindSpecs.LocalBudgets.Count);
        Assert.Equal(KindSpecs.LocalBudgets.Count, KindSpecs.LocalBudgets.Select(s => s.Id).Distinct().Count());

        // Every budget line of every layout is published by exactly one detail view of its classification.
        foreach (var layout in LocalBudgetLayouts.All)
        {
            var views = layout.OldClassification ? [LocalBudgetView.Old] : new[] { LocalBudgetView.Revenue, LocalBudgetView.Titles, LocalBudgetView.Chapters };
            foreach (var line in layout.Columns.Where(c => c.Group != BudgetGroup.NotBudget && c.Id != "expenditure"))
            {
                Assert.Single(views, v => LocalBudgetBuilder.Includes(v, line));
            }
        }
    }

    [Fact]
    public void Own_revenue_per_inhabitant_divides_by_the_population_on_1_january_of_the_same_year()
    {
        var ratio = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-per-capita").Ratios.Single(r => r.Indicator.Id == "own_revenue_per_capita");
        var issues = new IssueLog();

        // Alba Iulia 2024: own revenue from the sheet, population by domicile on 1 January 2024 (INS POP107D, published 74,449).
        var result = RatioDatasetBuilder.Compute(ratio,
            [new Observation("local_budget_own_revenue", "RO_1017", "2024", 193020460)],
            [new Observation("population_domicile", "RO_1017", "2024", 74449), new Observation("population_domicile", "RO_1017", "2025", 1)],
            issues);

        Assert.Equal(2592.6535, Assert.Single(result).Value);
        Assert.All(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-per-capita").Ratios, r => Assert.Null(r.Indicator.Direction));
    }

    [Fact]
    public void County_council_ratios_use_both_populations_and_publish_no_national_value()
    {
        var spec = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-county-council-per-capita");
        Assert.Equal(["ro-population-nuts3", "ro-population-uat"], spec.Ratios.SelectMany(r => r.Denominator.DatasetIds).Distinct().Order());
        Assert.All(spec.Ratios, r => Assert.Equal(["ro-local-budget-county-council"], r.Numerator.DatasetIds));

        var ratio = spec.Ratios.Single(r => r.Indicator.Id == "council_expenditure_per_resident");
        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Compute(ratio,
            [new Observation("local_budget_expenditure", "RO121", "2024", 442141360), new Observation("local_budget_expenditure", "RO", "2024", 1)],
            [new Observation("population", "RO121", "2024", 1000), new Observation("population", "RO", "2024", 1)],
            issues);

        Assert.Equal("RO121", Assert.Single(result).GeoId);
        Assert.Equal(442141.36, result[0].Value);
    }
}
