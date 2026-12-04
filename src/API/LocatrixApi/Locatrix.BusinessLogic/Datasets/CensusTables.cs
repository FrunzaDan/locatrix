using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// The census tables published per UAT through <see cref="CensusTableBuilder"/> (2021 census, final results; checked
/// 2026-12-04: columns, layout, licence as table 1.03, Research/01 §2.1).
/// </summary>
public static class CensusTables
{
    private static IndicatorDefinition Count(string id, string name, string description) =>
        new(id, name, description, "persons", Aggregation.Sum, 0, []);

    private static readonly IndicatorDefinition Resident = Count(
        "resident_population", "Resident population (census 2021)",
        "Usually resident population on 1 December 2021 (census reference moment): people living in the place for at least 12 months, whatever their legal domicile.");

    /// <summary>Table 5.29: resident population by economic activity (active: employed, unemployed; inactive by category).</summary>
    public static readonly CensusTableSpec Activity = new(
        "ro-census-2021-activity", "5.29", null, CensusTableLayout.UrbanRuralColumns,
        ["5.29", "POPULATIA ACTIVA", "POPULATIA INACTIVA", "Populatia ocupata", "Someri", "Elevi/Studenti", "Pensionari", "Casnice",
            "Intretinuti de alte persoane", "Intretinuti de stat sau de organizatii private", "Intretinuti din alte surse", "Alta situatie economica"],
        "Census 2021: active and inactive population per municipality (UAT)",
        "Usually resident population on 1 December 2021 by economic activity: active (employed and unemployed) and inactive (pupils and students, pensioners, homemakers, dependants and others), for every municipality, town and commune (UAT), with INS's county and national figures. From the final results of the 2021 Population and Housing Census.",
        Categories.Labour, ["labour", "employment", "unemployment", "pensioners", "census", "uat"],
        [
            Resident,
            Count("active_population", "Active population (census 2021)",
                "Economically active residents on 1 December 2021: the employed and the unemployed (INS: populația activă)."),
            Count("employed_population", "Employed population (census 2021)",
                "Residents in employment on 1 December 2021 (INS: populația ocupată)."),
            Count("unemployed", "Unemployed (census 2021)",
                "Unemployed residents on 1 December 2021, as the census recorded them (INS: șomeri); not the unemployed registered with ANOFM."),
            Count("inactive_population", "Inactive population (census 2021)",
                "Residents neither employed nor unemployed on 1 December 2021, children included (INS: populația inactivă)."),
            Count("pupils_students", "Pupils and students (census 2021)",
                "Inactive residents in education on 1 December 2021 (INS: elevi/studenți)."),
            Count("pensioners", "Pensioners (census 2021)",
                "Inactive residents receiving a pension on 1 December 2021 (INS: pensionari)."),
            Count("homemakers", "Homemakers (census 2021)",
                "Inactive residents looking after their own household on 1 December 2021 (INS: casnice)."),
            Count("supported_by_persons", "Supported by other persons (census 2021)",
                "Inactive residents supported by other persons on 1 December 2021 (INS: întreținuți de alte persoane)."),
            Count("supported_by_state", "Supported by the state or private organisations (census 2021)",
                "Inactive residents supported by the state or by private organisations on 1 December 2021 (INS: întreținuți de stat sau de organizații private)."),
            Count("supported_other_sources", "Supported from other sources (census 2021)",
                "Inactive residents living from other sources on 1 December 2021 (INS: întreținuți din alte surse)."),
            Count("other_inactive", "Other economic situation (census 2021)",
                "Inactive residents in another economic situation on 1 December 2021 (INS: altă situație economică)."),
        ],
        [(0, [1, 4]), (1, [2, 3]), (4, [5, 6, 7, 8, 9, 10, 11])],
        [
            "INS, Recensământul populației și locuințelor din anul 2021 (RPL2021), date definitive: table 5.29, \"Populația rezidentă activă și inactivă pe județe, medii de rezidență și localități, la 1 decembrie 2021\".",
            "The census's unemployed are not the unemployed registered with ANOFM (dataset ro-registered-unemployment).",
            "Locatrix also checks INS's urban and rural rows: the towns add up to the urban row and the communes to the rural row of each county.",
        ]);

    /// <summary>Table 1.06.2: resident population by place of birth.</summary>
    public static readonly CensusTableSpec Birthplace = new(
        "ro-census-2021-birthplace", "1.06", "1 6 2", CensusTableLayout.CountyRows,
        ["1.6.2", "LOCUL NASTERII", "LOCALITATEA DE RECENZARE", "ALTA LOCALITATE DIN JUDETUL DE RECENZARE", "ALT JUDET", "ALTA TARA",
            "Alta tara UE", "Alta tara din afara UE"],
        "Census 2021: residents by place of birth per municipality (UAT)",
        "Usually resident population on 1 December 2021 by place of birth: the municipality where they were enumerated, another one of the same county (urban or rural), another county (urban or rural), or another country (in the EU or outside it), for every municipality, town and commune (UAT), with INS's county and national figures. From the final results of the 2021 Population and Housing Census.",
        Categories.Demographics, ["population", "migration", "birthplace", "census", "uat"],
        [
            Resident,
            Count("born_here", "Born in the place (census 2021)",
                "Residents born in the municipality where the census enumerated them (INS: localitatea de recensământ)."),
            Count("born_in_county", "Born elsewhere in the county (census 2021)",
                "Residents born in another municipality of the same county (INS: altă localitate din județul de recensământ)."),
            Count("born_in_county_urban", "Born in a town of the county (census 2021)",
                "Residents born in another municipality of the same county that is urban (a city or town)."),
            Count("born_in_county_rural", "Born in a commune of the county (census 2021)",
                "Residents born in another municipality of the same county that is rural (a commune)."),
            Count("born_in_other_county", "Born in another county (census 2021)",
                "Residents born in another county of Romania, Bucharest included (INS: alt județ)."),
            Count("born_in_other_county_urban", "Born in a town of another county (census 2021)",
                "Residents born in a city or town of another county."),
            Count("born_in_other_county_rural", "Born in a commune of another county (census 2021)",
                "Residents born in a commune of another county."),
            Count("born_abroad", "Born abroad (census 2021)",
                "Residents born in another country (INS: altă țară)."),
            Count("born_in_eu", "Born in another EU country (census 2021)",
                "Residents born in another country of the European Union (INS: altă țară UE)."),
            Count("born_outside_eu", "Born outside the EU (census 2021)",
                "Residents born in a country outside the European Union (INS: altă țară din afara UE)."),
        ],
        [(0, [1, 2, 5, 8]), (2, [3, 4]), (5, [6, 7]), (8, [9, 10])],
        [
            "INS, Recensământul populației și locuințelor din anul 2021 (RPL2021), date definitive: table 1.06, \"Populația rezidentă după locul nașterii\" (sheet 1.6.2, by county and municipality, town and commune).",
            "Bucharest has no other municipality in its county, so its \"born elsewhere in the county\" values are \"-\" (none) in the table.",
            "In 65 names the table lacks the letter I after Ț (\"CERU-BACAINȚ\" for Ceru-Băcăinți); they are matched with the letter restored, only where that gives exactly one municipality of the county, and listed in the build report.",
        ]);

    public static IReadOnlyList<CensusTableSpec> All => [Activity, Birthplace];
}
