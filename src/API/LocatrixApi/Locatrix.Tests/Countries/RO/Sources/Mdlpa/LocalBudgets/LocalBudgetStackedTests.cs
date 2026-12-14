using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>The 2025 workbook form: the counties stacked in six sheets, each holding a part of the table (wave F).</summary>
public class LocalBudgetStackedTests
{
    // Real rows of MDLPA's "Anexa24_2025.xlsx" (http://www.dpfbl.mdrap.ro/venituri_si_cheltuieli_uat/Anexa24_2025.xlsx,
    // Last-Modified 27 Aug 2026, read 2026-12-14): each sheet's title rows and two of its 42 county blocks, Alba (towns and
    // communes left out, their subtotals kept) and Bucharest (complete). Cells separated by '|', line breaks inside heading
    // cells replaced by spaces, float noise of the file ("953882470.96000004") written as the shortest equal number.
    // Sheets 1, 3, 5: county subtotals (revenue 1–21, titles 22–37, chapters 22 and 38–50); sheets 2, 4, 6: the same per UAT.
    private const string Sheet1 = """
        Anexa 24
        SITUATIA PRIVIND VENITURILE SI CHELTUIELILE BUGETELOR LOCALE
        PE UNITATI ADMINISTRATIV-TERITORIALE
        Perioada: DEC-2025
        La nivel de judet
        Judetul: Alba
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|VENITURI TOTALE (col.2 + 8 +…+14 + 16+…+ 21)|VENITURI PROPRII||||||Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul judetelor|Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul comunelor, oraselor, municipiilor, sectoarelor si Municipiului Bucuresti|Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din TVA pentru dezvoltarea infrastructurii si a bazelor sportive din spatiul rural|Sume defalcate din TVA pentru finantarea invatamantului particular si a celui confesional|Transferuri voluntare, altelele decat subventiile|Venitui din valorificarea unor bunuri|Subventii de la bugetul de stat|Subventii de la alte administratii|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari|Alte sume primite de la UE|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari aferente cadrului financiar 2014-2020||Alte venituri
        ( in ordine alfabetica)||TOTAL|din care:
        |||Cote defalcate din impozitul pe venit|Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale|Sume repartizate din Fondul la dispozitia Consiliului Judetean|Sume repartizate pentru finantarea institutiilor de spectacole si concerte|Sume repartizate Consiliului Judetean Ilfov
        |00.01.02|49.90|04.02.01|04.02.04|04.02.05|04.02.06|04.02.07|11.02.01|11.02.02|11.02.05|11.02.06|11.02.07|11.02.09|37.02|39.02|42.02|43.02|45.02|46.02|48.02
        A|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20||21
        TOTAL JUDET (A+B+C+D)|2515169458|953882470.96|438727563.44|96583073.88|43066258.42|6380000||83130100.58|259055956.6|28871049.44|74414000|X|7646524.91|1027075|13020158.24|896790050.75|115097871.29|111315408.01|0|-16061049.54||0
        A. Consiliu judetean|446972079.71|144444243.32|84650870.19|26936328.4||6380000||83130100.58||16925000|25626000|X||0|62595.22|113431509.72|14037856.74|48641552.08|0|735817.27||0
        B. Total municipii|821221293.91|407253778.12|239375042.67|0|9273446||||92245442.54|500000|1006000|X|6740524.91|111500|2022700.44|260465662.91|31830890.27|38430155.12|0|-17362659.96||0
        C. Total orase|300424242.65|109089264.04|50290009.29|6824368.41|7897227||||42353380.09|1398218.6|10349000|X|413000|350720|682002.58|109209480.68|18608544.78|12623693.37|0|-3971058.91||0
        D. Total comune|946551841.73|293095185.48|64411641.29|62822377.07|25895585.42||||124457133.97|10047830.84|37433000|X|493000|564855|10252860|413683397.44|50620579.5|11620007.44|0|4536852.06||0
        Judetul: Bucuresti
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|VENITURI TOTALE (col.2 + 8 +…+14 + 16+…+ 21)|VENITURI PROPRII||||||Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul judetelor|Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul comunelor, oraselor, municipiilor, sectoarelor si Municipiului Bucuresti|Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din TVA pentru dezvoltarea infrastructurii si a bazelor sportive din spatiul rural|Sume defalcate din TVA pentru finantarea invatamantului particular si a celui confesional|Transferuri voluntare, altelele decat subventiile|Venitui din valorificarea unor bunuri|Subventii de la bugetul de stat|Subventii de la alte administratii|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari|Alte sume primite de la UE|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari aferente cadrului financiar 2014-2020||Alte venituri
        ( in ordine alfabetica)||TOTAL|din care:
        |||Cote defalcate din impozitul pe venit|Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale|Sume repartizate din Fondul la dispozitia Consiliului Judetean|Sume repartizate pentru finantarea institutiilor de spectacole si concerte|Sume repartizate Consiliului Judetean Ilfov
        |00.01.02|49.90|04.02.01|04.02.04|04.02.05|04.02.06|04.02.07|11.02.01|11.02.02|11.02.05|11.02.06|11.02.07|11.02.09|37.02|39.02|42.02|43.02|45.02|46.02|48.02
        A|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20||21
        TOTAL JUDET (A+B+C+D)|17078381138.3|12663196278.94|4546144114.97|5488542855.03|||||1455673393.72||10000000|X|274413995|3150743.56|12467038.96|1736181708.7|143891421.05|415039329.2|471251.59|16728663.11||359634353.43
        B. Total municipii|17078381138.3|12663196278.94|4546144114.97|5488542855.03|||||1455673393.72||10000000|X|274413995|3150743.56|12467038.96|1736181708.7|143891421.05|415039329.2|471251.59|16728663.11||359634353.43
        """;

    private const string Sheet2 = """

        Anexa 24
        SITUATIA PRIVIND VENITURILE SI CHELTUIELILE BUGETELOR LOCALE
        PE UNITATI ADMINISTRATIV-TERITORIALE
        Perioada: DEC-2025
        Detaliere pe consiliu, municipii, orase, comune
        Judetul: Alba
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|VENITURI TOTALE (col.2 + 8 +…+14 + 16+…+ 21)|VENITURI PROPRII||||||Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul judetelor|Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul comunelor, oraselor, municipiilor, sectoarelor si Municipiului Bucuresti|Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din TVA pentru dezvoltarea infrastructurii si a bazelor sportive din spatiul rural|Sume defalcate din TVA pentru finantarea invatamantului particular si a celui confesional|Transferuri voluntare, altelele decat subventiile|Venitui din valorificarea unor bunuri|Subventii de la bugetul de stat|Subventii de la alte administratii|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari|Alte sume primite de la UE|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari aferente cadrului financiar 2014-2020|Alte venituri
        ( in ordine alfabetica)||TOTAL|din care:
        |||Cote defalcate din impozitul pe venit|Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale|Sume repartizate din Fondul la dispozitia Consiliului Judetean|Sume repartizate pentru finantarea institutiilor de spectacole si concerte|Sume repartizate Consiliului Judetean Ilfov
        |00.01.02|49.90|04.02.01|04.02.04|04.02.05|04.02.06|04.02.07|11.02.01|11.02.02|11.02.05|11.02.06|11.02.07|11.02.09|37.02|39.02|42.02|43.02|45.02|46.02|48.02
        A|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21
        TOTAL JUDET (A+B+C+D)|2515169458|953882470.96|438727563.44|96583073.88|43066258.42|6380000||83130100.58|259055956.6|28871049.44|74414000|X|7646524.91|1027075|13020158.24|896790050.75|115097871.29|111315408.01|0|-16061049.54|0
        A. Consiliu judetean|446972079.71|144444243.32|84650870.19|26936328.4||6380000||83130100.58||16925000|25626000|X||0|62595.22|113431509.72|14037856.74|48641552.08|0|735817.27|0
        B. Total municipii|821221293.91|407253778.12|239375042.67|0|9273446||||92245442.54|500000|1006000|X|6740524.91|111500|2022700.44|260465662.91|31830890.27|38430155.12|0|-17362659.96|0
        4331201 - MUNICIPIUL SEBES|157292642.7|97443886.68|53697730.67|0|2367690||||18407224.68||0|X|1375000|38500|955075|27220443.18|12135870.69|1059370.72|0|-387653.25|0
        4562923 - MUNICIPIUL ALBA IULIA|405358790|215620191.22|133243950.12|0|2959609||||45354416.31|0|506000|X|5365524.91|62000|359908.88|106447340.49|12089868.99|28796559.66|0|-8883111.58|0
        4563007 - MUNICIPIUL BLAJ|191616290.68|55374362.85|30636957.65|0|2367690||||12417138.02|500000|0|X||0|465042.32|114069868.45|5308524.79|3903786.07||42610.5|0
        4613636 - MUNICIPIUL AIUD|66953570.53|38815337.37|21796404.23|0|1578457||||16066663.53|0|500000|X||11000|242674.24|12728010.79|2296625.8|4670438.67|0|-8134505.63|0
        C. Total orase|300424242.65|109089264.04|50290009.29|6824368.41|7897227||||42353380.09|1398218.6|10349000|X|413000|350720|682002.58|109209480.68|18608544.78|12623693.37|0|-3971058.91|0
        D. Total comune|946551841.73|293095185.48|64411641.29|62822377.07|25895585.42||||124457133.97|10047830.84|37433000|X|493000|564855|10252860|413683397.44|50620579.5|11620007.44|0|4536852.06|0
        Judetul: Bucuresti
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|VENITURI TOTALE (col.2 + 8 +…+14 + 16+…+ 21)|VENITURI PROPRII||||||Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul judetelor|Sume defalcate din TVA pentru finantarea cheltuielilor descentralizate la nivelul comunelor, oraselor, municipiilor, sectoarelor si Municipiului Bucuresti|Sume defalcate din TVA pentru drumuri|Sume defalcate din TVA pentru echilibrarea bugetelor locale|Sume defalcate din TVA pentru dezvoltarea infrastructurii si a bazelor sportive din spatiul rural|Sume defalcate din TVA pentru finantarea invatamantului particular si a celui confesional|Transferuri voluntare, altelele decat subventiile|Venitui din valorificarea unor bunuri|Subventii de la bugetul de stat|Subventii de la alte administratii|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari|Alte sume primite de la UE|Sume primite de la UE/alti donatori in contul platilor efectuate si prefinantari aferente cadrului financiar 2014-2020|Alte venituri
        ( in ordine alfabetica)||TOTAL|din care:
        |||Cote defalcate din impozitul pe venit|Sume alocate din cotele defalcate din impozitul pe venit pentru echilibrarea bugetelor locale|Sume repartizate din Fondul la dispozitia Consiliului Judetean|Sume repartizate pentru finantarea institutiilor de spectacole si concerte|Sume repartizate Consiliului Judetean Ilfov
        |00.01.02|49.90|04.02.01|04.02.04|04.02.05|04.02.06|04.02.07|11.02.01|11.02.02|11.02.05|11.02.06|11.02.07|11.02.09|37.02|39.02|42.02|43.02|45.02|46.02|48.02
        A|1|2|3|4|5|6|7|8|9|10|11|12|13|14|15|16|17|18|19|20|21
        TOTAL JUDET (A+B+C+D)|17078381138.3|12663196278.94|4546144114.97|5488542855.03|||||1455673393.72||10000000|X|274413995|3150743.56|12467038.96|1736181708.7|143891421.05|415039329.2|471251.59|16728663.11|359634353.43
        B. Total municipii|17078381138.3|12663196278.94|4546144114.97|5488542855.03|||||1455673393.72||10000000|X|274413995|3150743.56|12467038.96|1736181708.7|143891421.05|415039329.2|471251.59|16728663.11|359634353.43
        4204038 - SECTORUL 2 AL MUNICIPIULUI BUCURESTI|1778940856.61|1336663934.25|0|931252311.2|||||285937550.92||0|X|25567754|38100|55013.45|74019417|4722130.43|38745480.69|471251.59|12775237.73|0
        4267117 - MUNICIPIUL BUCURESTI|5879237149.86|4930100242.25|4546144114.97|0|||||67048120||0|X||2541450|10521660.76|501309349.04|60174667.8|252136873.43|0|-75096.97|66001544.31
        4316422 - Sectorul 4 al Municipiului Bucuresti|2417893281.52|1118221222.19|0|855380919.66|||||195674355||7750000|X|29038734|0|5783.86|745603834.26|29423690.87|110440.79|0|761893.85|291309110.56
        4340730 - SECTORUL 6 AL MUNICIPIULUI BUCURESTI|1932300988.24|1397973279.11|0|1033179486.96|||||258271076||750000|X|59150679|507382|142703.25|135589483.83|24935837.96|54000391.43|0|44778.39|1078080.52
        4420465 - SECTORUL 3 AL MUNICIPIULUI BUCURESTI|2297279202.98|1645677694.62|0|1204196154.14|||||229522152.8||0|X|83850493|4000|1592288.2|262913385.41|5919959|66165423.54|0|3226094.61|0
        4433953 - SECTORUL 5 AL MUNICIPIULUI BUCURESTI|1191909049.35|967098120.24|0|767236354.96|||||199278515||0|X|11524095|0|83488.98|11454299.65|-804000|2116645.92|0|-4244.5|1245618.04
        4505359 - SECTORUL 1 AL MUNICIPIULUI BUCURESTI|1580820609.74|1267461786.28|0|697297628.11|||||219941624||1500000|X|65282240|59811.56|66100.46|5291939.51|19519134.99|1764073.4|0|0|0
        """;

    private const string Sheet3 = """

        Anexa 24
        SITUATIA PRIVIND VENITURILE SI CHELTUIELILE BUGETELOR LOCALE
        PE UNITATI ADMINISTRATIV-TERITORIALE
        Perioada: DEC-2025
        Total judet  –  la nivel de titluri de cheltuieli
        Judetul: Alba
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.23+24+…+37)|Din care: pe titluri de cheltuieli
        ( in ordine alfabetica)||Cheltuieli de personal|Bunuri si servicii|Dobanzi|Subventii|Transferuri intre unitati ale administratiei publice|Alte transferuri|Proiecte cu finantare din fonduri externe nerambursabile postaderare|Asistenta sociale|Proiecte cu finantare din fonduri externe nerambursabile aferente cadrului financiar|Alte cheltuieli|Proiecte cu finantare din sumele reprezentand asistenta financiara nerambursabila aferenta PNRR|Proiecte cu finantare din sumele aferente componentei de imprumut PNRR|Cheltuieli de capital|Operatiuni financiare|Plati efectuate in anii precedenti si recuperate in anul curent
        ||||||||||2014-2020
        ||10|20|30|40|51|55|56|57|58|59|60|61|70|79|85
        A|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37
        TOTAL JUDET (A+B+C+D)|2505000121.15|474113795.46|351325749.22|24975838.75|37968137.61|159867797.49|22141351.91|136948617.52|143076792.42|22053898.72|34900181.16|374737193.12|52250364.9|619873129.01|58308772.22|-7541498.36
        A. Consiliu judetean|402750236.98|65791219.63|92345418.89|2763535.62||59570727.52|6632953.61|4079360.16|15639462.45|6009540.17|5020207.66|35995351.67|542760.24|101912610.34|7748105.32|-1301016.3
        B. Total municipii|846391329.75|150898646.89|93369257.98|14454088.37|32830948.54|87068025.4|11292132.09|104156332.71|42951788.23|2031973.74|11933288.44|181049616.31|20294283.66|66326472.88|31739713.16|-4005238.65
        C. Total orase|304273022.57|72929004.48|31887793.58|5886514.01|182103.56|11973446.47|2107706.49|12986541.65|23009256.74|1284920.9|2540470.91|64821464.75|16894521.46|46469717.47|12140868.63|-841308.53
        D. Total comune|951585531.85|184494924.46|133723278.77|1871700.75|4955085.51|1255598.1|2108559.72|15726383|61476285|12727463.91|15406214.15|92870760.39|14518799.54|405164328.32|6680085.11|-1393934.88
        Judetul: Bucuresti
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.23+24+…+37)|Din care: pe titluri de cheltuieli
        ( in ordine alfabetica)||Cheltuieli de personal|Bunuri si servicii|Dobanzi|Subventii|Transferuri intre unitati ale administratiei publice|Alte transferuri|Proiecte cu finantare din fonduri externe nerambursabile postaderare|Asistenta sociale|Proiecte cu finantare din fonduri externe nerambursabile aferente cadrului financiar|Alte cheltuieli|Proiecte cu finantare din sumele reprezentand asistenta financiara nerambursabila aferenta PNRR|Proiecte cu finantare din sumele aferente componentei de imprumut PNRR|Cheltuieli de capital|Operatiuni financiare|Plati efectuate in anii precedenti si recuperate in anul curent
        ||||||||||2014-2020
        ||10|20|30|40|51|55|56|57|58|59|60|61|70|79|85
        A|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37
        TOTAL JUDET (A+B+C+D)|17160877987.82|2129352164.17|3937131123.64|690927674.5|2477406298.96|1479810903.12|313631450.6|735681942.19|1327206306.54|2827163.54|423924140.51|418751106.2|519717427.22|2203029077.58|573120494.41|-71639285.36
        B. Total municipii|17160877987.82|2129352164.17|3937131123.64|690927674.5|2477406298.96|1479810903.12|313631450.6|735681942.19|1327206306.54|2827163.54|423924140.51|418751106.2|519717427.22|2203029077.58|573120494.41|-71639285.36
        """;

    private const string Sheet4 = """

        Anexa 24
        SITUATIA PRIVIND VENITURILE SI CHELTUIELILE BUGETELOR LOCALE
        PE UNITATI ADMINISTRATIV-TERITORIALE
        Perioada: DEC-2025
        Detaliere pe consiliu, municipii, orase, comune  –  la nivel de titluri de cheltuieli

        Judetul: Alba
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.23+24+…+37)|Din care: pe titluri de cheltuieli
        ( in ordine alfabetica)||Cheltuieli de personal|Bunuri si servicii|Dobanzi|Subventii|Transferuri intre unitati ale administratiei publice|Alte transferuri|Proiecte cu finantare din fonduri externe nerambursabile postaderare|Asistenta sociale|Proiecte cu finantare din fonduri externe nerambursabile aferente cadrului financiar|Alte cheltuieli|Proiecte cu finantare din sumele reprezentand asistenta financiara nerambursabila aferenta PNRR|Proiecte cu finantare din sumele aferente componentei de imprumut PNRR|Cheltuieli de capital|Operatiuni financiare|Plati efectuate in anii precedenti si recuperate in anul curent
        ||||||||||2014-2020
        ||10|20|30|40|51|55|56|57|58|59|60|61|70|79|85
        A|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37
        TOTAL JUDET (A+B+C+D)|2505000121.15|474113795.46|351325749.22|24975838.75|37968137.61|159867797.49|22141351.91|136948617.52|143076792.42|22053898.72|34900181.16|374737193.12|52250364.9|619873129.01|58308772.22|-7541498.36
        A. Consiliu judetean|402750236.98|65791219.63|92345418.89|2763535.62||59570727.52|6632953.61|4079360.16|15639462.45|6009540.17|5020207.66|35995351.67|542760.24|101912610.34|7748105.32|-1301016.3
        B. Total municipii|846391329.75|150898646.89|93369257.98|14454088.37|32830948.54|87068025.4|11292132.09|104156332.71|42951788.23|2031973.74|11933288.44|181049616.31|20294283.66|66326472.88|31739713.16|-4005238.65
        4331201 - MUNICIPIUL SEBES|154346379.32|27615503.56|17688931.09|2525872.84||36929988.75|1413994|1614273.04|8437449.49|1526050.2|1724538.98|34215767.08|97307.91|15178400.01|6540999.72|-1162697.35
        4562923 - MUNICIPIUL ALBA IULIA|424339316.37|82937331.33|55366317.43|7420059.91|32830948.54|27567771.61|9630129.09|23654166.29|21529700.52|505923.54|4816131.1|87882089.63|15629028.54|39869609.02|17112133.69|-2412023.87
        4563007 - MUNICIPIUL BLAJ|192490510.49|16380397|13225610|3226756.37|0|13945187.39|248009|72582366.79|6484572.44|0|5090521.14|50973099.74|443765.9|4143578.61|5994137.55|-247491.44
        4613636 - MUNICIPIUL AIUD|75215123.57|23965415|7088399.46|1281399.25|0|8625077.65|0|6305526.59|6500065.78|0|302097.22|7978659.86|4124181.31|7134885.24|2092442.2|-183025.99
        C. Total orase|304273022.57|72929004.48|31887793.58|5886514.01|182103.56|11973446.47|2107706.49|12986541.65|23009256.74|1284920.9|2540470.91|64821464.75|16894521.46|46469717.47|12140868.63|-841308.53
        D. Total comune|951585531.85|184494924.46|133723278.77|1871700.75|4955085.51|1255598.1|2108559.72|15726383|61476285|12727463.91|15406214.15|92870760.39|14518799.54|405164328.32|6680085.11|-1393934.88
        Judetul: Bucuresti
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.23+24+…+37)|Din care: pe titluri de cheltuieli
        ( in ordine alfabetica)||Cheltuieli de personal|Bunuri si servicii|Dobanzi|Subventii|Transferuri intre unitati ale administratiei publice|Alte transferuri|Proiecte cu finantare din fonduri externe nerambursabile postaderare|Asistenta sociale|Proiecte cu finantare din fonduri externe nerambursabile aferente cadrului financiar|Alte cheltuieli|Proiecte cu finantare din sumele reprezentand asistenta financiara nerambursabila aferenta PNRR|Proiecte cu finantare din sumele aferente componentei de imprumut PNRR|Cheltuieli de capital|Operatiuni financiare|Plati efectuate in anii precedenti si recuperate in anul curent
        ||||||||||2014-2020
        ||10|20|30|40|51|55|56|57|58|59|60|61|70|79|85
        A|22|23|24|25|26|27|28|29|30|31|32|33|34|35|36|37
        TOTAL JUDET (A+B+C+D)|17160877987.82|2129352164.17|3937131123.64|690927674.5|2477406298.96|1479810903.12|313631450.6|735681942.19|1327206306.54|2827163.54|423924140.51|418751106.2|519717427.22|2203029077.58|573120494.41|-71639285.36
        B. Total municipii|17160877987.82|2129352164.17|3937131123.64|690927674.5|2477406298.96|1479810903.12|313631450.6|735681942.19|1327206306.54|2827163.54|423924140.51|418751106.2|519717427.22|2203029077.58|573120494.41|-71639285.36
        4204038 - SECTORUL 2 AL MUNICIPIULUI BUCURESTI|1953780126.33|351488296.7|711102070.82|36373483.6||198655879.75|26721391.22|16456008.41|176854397.36|1364861.35|58806228.6|22740166.87|4054847.4|295648344.95|58858007.47|-5343858.17
        4267117 - MUNICIPIUL BUCURESTI|5883727361.64|425354379.43|315427528.69|301658961.94|2476114966.81|853554420.2|26098187.44|395148824.32|357276469.61|144843.8|249331518.06|40633575.46|0|285559333.67|166257021.46|-8832669.25
        4316422 - Sectorul 4 al Municipiului Bucuresti|2413879457.29|144360647.15|699504299.45|96163321.41||33390828.95|29039026.25|291461235.02|138529962.52|0|1530051.26|43805639.1|445081464.58|462220747.49|34796669.12|-6004435.01
        4340730 - SECTORUL 6 AL MUNICIPIULUI BUCURESTI|1944536074.21|366308494.37|364696492.59|52888935.18|1291332.15|174845830.77|60444618.32|28271989.27|176628295.61|1317458.39|15786951.15|58157482.36|67360099.26|488008009.46|93502998.63|-4972913.3
        4420465 - SECTORUL 3 AL MUNICIPIULUI BUCURESTI|2299563158.3|326017067.56|542287598.91|106415245.78||189917332.49|83850493|1962186.74|176732510.15|0|37158050.02|224475071.57|946883|495438038.28|122439217.67|-8076536.87
        4433953 - SECTORUL 5 AL MUNICIPIULUI BUCURESTI|1168174943.65|201252777.4|605629102.65|82450830.12||23103118.42|12162681|656022.43|160273520.91|0|1814055.15|407187|242237|73211378.44|39527377.01|-32555343.88
        4505359 - SECTORUL 1 AL MUNICIPIULUI BUCURESTI|1497216866.4|314570501.56|698484030.53|14976896.47||6343492.54|75315053.37|1725676|140911150.38|0|59497286.27|28531983.84|2031895.98|102943225.29|57739203.05|-5853528.88
        """;

    private const string Sheet5 = """

        Anexa 24
        SITUATIA PRIVIND VENITURILE SI CHELTUIELILE BUGETELOR LOCALE
        PE UNITATI ADMINISTRATIV-TERITORIALE
        Perioada: DEC-2025

        Total judet  –  la nivel de parti si capitole de cheltuieli
        Judetul: Alba
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.38+39+…+50)|Din care: pe parti si capitole de cheltuieli
        ( in ordine alfabetica)||Servicii publice generale|Aparare, ordine publica si siguranta nationala|Invatamant|Sanatate|Cultua, recreere si religie|Asigurari si asistenta sociala|Locuinte, servicii si dezvoltare publica|Protectia mediului|Actiuni generale economice, comerciale si de munca|Combustibili si energie|Agricultura, silvicultura, piscicultura si vanatoare|Transporturi|Alte actiuni economice
        ||50.02|59.02|65.02|66.02|67.02|68.02|70.02|74.02|80.02|81.02|83.02|84.02|87.02
        A|22|38|39|40|41|42|43|44|45|46|47|48|49|50
        TOTAL JUDET (A+B+C+D)|2505000121.15|344608135.32|39994645.7|343709790.66|69830398.62|163376128.69|387337449.74|359354481.05|189956930.78|683236.94||13547222.62|589136910.2|3464790.83
        A. Consiliu judetean|402750236.98|37263713.52|3946450.67|56296564|33388590.97|38167671.33|109458794.86|9104713.6|2764382.78|0||0|111615084.53|744270.72
        B. Total municipii|846391329.75|102344715.68|22847265.89|137907338.13|19641619.89|66872412.73|102843247.4|157660314.52|49893813.47|||1462736.94|184917865.1
        C. Total orase|304273022.57|44961061.74|8198000.1|47334387.03|7994990.33|14111790.54|47185496.41|60702383.29|16614316.91|0||202188.78|56859756.5|108650.94
        D. Total comune|951585531.85|160038644.38|5002929.04|102171501.5|8805197.43|44224254.09|127849911.07|131887069.64|120684417.62|683236.94||11882296.9|235744204.07|2611869.17
        Judetul: Bucuresti
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.38+39+…+50)|Din care: pe parti si capitole de cheltuieli
        ( in ordine alfabetica)||Servicii publice generale|Aparare, ordine publica si siguranta nationala|Invatamant|Sanatate|Cultua, recreere si religie|Asigurari si asistenta sociala|Locuinte, servicii si dezvoltare publica|Protectia mediului|Actiuni generale economice, comerciale si de munca|Combustibili si energie|Agricultura, silvicultura, piscicultura si vanatoare|Transporturi|Alte actiuni economice
        ||50.02|59.02|65.02|66.02|67.02|68.02|70.02|74.02|80.02|81.02|83.02|84.02|87.02
        A|22|38|39|40|41|42|43|44|45|46|47|48|49|50
        TOTAL JUDET (A+B+C+D)|17160877987.82|2652807355.1|354586338.78|2390330039.19|554741062.06|1687381014.95|2439576777.26|1944702174.97|1417139662.14||1320797818.78|3089996.46|2395635788.13|89960
        B. Total municipii|17160877987.82|2652807355.1|354586338.78|2390330039.19|554741062.06|1687381014.95|2439576777.26|1944702174.97|1417139662.14||1320797818.78|3089996.46|2395635788.13|89960
        """;

    private const string Sheet6 = """

        Anexa 24
        SITUATIA PRIVIND VENITURILE SI CHELTUIELILE BUGETELOR LOCALE
        PE UNITATI ADMINISTRATIV-TERITORIALE
        Perioada: DEC-2025
        Detaliere pe consiliu, municipii, orase, comune  –  la nivel de parti si capitole de cheltuieli
        Judetul: Alba
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.38+39+…+50)|Din care: pe parti si capitole de cheltuieli
        ( in ordine alfabetica)||Servicii publice generale|Aparare, ordine publica si siguranta nationala|Invatamant|Sanatate|Cultua, recreere si religie|Asigurari si asistenta sociala|Locuinte, servicii si dezvoltare publica|Protectia mediului|Actiuni generale economice, comerciale si de munca|Combustibili si energie|Agricultura, silvicultura, piscicultura si vanatoare|Transporturi|Alte actiuni economice
        ||50.02|59.02|65.02|66.02|67.02|68.02|70.02|74.02|80.02|81.02|83.02|84.02|87.02
        A|22|38|39|40|41|42|43|44|45|46|47|48|49|50
        TOTAL JUDET (A+B+C+D)|2505000121.15|344608135.32|39994645.7|343709790.66|69830398.62|163376128.69|387337449.74|359354481.05|189956930.78|683236.94||13547222.62|589136910.2|3464790.83
        A. Consiliu judetean|402750236.98|37263713.52|3946450.67|56296564|33388590.97|38167671.33|109458794.86|9104713.6|2764382.78|0||0|111615084.53|744270.72
        B. Total municipii|846391329.75|102344715.68|22847265.89|137907338.13|19641619.89|66872412.73|102843247.4|157660314.52|49893813.47|||1462736.94|184917865.1
        4331201 - MUNICIPIUL SEBES|154346379.32|23129714.98|3939712.27|28376429.6|7101443.88|6422130.38|22067293.06|33577518.77|25668802.97||||4063333.41
        4562923 - MUNICIPIUL ALBA IULIA|424339316.37|38766511.74|15702451.31|82427585.17|7545811.77|38589801.37|51327249.69|106124279.26|18483514.09|||1462736.94|63909375.03
        4563007 - MUNICIPIUL BLAJ|192490510.49|29068721.95|1636462.98|12021614.21|1229654.94|18532364.39|13450443.01|9651067.4|2955736.23||||103944445.38
        4613636 - MUNICIPIUL AIUD|75215123.57|11379767.01|1568639.33|15081709.15|3764709.3|3328116.59|15998261.64|8307449.09|2785760.18||||13000711.28
        C. Total orase|304273022.57|44961061.74|8198000.1|47334387.03|7994990.33|14111790.54|47185496.41|60702383.29|16614316.91|0||202188.78|56859756.5|108650.94
        D. Total comune|951585531.85|160038644.38|5002929.04|102171501.5|8805197.43|44224254.09|127849911.07|131887069.64|120684417.62|683236.94||11882296.9|235744204.07|2611869.17
        Judetul: Bucuresti
        -lei-
        DENUMIREA UNITATILOR ADMINISTRATIV TERITORIALE|CHELTUIELI TOTALE (col.38+39+…+50)|Din care: pe parti si capitole de cheltuieli
        ( in ordine alfabetica)||Servicii publice generale|Aparare, ordine publica si siguranta nationala|Invatamant|Sanatate|Cultua, recreere si religie|Asigurari si asistenta sociala|Locuinte, servicii si dezvoltare publica|Protectia mediului|Actiuni generale economice, comerciale si de munca|Combustibili si energie|Agricultura, silvicultura, piscicultura si vanatoare|Transporturi|Alte actiuni economice
        ||50.02|59.02|65.02|66.02|67.02|68.02|70.02|74.02|80.02|81.02|83.02|84.02|87.02
        A|22|38|39|40|41|42|43|44|45|46|47|48|49|50
        TOTAL JUDET (A+B+C+D)|17160877987.82|2652807355.1|354586338.78|2390330039.19|554741062.06|1687381014.95|2439576777.26|1944702174.97|1417139662.14||1320797818.78|3089996.46|2395635788.13|89960
        B. Total municipii|17160877987.82|2652807355.1|354586338.78|2390330039.19|554741062.06|1687381014.95|2439576777.26|1944702174.97|1417139662.14||1320797818.78|3089996.46|2395635788.13|89960
        4204038 - SECTORUL 2 AL MUNICIPIULUI BUCURESTI|1953780126.33|173902999.79|69774069.74|598991665.1|15839035.32|236255584.26|401470791.83|174705446.96|223261620.97||||59578912.36
        4267117 - MUNICIPIUL BUCURESTI|5883727361.64|843778193.94|66675931.23|52352925.1|473485432.22|454805952.75|496910547.88|226684541.36|107831634.54||1320797818.78|3089996.46|1837224427.38|89960
        4316422 - Sectorul 4 al Municipiului Bucuresti|2413879457.29|234806987.51|12826911.01|255199736.05|2435705|229940721.78|219418028.55|864227815.95|296164405.97||||298859145.47
        4340730 - SECTORUL 6 AL MUNICIPIULUI BUCURESTI|1944536074.21|220198800.51|60083054.11|358429996.23|11823573.98|251997244.61|390765421.71|391468923.21|174460149.05||||85308910.8|0
        4420465 - SECTORUL 3 AL MUNICIPIULUI BUCURESTI|2299563158.3|587008523.33|59634578.17|577083030.89|237583|285163349.71|313155516.35|176440546.79|212021709.17||||88818320.89
        4433953 - SECTORUL 5 AL MUNICIPIULUI BUCURESTI|1168174943.65|385931178.22|39287013.55|109700495.59|22453130.53|134514184.72|279586077.77|25383290.36|170525833.91||||793739
        4505359 - SECTORUL 1 AL MUNICIPIULUI BUCURESTI|1497216866.4|207180671.8|46304780.97|438572190.23|28466602.01|94703977.12|338270393.17|85791610.34|232874308.53||0||25052332.23|0
        """;

    [Fact]
    public void Recognises_a_workbook_that_stacks_the_counties()
    {
        Assert.True(LocalBudgetStacked.IsStacked(Workbook()));
        Assert.False(LocalBudgetStacked.IsStacked([new Worksheet("1", Rows("|Judeţul: ALBA\n|Perioada: 31.12.2024"))]));
    }

    [Fact]
    public void Reads_each_countys_three_parts_side_by_side_by_their_column_numbers()
    {
        var workbook = LocalBudgetReader.ReadWorkbook(Workbook(), "2025");

        Assert.True(workbook.Stacked);
        Assert.Equal(1, workbook.Scale);
        Assert.Equal(["1 Alba", "2 Bucuresti"], workbook.Counties.Select(c => c.SheetName));
        var alba = workbook.Counties[0];
        Assert.Equal("1", alba.Number);
        Assert.Equal("ABCDT", string.Concat(alba.Subtotals.Keys.Order()));
        Assert.Equal(["MUNICIPIUL SEBES", "MUNICIPIUL ALBA IULIA", "MUNICIPIUL BLAJ", "MUNICIPIUL AIUD"], alba.Rows.Select(r => r.Name));
        Assert.All(alba.Rows, r => Assert.Equal("", r.Siruta)); // the code before the name is the town hall's fiscal code, not SIRUTA
        Assert.Empty(alba.Problems ?? []);

        // Alba Iulia, hand-checked against the file: Sheet2 columns 1, 2, 3; Sheet4 columns 22, 23, 35; Sheet6 column 40.
        var albaIulia = alba.Rows[1].Values;
        Assert.Equal(50, albaIulia.Count);
        Assert.Equal(405358790, At(albaIulia, "revenue"));
        Assert.Equal(215620191.22, At(albaIulia, "own_revenue"));
        Assert.Equal(133243950.12, At(albaIulia, "income_tax_shares"));
        Assert.Equal(424339316.37, At(albaIulia, "expenditure"));
        Assert.Equal(82937331.33, At(albaIulia, "personnel"));
        Assert.Equal(39869609.02, At(albaIulia, "capital"));
        Assert.Equal(82427585.17, At(albaIulia, "education"));
        Assert.Equal(0, At(albaIulia, "vat_rural_infrastructure")); // "X" on the form: 0 in sums and checks …
        Assert.Equal(["vat_rural_infrastructure"], workbook.NotApplicable!); // … but no value published that year

        // The county subtotal sheets become one summary per section, with no national TOTAL row.
        Assert.Equal("TABCD", string.Concat(workbook.Summaries.Select(s => s.Section)));
        Assert.All(workbook.Summaries, s => Assert.True(s.CountiesOnly && s.Total is null));
        Assert.Equal(["1", "2"], workbook.Summaries[0].Rows.Select(r => r.Number));
        Assert.Equal(["Alba"], workbook.Summaries[1].Rows.Select(r => r.Name)); // Bucharest has no county council

        // The form, the "X" cells and the two misspelt headings (read by their codes) are said once for the workbook.
        Assert.Contains(workbook.Remarks, r => r.Contains("stacks the 2 counties", StringComparison.Ordinal));
        Assert.Contains(workbook.Remarks, r => r.Contains("column 12", StringComparison.Ordinal) && r.Contains("\"X\"", StringComparison.Ordinal) && r.Contains("no value is published", StringComparison.Ordinal));
        Assert.Contains(workbook.Remarks, r => r.StartsWith("every county table:", StringComparison.Ordinal) && r.Contains("social_assistance", StringComparison.Ordinal));
        Assert.Contains(workbook.Remarks, r => r.StartsWith("every county table:", StringComparison.Ordinal) && r.Contains("culture_recreation_religion", StringComparison.Ordinal));
        Assert.DoesNotContain(alba.Remarks, r => r.Contains("social_assistance", StringComparison.Ordinal));
    }

    [Fact]
    public void Matches_2025_rows_by_name_and_checks_them_against_the_county_subtotals()
    {
        var workbook = LocalBudgetReader.ReadWorkbook(Workbook(), "2025");
        var issues = new LocalBudgetIssues();
        var edition = LocalBudgetSource.Match(workbook, Geography(), issues, newest: true);

        Assert.Equal(405358790, At(edition.Uats["RO_1017"], "revenue"));
        Assert.Equal(66953570.53, At(edition.Uats["RO_1213"], "revenue")); // Aiud
        Assert.Equal(17078381138.3, At(edition.Uats["RO_179132"], "revenue")); // Bucharest: the sheet's total
        Assert.Equal(17160877987.82, At(edition.Uats["RO_179132"], "expenditure"));
        Assert.Equal(446972079.71, At(edition.Councils["RO121"], "revenue"));
        Assert.Equal(821221293.91 + 300424242.65 + 946551841.73, At(edition.Counties["RO121"], "revenue"), 2);

        var all = issues.Common.Issues.Concat(issues.Uat.Issues).Concat(issues.Council.Issues).ToList();
        Assert.Contains(all, i => i.Code == "source.layout_break");

        // The "X" line has no published value in any view, while revenue (whose identity reads it as 0) is published.
        var published = LocalBudgetBuilder.PublishedValuesOf(LocalBudgetView.Revenue, edition, edition.Uats["RO_1017"]).ToList();
        Assert.DoesNotContain(published, v => v.Indicator == "vat_rural_infrastructure");
        Assert.Contains(published, v => v.Indicator == "own_revenue");
        Assert.Contains(LocalBudgetBuilder.PublishedValuesOf(LocalBudgetView.Headline, edition, edition.Uats["RO_1017"]), v => v.Indicator == "local_budget_revenue" && v.Value == 405358790);
        // Real rows: every identity, subtotal and summary row adds up (beyond rounding), and nothing is a missing TOTAL row.
        Assert.DoesNotContain(all, i => i.Code == IssueCodes.ValueInvalid || i.Code == IssueCodes.SourceSchemaChanged);
        // Sebeș and Blaj are not in the test geography: unmatched and reported, by name.
        Assert.Contains(issues.Uat.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("MUNICIPIUL BLAJ", StringComparison.Ordinal));

        // A county's UAT sheet that no longer equals its subtotal sheet is reported.
        var changed = LocalBudgetReader.ReadWorkbook(Workbook((n, s) => n == 1 ? s.Replace("B. Total municipii|821221293.91|", "B. Total municipii|821221393.91|", StringComparison.Ordinal) : s), "2025");
        var log = new LocalBudgetIssues();
        LocalBudgetSource.Match(changed, Geography(), log, newest: true);
        Assert.Contains(log.Uat.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("section B", StringComparison.Ordinal));
    }

    [Fact]
    public void Rejects_parts_whose_rows_differ()
    {
        var error = Assert.Throws<InvalidDataException>(() => LocalBudgetReader.ReadWorkbook(
            Workbook((n, s) => n == 4 ? string.Join('\n', s.Split('\n').Where(l => !l.StartsWith("4613636 - MUNICIPIUL AIUD", StringComparison.Ordinal))) : s), "2025"));
        Assert.Contains("Alba", error.Message, StringComparison.Ordinal);
        Assert.Contains("Sheet4", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reports_total_expenditure_that_differs_between_the_two_expenditure_sheets()
    {
        var workbook = LocalBudgetReader.ReadWorkbook(
            Workbook((n, s) => n == 6 ? s.Replace("4331201 - MUNICIPIUL SEBES|154346379.32|", "4331201 - MUNICIPIUL SEBES|154346380.32|", StringComparison.Ordinal) : s), "2025");

        var problem = Assert.Single(workbook.Counties[0].Problems ?? []);
        Assert.Contains("column 22", problem, StringComparison.Ordinal);
        Assert.Equal(154346379.32, At(workbook.Counties[0].Rows[0].Values, "expenditure")); // the titles sheet's, which is read first
    }

    [Fact]
    public void Reports_a_stacked_workbook_of_part_of_the_year()
    {
        var workbook = LocalBudgetReader.ReadWorkbook(Workbook((_, s) => s.Replace("Perioada: DEC-2025", "Perioada: SEP-2025", StringComparison.Ordinal)), "2025");

        Assert.All(workbook.Counties, c => Assert.Contains(c.Problems ?? [], p => p.Contains("not the full year 2025", StringComparison.Ordinal)));
    }

    private static List<Worksheet> Workbook(Func<int, string, string>? change = null)
    {
        string[] sheets = [Sheet1, Sheet2, Sheet3, Sheet4, Sheet5, Sheet6];
        return sheets.Select((s, i) => new Worksheet($"Sheet{i + 1}", Rows(change is null ? s : change(i + 1, s)))).ToList();
    }

    private static List<string[]> Rows(string block) => block.Split('\n').Select(l => l.Length == 0 ? [] : l.Split('|')).ToList();

    private static readonly BudgetLayout Layout2025 = LocalBudgetLayouts.ForYear("2025");

    private static double At(IReadOnlyList<double> values, string line) => values[Layout2025.IndexOf(line)];

    /// <summary>Real SIRUTA entities: Alba, two of its municipalities, Bucharest and its six sectors.</summary>
    private static GeographyReference Geography()
    {
        string[] sectors = ["179141", "179150", "179169", "179178", "179187", "179196"];
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO_1017", "RO", GeoLevels.Lau, "Municipiul Alba Iulia", "RO121", RomanianCodes.Of(siruta: "1017", lau: "RO_1017"), "municipiu", true),
            new("RO_1213", "RO", GeoLevels.Lau, "Municipiul Aiud", "RO121", RomanianCodes.Of(siruta: "1213", lau: "RO_1213"), "municipiu", true),
            new("RO_179132", "RO", GeoLevels.Lau, "Municipiul București", "RO321", RomanianCodes.Of(siruta: "179132", lau: "RO_179132"), "municipiu", true),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, sectors.ToDictionary(s => s, _ => "179132"),
            RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }
}
