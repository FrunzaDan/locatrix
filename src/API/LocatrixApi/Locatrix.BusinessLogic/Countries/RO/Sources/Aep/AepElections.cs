using Locatrix.BusinessLogic.Core.Sources;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// One election file read for turnout: which election and round, where the file is and how it is laid out.
/// </summary>
/// <param name="Round">The indicator prefix of the round ("r1", "r2") for elections with rounds; empty otherwise.</param>
/// <param name="Year">The period published (the year of the election day).</param>
/// <param name="Date">The election day (ISO), written in the notes.</param>
/// <param name="Name">The election in words, for notes and the build report.</param>
/// <param name="Package">The data.gov.ro package (its licence is checked); null for prezenta.roaep.ro.</param>
/// <param name="File">The file: the end of the resource URL in <paramref name="Package"/>, or the full URL on prezenta.roaep.ro.</param>
/// <param name="Note">What a reader of this election's values should know; null when nothing.</param>
public sealed record AepElectionFile(
    string Round,
    string Year,
    string Date,
    string Name,
    string? Package,
    string File,
    AepStationLayout Layout,
    string? Note = null)
{
    /// <summary>Further files of the same election read together with <see cref="File"/> (the 2012 locals' regional files).</summary>
    public IReadOnlyList<string> MoreFiles { get; init; } = [];

    /// <summary>The source of the file: AEP's OGL packages, its CC BY 2020 packages, or prezenta.roaep.ro (licence not stated).</summary>
    public string SourceId => Package is null ? SourceRegistry.AepPrezenta.Id
        : Year == "2020" ? SourceRegistry.AepCcBy.Id : SourceRegistry.AepOgl.Id;

    /// <summary>The CKAN licence id the package must still have.</summary>
    public string CkanLicence => Year == "2020" ? SourceRegistry.CkanCcBy40 : SourceRegistry.CkanOglRou10;
}

/// <summary>
/// The elections whose turnout per UAT is published (ADR-0048, plan question 18): every national and local election
/// with a polling-station file on data.gov.ro (2009–2020) or prezenta.roaep.ro (2024–2025). Column names were read from
/// each file on 2026-12-04; a renamed column stops the dataset's build.
/// </summary>
public static class AepElections
{
    private const string Prezenta = "https://prezenta.roaep.ro/";

    // 2009 presidential rounds and referendums: "A" = voters on the copy of the permanent list, "B" = voters who came.
    private static readonly AepStationLayout Sectii2009 = new(true, "JUDET", "SIRUTA", "DENLOC", "SV", "A", "B");

    private static readonly AepStationLayout Ep2009 = new(true, "JUDET", "SIRUTA", "DENLOC", "NSV", "A1", "B");

    private static readonly AepStationLayout Referendum2012 = new(true, "den_jud", "siruta", "denloc", "sv", "ta", "tapu");

    private static readonly AepStationLayout Ep2014 = new(true, "Nume Judet", "SIRUTA", "Localitate", "Nr Sectie Votare",
        "Nr Alegatori Liste Permanente", "Nr Alegatori Prezentati La Urne");

    private static readonly AepStationLayout Presidential2014 = new(true, "Judet", "SIRUTA", "Localitate", "SV",
        "Numărul total al alegătorilor înscrişi în listele electorale permanente", "Numărul total al alegătorilor care s-au prezentat la urne");

    private static readonly AepStationLayout Parliament2016 = new(false, "Denumire circumscriptie", "SIRUTA", "Localitate", "Numar sectie votare", "a1", "b");

    private static readonly AepStationLayout Referendum2018 = new(true, "numecirc", null, "UAT", "sv", "tal", "tapu");

    private static readonly AepStationLayout Ep2019 = new(false, "Județ", null, "Uat", "Nr", "a1", "b");

    private static readonly AepStationLayout Referendum2019 = new(false, "Județ", null, "Uat", "Nr", "1", "2");

    private static readonly AepStationLayout Parliament2020 = new(false, "Denumire circumscriptie", "UAT_SIRUTA", "UAT", "Număr secție de votare", "a1", "b");

    private static readonly AepStationLayout Local2020 = new(false, "county_name", "uat_siruta", "uat_name", "nr_sv", "a1", "b", [("Tip", "P")]);

    // 2012 locals: the circumscription's total row of the mayor ballot (TIPPV 1, polling station 0, competitor code 0),
    // first round of 10 June; TAP = permanent list (pct. a1), TAPU = voters (pct. b). Circumscriptions are named, not coded.
    private static readonly AepStationLayout Local2012 = new(false, "DEN_JUD", null, "DEN_CIRC", "CIRC", "TAP", "TAPU",
        [("TIPPV", "1"), ("SV", "0"), ("CODU", "0"), ("TUR", "1")]);

    /// <summary>The eight regional files of the 2012 locals package (UTF-16, 13–43 MB each).</summary>
    public static readonly IReadOnlyList<string> Local2012Files =
        ["bucuresti-ilfov.csv", "centru.csv", "nord-est.csv", "nord-vest.csv", "sud-est.csv", "sud-muntenia.csv", "sud-vest.csv", "vest.csv"];

    public const string Local2012Package = "alegeri-pentru-autoritatile-administratiei-publice-locale-2012";

    /// <summary>
    /// The 2016 locals of 5 June (data.gov.ro, OGL-ROU-1.0): AEP's package is named "…-2014-t1" but titled "Alegeri pentru
    /// Autoritățile Administrației Publice Locale 2016 tur 1" (created 2016-07-26).
    /// </summary>
    public const string Local2016Package = "alegeri-pentru-autoritatile-administratiei-publice-locale-2014-t1";

    /// <summary>The 2016 package after the mayoral rounds run again on 19 June 2016 ("…-2014-t2", titled "… 2016 tur 2").</summary>
    public const string Local2016RerunPackage = "alegeri-pentru-autoritatile-administratiei-publice-locale-2014-t2";

    // 2016 locals: the first pages of the reports (exportpvpag1.csv, UTF-8, ','), the circumscription's total row ("Nivel"
    // CE) of the mayor ballot ("Alegeri" PRIMARI), one per UAT and one per Bucharest sector, with the UAT's or sector's
    // SIRUTA code; a1 = permanent list, b = voters on every list (AEP's legend alegerilocale2016.txt).
    private static readonly AepStationLayout Local2016 = new(false, "NumeJudet", "Siruta", "Localitate", "NrCircumscriptie", "a1", "b",
        [("Nivel", "CE"), ("Alegeri", "PRIMARI")]);

    // 2012 parliament: a row per station, chamber and candidate, no SIRUTA (the UAT's name in "Localitate"); the Chamber of
    // Deputies' rows are read, a station once.
    private static readonly AepStationLayout Parliament2012 = new(false, "numeCircumscriptie", null, "Localitate", "numarSectie",
        "NrAlegatoriListePermanent", "NrAlegatoriPrezentatiLaUrne", [("numeTipColegiu", "CAMERA DEPUTATILOR")]);

    // Presence files: SIRUTA first; the UAT's name when a code is missing or gone (nine 2019 stations have none; Băneasa's
    // 63171), its county by the file's licence-plate code (learned from the file's own coded stations).
    private static readonly AepStationLayout Presence = new(false, "Judet", "Siruta", "UAT", "Nr sectie de votare", "Înscriși pe liste permanente", "LT");

    // prezenta.roaep.ro's presence files of 2019 ("Votanti lista") and 2020 ("Votanti pe lista permanenta"; the 2020
    // locals file heads its county column "JudetX"): the voters on the station's permanent list, as later "Înscriși pe
    // liste permanente".
    private static readonly AepStationLayout Presence2019 = new(false, "Judet", "Siruta", "UAT", "Nr sectie de votare", "Votanti lista", "LT");

    private static readonly AepStationLayout Presence2020 = new(false, "Judet", "Siruta", "UAT", "Nr sectie de votare", "Votanti pe lista permanenta", "LT");

    private static readonly AepStationLayout PresenceLocal2020 = Presence2020 with { County = "JudetX" };

    /// <summary>The presence file of an election on prezenta.roaep.ro: 2019 under <c>data/presence/csv</c>, later under <c>data/csv/simpv</c>.</summary>
    private static string PresenceFile(string election) =>
        Prezenta + election + (election.EndsWith("2019", StringComparison.Ordinal) ? "/data/presence/csv/presence_now.csv" : "/data/csv/simpv/presence_now.csv");

    /// <summary>
    /// The voters' age groups and sex as prezenta.roaep.ro's presence files give them (one column each, the same ten in
    /// every file 2019–2025): column → indicator id part, sex and ages in words. The files' columns per single year of
    /// age are never read.
    /// </summary>
    public static readonly IReadOnlyList<(string Column, string Id, string Sex, string Ages)> AgeSexBands =
    [
        ("Barbati 18-24", "men_18_24", "men", "18–24"),
        ("Barbati 25-34", "men_25_34", "men", "25–34"),
        ("Barbati 35-44", "men_35_44", "men", "35–44"),
        ("Barbati 45-64", "men_45_64", "men", "45–64"),
        ("Barbati 65+", "men_65_plus", "men", "65 and over"),
        ("Femei 18-24", "women_18_24", "women", "18–24"),
        ("Femei 25-34", "women_25_34", "women", "25–34"),
        ("Femei 35-44", "women_35_44", "women", "35–44"),
        ("Femei 45-64", "women_45_64", "women", "45–64"),
        ("Femei 65+", "women_65_plus", "women", "65 and over"),
    ];

    /// <summary>Election type (the dataset id's last part) → its files.</summary>
    public static readonly IReadOnlyDictionary<string, IReadOnlyList<AepElectionFile>> Turnout = new Dictionary<string, IReadOnlyList<AepElectionFile>>(StringComparer.Ordinal)
    {
        ["presidential"] =
        [
            new("r1", "2009", "2009-11-22", "presidential election of 22 November 2009, first round", "alegeri-prezidentiale-2009", "sectii-p.xls", Sectii2009),
            new("r2", "2009", "2009-12-06", "presidential election of 6 December 2009, second round", "alegeri-prezidentiale-2009", "sectii-tur2.xls", Sectii2009),
            new("r1", "2014", "2014-11-02", "presidential election of 2 November 2014, first round", "alegeri-prezidentiale-2014", "siap2014-stat-statistica-la-nivel-de-sectie-de-votare.xls", Presidential2014),
            new("r2", "2014", "2014-11-16", "presidential election of 16 November 2014, second round", "alegeri-prezidentiale-2014", "siap2014-stat-statistica-la-nivel-de-sectie-de-votare1.xls", Presidential2014),
            new("r1", "2019", "2019-11-10", "presidential election of 10 November 2019, first round", null, PresenceFile("prezidentiale10112019"), Presence2019,
                "2019: AEP's presence file (prezenta.roaep.ro), the count of voters at the polling stations' electronic check-in (SIMPV); data.gov.ro has no 2019 presidential package."),
            new("r2", "2019", "2019-11-24", "presidential election of 24 November 2019, second round", null, PresenceFile("prezidentiale24112019"), Presence2019),
            new("r1", "2024", "2024-11-24", "presidential election of 24 November 2024, first round", null, Prezenta + "prezidentiale24112024/data/csv/simpv/presence_now.csv", Presence,
                "The first round of 24 November 2024 was annulled by the Constitutional Court on 6 December 2024 (the election was run again in 2025); its turnout is shown as AEP recorded it."),
            new("r1", "2025", "2025-05-04", "presidential election of 4 May 2025, first round", null, Prezenta + "prezidentiale04052025/data/csv/simpv/presence_now.csv", Presence),
            new("r2", "2025", "2025-05-18", "presidential election of 18 May 2025, second round", null, Prezenta + "prezidentiale18052025/data/csv/simpv/presence_now.csv", Presence),
        ],
        ["parliamentary"] =
        [
            new("", "2012", "2012-12-09", "parliamentary election of 9 December 2012 (Chamber of Deputies)", "alegeri-pentru-camera-deputatilor-si-senat-2012", "rezultatenivelsectieparlamentare2012.csv", Parliament2012,
                "The 2012 file names each station's UAT without SIRUTA codes: Locatrix matched the names (non-exact and unmatched names are in the build report); the Chamber of Deputies' rows are read. The Central Electoral Bureau's 41.76 % divides the voters by every list (permanent, supplementary, special ballot box: 18,423,066); here, as for the other years, by the permanent lists."),
            new("", "2016", "2016-12-11", "parliamentary election of 11 December 2016 (Chamber of Deputies)", "alegeri_parlamentare_2016", "siap2016cd2016121419150015-2.csv", Parliament2016),
            new("", "2020", "2020-12-06", "parliamentary election of 6 December 2020 (Chamber of Deputies)", "alegerea-senatului-si-a-camerei-deputatilor-din-6-decembrie-2020", "rezultate-finale-vot-sectie-cd.csv", Parliament2020),
            new("", "2024", "2024-12-01", "parliamentary election of 1 December 2024", null, Prezenta + "parlamentare01122024/data/csv/simpv/presence_now.csv", Presence),
        ],
        ["european"] =
        [
            new("", "2009", "2009-06-07", "European Parliament election of 7 June 2009", "alegerea-membrilor-din-romania-pentru-parlamentul-european-2009", "xsv-date.xls", Ep2009,
                "AEP's 2009 file stops at its 16,384th row (Excel 95's limit) inside Vâlcea's list: Vâlcea, Vrancea and Bucharest have no value for 2009, and there is no national value."),
            new("", "2014", "2014-05-25", "European Parliament election of 25 May 2014", "alegerea-membrilor-din-romania-pentru-parlamentul-european-2014", "siaep2014-stat-statistica-la-nivel-de-sectie-de-votare1.xls", Ep2014),
            new("", "2019", "2019-05-26", "European Parliament election of 26 May 2019", "europarlamentare_2019", "rezultateromania.csv", Ep2019,
                "The 2019 file names each station's UAT and county without SIRUTA codes: Locatrix matched the names (unmatched names are in the build report); stations abroad are in a separate file, not read."),
            new("", "2024", "2024-06-09", "European Parliament election of 9 June 2024", null, Prezenta + "europarlamentare09062024/data/csv/simpv/presence_now.csv", Presence),
        ],
        ["local"] =
        [
            new("", "2012", "2012-06-10", "local elections of 10 June 2012 (mayor ballot)", Local2012Package, Local2012Files[0], Local2012,
                "2012: the mayor ballot's totals per circumscription (one per UAT; Bucharest's sectors added up into Bucharest), matched to UATs by name (unmatched names are in the build report); the rounds run again on 24 June 2012 are not merged.")
            {
                MoreFiles = [.. Local2012Files.Skip(1)],
            },
            new("", "2016", "2016-06-05", "local elections of 5 June 2016 (mayor ballot)", Local2016Package, "exportpvpag1.csv", Local2016,
                "2016: the mayor ballot's totals per circumscription (one per UAT; Bucharest's sectors added up into Bucharest), by SIRUTA code. The Central Electoral Bureau's 48.17 % divides the voters by every list (permanent, complementary, supplementary, special ballot box: 18,462,456); here, as for the other years, by the permanent lists. The mayoral rounds run again on 19 June 2016 are not merged."),
            new("", "2020", "2020-09-27", "local elections of 27 September 2020 (mayor ballot)", "alegeri-pentru-autoritatile-administratiei-publice-locale-2020", "bd_sectii_27.09.202024.01.2021.csv", Local2020,
                "Read from the mayor ballot (in Bucharest, the sector mayor's) of each polling station."),
            new("", "2024", "2024-06-09", "local elections of 9 June 2024", null, Prezenta + "locale09062024v2/data/csv/simpv/presence_now.csv", Presence),
        ],
        ["referendum"] =
        [
            new("", "2009", "2009-11-22", "national referendum of 22 November 2009 on a one-chamber parliament", "referendumul-pentru-un-parlament-unicameral-2009", "sectii-rpu.xls", Sectii2009,
                "2009: the referendum on a one-chamber parliament; the referendum of the same day on at most 300 members of parliament is not shown (one value per year)."),
            new("", "2012", "2012-07-29", "national referendum of 29 July 2012 on removing the President", "referendum-national-pentru-demiterea-presedintelui-romaniei-2012", "sv-date.xls", Referendum2012),
            new("", "2018", "2018-10-07", "national referendum of 6–7 October 2018 on the definition of the family", "referendum_2018", "rezultatereferendum2018.xlsx", Referendum2018,
                "The 2018 file names each station's UAT and county without SIRUTA codes: Locatrix matched the names (unmatched names are in the build report)."),
            new("", "2019", "2019-05-26", "national referendum of 26 May 2019 on justice (question 1)", "referendum_mai_2019", "rezultateromaniaintrebarea1.csv", Referendum2019,
                "2019: the ballot of question 1; the file names each station's UAT and county without SIRUTA codes (Locatrix matched the names); stations abroad are in a separate file, not read."),
        ],
    };

    /// <summary>
    /// Election type → the presence files of prezenta.roaep.ro, which count the voters per polling station by age group and
    /// sex (ADR-0048, plan question 15): every election with such a file, 2019–2025.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, IReadOnlyList<AepElectionFile>> AgeSex = new Dictionary<string, IReadOnlyList<AepElectionFile>>(StringComparer.Ordinal)
    {
        ["presidential"] =
        [
            .. Turnout["presidential"].Where(f => f.Package is null),
        ],
        ["parliamentary"] =
        [
            new("", "2020", "2020-12-06", "parliamentary election of 6 December 2020", null, PresenceFile("parlamentare06122020"), Presence2020),
            .. Turnout["parliamentary"].Where(f => f.Package is null),
        ],
        ["european"] =
        [
            new("", "2019", "2019-05-26", "European Parliament election of 26 May 2019", null, PresenceFile("europarlamentare26052019"), Presence2019),
            .. Turnout["european"].Where(f => f.Package is null),
        ],
        ["local"] =
        [
            new("", "2020", "2020-09-27", "local elections of 27 September 2020", null, PresenceFile("locale27092020"), PresenceLocal2020),
            .. Turnout["local"].Where(f => f.Package is null),
        ],
        ["referendum"] =
        [
            new("", "2019", "2019-05-26", "national referendum of 26 May 2019 on justice", null, PresenceFile("referendum26052019"), Presence2019),
        ],
    };

    /// <summary>The English words of an election type, for titles ("Presidential election").</summary>
    public static string TypeName(string type) => type switch
    {
        "presidential" => "presidential election",
        "parliamentary" => "parliamentary election",
        "european" => "European Parliament election",
        "local" => "local elections",
        "referendum" => "national referendum",
        _ => throw new ArgumentOutOfRangeException(nameof(type), type, "Unknown election type."),
    };
}
