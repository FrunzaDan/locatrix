namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// One election file read for its competitors' votes: the election (its polling-station layout, licence and source as for
/// turnout) and where the competitors are. Exactly one of <see cref="After"/>, <see cref="Coded"/> and
/// <see cref="PerRow"/> says how they are written, or none when every competitor's column ends in
/// <see cref="AepVoteReader.VotesSuffix"/> (prezenta.roaep.ro, 2024–2025).
/// </summary>
/// <param name="Valid">The column with the station's valid votes, compared with the sum of its competitors.</param>
/// <param name="OnBallot">The slugs of the competitors with their own indicators on this ballot; the reader checks them.</param>
public sealed record AepVoteFile(AepElectionFile Election, string Valid, IReadOnlyList<string> OnBallot)
{
    /// <summary>The last column before the competitors', whose columns are headed by their names; null when not laid out so.</summary>
    public string? After { get; init; }

    /// <summary>Columns after <see cref="After"/> that are no competitor's.</summary>
    public IReadOnlyList<string> NotCompetitors { get; init; } = [];

    /// <summary>Coded columns ("P1", "g1") and the competitor AEP's legend gives each; an independent of a party ballot is <see cref="AepCompetitors.Independents"/>.</summary>
    public IReadOnlyList<(string Column, string Name)> Coded { get; init; } = [];

    /// <summary>For a file with a row per station and competitor: the competitor's column and its votes'.</summary>
    public (string Competitor, string Votes)? PerRow { get; init; }

    /// <summary>
    /// How many columns are headed by an independent's name with nothing marking him as one (European ballots): the reader
    /// stops when the columns it knows no party for are not this many. Their names are never kept or reported.
    /// </summary>
    public int UnmarkedIndependents { get; init; }

    /// <summary>True when competitors without their own indicators, or independents, are on this ballot.</summary>
    public bool HasOther { get; init; } = true;

    public bool HasIndependents { get; init; }
}

/// <summary>
/// The elections whose votes per competitor are published per UAT (owner, 2026-12-21): every national election with a
/// polling-station results file, 2009–2025. The files of 2009–2020 on data.gov.ro are those of the turnout datasets; those
/// of 2019 (presidential), 2024 and 2025 are the count's own files on prezenta.roaep.ro (the turnout reads the presence files).
/// Column names, codes and totals were read from each file on 2026-12-21.
/// </summary>
public static class AepVoteElections
{
    private const string Prezenta = "https://prezenta.roaep.ro/";

    /// <summary>prezenta.roaep.ro's files of 2024 and 2025: a = permanent list, b = voters.</summary>
    private static readonly AepStationLayout Results2024 = new(false, "precinct_county_name", "uat_siruta", "uat_name", "precinct_nr", "a", "b");

    private static readonly AepStationLayout Results2019 = new(false, "Județ", "Siruta", "Uat", "Nr", "a", "b");

    private const string Valid2014 = "Numărul total al voturilor valabil exprimate";

    /// <summary>The 14 candidates of 10 November 2019, coded g1–g14 (legend: the results site's own script).</summary>
    private static readonly IReadOnlyList<(string, string)> Coded2019 =
    [
        ("g1", "KLAUS-WERNER IOHANNIS"), ("g2", "THEODOR PALEOLOGU"), ("g3", "ILIE-DAN BARNA"), ("g4", "HUNOR KELEMEN"),
        ("g5", "VASILICA-VIORICA DĂNCILĂ"), ("g6", "CĂTĂLIN-SORIN IVAN"), ("g7", "NINEL PEIA"), ("g8", "SEBASTIAN-CONSTANTIN POPESCU"),
        ("g9", "JOHN-ION BANU"), ("g10", "MIRCEA DIACONU"), ("g11", "BOGDAN-DRAGOS-AURELIU MARIAN-STANOEVICI"),
        ("g12", "RAMONA-IOANA BRUYNSEELS"), ("g13", "VIOREL CATARAMĂ"), ("g14", "ALEXANDRU CUMPĂNAȘU"),
    ];

    /// <summary>The 12 candidates of 22 November 2009, coded P1–P12 (legend: the package's Structura_baza_date.xls).</summary>
    private static readonly IReadOnlyList<(string, string)> Coded2009 =
    [
        ("P1", "GEORGE-CRIN-LAURENȚIU ANTONESCU"), ("P2", "MIRCEA-DAN GEOANĂ"), ("P3", "HUNOR KELEMEN"), ("P4", "TRAIAN BĂSESCU"),
        ("P5", "SORIN-MIRCEA OPRESCU"), ("P6", "GEORGE BECALI"), ("P7", "OVIDIU-CRISTIAN IANE"), ("P8", "GHEORGHE-EDUARD MANOLE"),
        ("P9", "CORNELIU VADIM-TUDOR"), ("P10", "REMUS-FLORINEL CERNEA"), ("P11", "CONSTANTIN-NINEL POTIRCA"), ("P12", "CONSTANTIN ROTARU"),
    ];

    /// <summary>Election type (the dataset id's last part) → its files.</summary>
    public static readonly IReadOnlyDictionary<string, IReadOnlyList<AepVoteFile>> Files = new Dictionary<string, IReadOnlyList<AepVoteFile>>(StringComparer.Ordinal)
    {
        ["presidential"] =
        [
            new(Turnout("presidential", "2009", "r1"), "C", ["basescu", "geoana", "antonescu", "vadim_tudor", "kelemen", "oprescu", "becali"]) { Coded = Coded2009 },
            new(Turnout("presidential", "2009", "r2"), "C", ["basescu", "geoana"]) { Coded = [("P1", "TRAIAN BĂSESCU"), ("P2", "MIRCEA-DAN GEOANĂ")], HasOther = false },
            new(Turnout("presidential", "2014", "r1"), Valid2014,
                ["ponta", "iohannis", "popescu_tariceanu", "udrea", "macovei", "diaconescu_dan", "vadim_tudor", "kelemen", "melescanu"])
            { After = "Numărul buletinelor de vot neîntrebuinţate şi anulate" },
            new(Turnout("presidential", "2014", "r2"), Valid2014, ["ponta", "iohannis"]) { After = "Numărul buletinelor de vot neîntrebuinţate şi anulate", HasOther = false },
            new(Results("r1", "2019", "2019-11-10", "presidential election of 10 November 2019, first round", "prezidentiale10112019/data/pv/csv/pv_RO_PRSD_FINAL.csv", Results2019,
                    "2019: the presidential results files hold the polling stations in Romania only."),
                "c", ["iohannis", "dancila", "barna", "diaconu", "paleologu", "kelemen", "bruynseels", "cumpanasu"]) { Coded = Coded2019 },
            new(Results("r2", "2019", "2019-11-24", "presidential election of 24 November 2019, second round", "prezidentiale24112019/data/pv/csv/pv_RO_PRSD_FINAL.csv", Results2019),
                "c", ["iohannis", "dancila"]) { Coded = [("g1", "KLAUS-WERNER IOHANNIS"), ("g2", "VASILICA-VIORICA DĂNCILĂ")], HasOther = false },
            new(Results("r1", "2024", "2024-11-24", "presidential election of 24 November 2024, first round", "prezidentiale24112024/data/csv/sicpv/pv_part_cntry_prsd.csv", Results2024,
                    "The first round of 24 November 2024 was annulled by the Constitutional Court on 6 December 2024 (the election was run again in 2025); its votes are shown as AEP recorded them."),
                "c", ["georgescu", "lasconi", "ciolacu", "simion", "ciuca", "geoana", "kelemen", "diaconescu", "terhes"]),
            new(Results("r1", "2025", "2025-05-04", "presidential election of 4 May 2025, first round", "prezidentiale04052025/data/csv/sicpv/pv_part_cntry_prsd.csv", Results2024),
                "c", ["simion", "dan", "antonescu", "ponta", "lasconi", "terhes"]),
            new(Results("r2", "2025", "2025-05-18", "presidential election of 18 May 2025, second round", "prezidentiale18052025/data/csv/sicpv/pv_part_cntry_prsd.csv", Results2024),
                "c", ["dan", "simion"]) { HasOther = false },
        ],
        ["parliamentary"] =
        [
            new(Turnout("parliamentary", "2012") with
                {
                    Note = "2012: the Chamber of Deputies was elected in single-member constituencies (\"colegii uninominale\"): a party's votes are its candidates' votes. The file names each station's UAT without SIRUTA codes: Clar matched the names (non-exact and unmatched names are in the update report). It gives no party for the candidates of 11 constituencies (\"NULL\"): they are counted as independents.",
                },
                "TotalVoturiValabilExprimateLaNivelSectie", ["usl", "ard", "ppdd", "udmr", "prm", "per"]) { PerRow = ("numeCompetitor", "VoturiCandidat"), HasIndependents = true },
            new(Turnout("parliamentary", "2016"), "e", ["psd", "pnl", "usr", "udmr", "alde", "pmp", "pru", "prm", "per", "ppu"])
            { After = "g", NotCompetitors = ["Data trimiterii Procesului-verbal"], HasIndependents = true },
            new(Turnout("parliamentary", "2020"), "e", ["psd", "pnl", "usr_plus", "aur", "udmr", "pmp", "pro_romania", "per", "ppu", "prm"])
            { After = "g", HasIndependents = true },
            new(Results("", "2024", "2024-12-01", "parliamentary election of 1 December 2024 (Chamber of Deputies)", "parlamentare01122024/data/csv/sicpv/pv_part_cntry_cd.csv", Results2024),
                "e", ["psd", "aur", "pnl", "usr", "sos", "pot", "udmr", "sens", "forta_dreptei", "psdu", "reper", "drept", "per"]) { HasIndependents = true },
        ],
        ["senate"] =
        [
            new(Senate("2012", "2012-12-09", "Senate election of 9 December 2012",
                    "2012: the Senate was elected in single-member constituencies (\"colegii uninominale\"): a party's votes are its candidates' votes. The file names each station's UAT without SIRUTA codes: Clar matched the names (non-exact and unmatched names are in the update report). Candidates without a party in the file (\"NULL\") are counted as independents.") with
                { Layout = Turnout("parliamentary", "2012").Layout with { Filter = [("numeTipColegiu", "SENAT")] } },
                "TotalVoturiValabilExprimateLaNivelSectie", ["usl", "ard", "ppdd", "udmr", "prm", "per"]) { PerRow = ("numeCompetitor", "VoturiCandidat"), HasIndependents = true },
            new(Senate("2016", "2016-12-11", "Senate election of 11 December 2016") with { File = "siap2016s2016121419150015-3.csv" }, "e",
                ["psd", "pnl", "usr", "udmr", "alde", "pmp", "pru", "prm", "per", "ppu"])
            { After = "g", NotCompetitors = ["Data trimiterii Procesului-verbal"], HasIndependents = true },
            new(Senate("2020", "2020-12-06", "Senate election of 6 December 2020") with { File = "rezultate-finale-vot-sectie-senat.csv" }, "e",
                ["psd", "pnl", "usr_plus", "aur", "udmr", "pmp", "pro_romania", "per", "ppu", "prm"])
            { After = "g", HasIndependents = true },
            new(Results("", "2024", "2024-12-01", "Senate election of 1 December 2024", "parlamentare01122024/data/csv/sicpv/pv_part_cntry_s.csv", Results2024),
                "e", ["psd", "aur", "pnl", "usr", "sos", "pot", "udmr", "sens", "forta_dreptei", "psdu", "reper", "drept", "per"]) { HasIndependents = true },
        ],
        ["european"] =
        [
            new(Turnout("european", "2009"), "E", ["psd_pc", "pdl", "pnl", "udmr", "prm", "pntcd", "forta_civica"])
            {
                Coded =
                [
                    ("P1", "PARTIDUL NAȚIONAL LIBERAL"), ("P2", "UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA"), ("P3", "PARTIDUL DEMOCRAT LIBERAL"),
                    ("P4", "ALIANȚA ELECTORALĂ PSD+PC"), ("P5", "PARTIDUL NAȚIONAL ȚĂRĂNESC CREȘTIN DEMOCRAT"), ("P6", "FORȚA CIVICĂ"),
                    ("P7", "PARTIDUL ROMÂNIA MARE"), ("P8", AepCompetitors.Independents), ("P9", AepCompetitors.Independents),
                ],
                HasOther = false,
                HasIndependents = true,
            },
            new(Turnout("european", "2014"), "Total Voturi Valabil Exprimate La Nivel Sectie",
                ["psd_unpr_pc", "pnl", "pdl", "udmr", "pmp", "ppdd", "prm", "forta_civica", "per", "pntcd"])
            { After = "Nr Voturi Nule", UnmarkedIndependents = 8, HasIndependents = true },
            new(Turnout("european", "2019"), "e", ["pnl", "psd", "usr_plus", "pro_romania", "pmp", "udmr", "alde"])
            {
                Coded =
                [
                    ("g1", "PARTIDUL SOCIAL DEMOCRAT"), ("g2", "ALIANȚA 2020 USR PLUS"), ("g3", "PARTIDUL PRO ROMÂNIA"),
                    ("g4", "UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA"), ("g5", "PARTIDUL NAȚIONAL LIBERAL"),
                    ("g6", "PARTIDUL ALIANȚA LIBERALILOR ȘI DEMOCRAȚILOR"), ("g7", "PARTIDUL PRODEMO"), ("g8", "PARTIDUL MIȘCAREA POPULARĂ"),
                    ("g9", "PARTIDUL SOCIALIST ROMÂN"), ("g10", "PARTIDUL SOCIAL DEMOCRAT INDEPENDENT"), ("g11", "PARTIDUL ROMÂNIA UNITĂ"),
                    ("g12", "UNIUNEA NAȚIONALĂ PENTRU PROGRESUL ROMÂNIEI"), ("g13", "BLOCUL UNITĂȚII NAȚIONALE"),
                    ("g14", AepCompetitors.Independents), ("g15", AepCompetitors.Independents), ("g16", AepCompetitors.Independents),
                ],
                HasIndependents = true,
            },
            new(Results("", "2024", "2024-06-09", "European Parliament election of 9 June 2024", "europarlamentare09062024/data/csv/sicpv/pv_final_cntry_eup.csv", Results2024),
                "e", ["psd_pnl", "alianta_aur", "dreapta_unita", "udmr", "sos", "reper", "pdu", "pusl", "prm"]) { UnmarkedIndependents = 4, HasIndependents = true },
        ],
    };

    /// <summary>The words of a votes dataset's election type, for its title.</summary>
    public static string TypeName(string type) => type switch
    {
        "parliamentary" => "parliamentary election, Chamber of Deputies",
        "senate" => "parliamentary election, Senate",
        _ => ElectionName(type),
    };

    /// <summary>The words of a votes dataset's election type in its indicators' names.</summary>
    public static string ElectionName(string type) => type == "senate" ? "Senate election" : AepElections.TypeName(type);

    /// <summary>The Senate's ballot of a parliamentary election: the Chamber's file, layout and package, unless changed.</summary>
    private static AepElectionFile Senate(string year, string date, string name, string? note = null) =>
        Turnout("parliamentary", year) with { Date = date, Name = name, Note = note };

    private static AepElectionFile Turnout(string type, string year, string round = "") =>
        AepElections.Turnout[type].Single(f => f.Year == year && f.Round == round);

    private static AepElectionFile Results(string round, string year, string date, string name, string path, AepStationLayout layout, string? note = null) =>
        new(round, year, date, name, null, Prezenta + path, layout, note);
}
