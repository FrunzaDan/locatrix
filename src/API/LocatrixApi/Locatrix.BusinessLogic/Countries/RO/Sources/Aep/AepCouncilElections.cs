namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>How a council election's files are written; each has its reader in <see cref="AepCouncilReader"/>.</summary>
public enum AepCouncilLayout
{
    /// <summary>2012: AEP's regional files, a row per station (or per circumscription's total) and competitor.</summary>
    Regional2012,

    /// <summary>2016: the reports with the votes per competitor, and the list of competitors who won seats.</summary>
    Reports2016,

    /// <summary>2020 county councils: a row per station and competitor.</summary>
    StationRows2020,

    /// <summary>prezenta.roaep.ro, 2020 and 2024: a file per county with a column per competitor.</summary>
    CountyFiles,
}

/// <summary>One council election: its files and the parties with their own line on its ballots.</summary>
/// <param name="Election">The election; its file holds the votes (for <see cref="AepCouncilLayout.CountyFiles"/>, the start of each county's file name).</param>
/// <param name="OnBallot">The slugs of <see cref="AepCompetitors.Councils"/> on this election's ballots; the builder checks them.</param>
public sealed record AepCouncilFile(AepElectionFile Election, AepCouncilLayout Layout, IReadOnlyList<string> OnBallot)
{
    /// <summary>
    /// The file with the seats when the votes' file has none, or AEP's own national count to compare with
    /// (<see cref="AepCouncilLayout.CountyFiles"/>). A resource of the election's package, or a URL.
    /// </summary>
    public string? SeatsFile { get; init; }

    /// <summary>
    /// Parties on ballots of the county files that AEP's national file leaves out (Bucharest is not in it in 2024). A column
    /// on neither list is an independent candidate's.
    /// </summary>
    public IReadOnlyList<string> MoreParties { get; init; } = [];
}

/// <summary>
/// The local elections whose council votes and seats are published (ADR-0131): 2012, 2016, 2020 and 2024, first round. The
/// files, their columns and totals were read on 2026-12-26; votes and seats of every file add up to AEP's own totals.
/// </summary>
public static class AepCouncilElections
{
    /// <summary>The councils of municipalities, towns, communes and Bucharest's sectors.</summary>
    public const string Local = "local-council";

    /// <summary>The county councils and the General Council of Bucharest.</summary>
    public const string County = "county-council";

    private const string Results2020 = "https://prezenta.roaep.ro/locale27092020/data/csv/sicpv/";

    // The columns are found by each layout's reader, so the station layout of the turnout is not used here.
    private static readonly AepStationLayout None = new(false, "", null, null, "", "", "");

    private static readonly string[] Files2012Rest = [.. AepElections.Local2012Files.Skip(1)];

    public static readonly IReadOnlyDictionary<string, IReadOnlyList<AepCouncilFile>> Files = new Dictionary<string, IReadOnlyList<AepCouncilFile>>(StringComparer.Ordinal)
    {
        [Local] =
        [
            new(new("", "2012", "2012-06-10", "local council elections of 10 June 2012", AepElections.Local2012Package, AepElections.Local2012Files[0], None) { MoreFiles = Files2012Rest },
                AepCouncilLayout.Regional2012, ["usl", "pdl", "ppdd", "psd", "pnl", "udmr", "unpr", "prm", "per"]),
            new(new("", "2016", "2016-06-05", "local council elections of 5 June 2016", AepElections.Local2016Package, "exportpvpag2.csv", None),
                AepCouncilLayout.Reports2016, ["psd", "pnl", "alde", "udmr", "pmp", "psd_unpr", "unpr", "psro", "per", "prm"]) { SeatsFile = AepMayorPartyBuilder.Local2016MandatesFile },
            new(new("", "2020", "2020-09-27", "local council elections of 27 September 2020", null, Results2020 + "pv_final_cnty_cl_", None),
                AepCouncilLayout.CountyFiles, ["pnl", "psd", "usr_plus", "pmp", "pro_romania", "udmr", "alde", "per", "usr", "aur", "prm", "unpr"]) { SeatsFile = Results2020 + "pv_final_cntry_cl.csv" },
            new(new("", "2024", "2024-06-09", "local council elections of 9 June 2024", null, AepMayorPartyBuilder.Local2024Base + "pv_final_cnty_cl_", None),
                AepCouncilLayout.CountyFiles, ["psd", "pnl", "aur", "dreapta_unita", "udmr", "psd_pnl", "usr", "pusl", "sos", "pmp", "per", "pro_romania", "prm"])
            {
                SeatsFile = AepMayorPartyBuilder.Local2024Base + "pv_final_cntry_cl.csv",
                MoreParties = ["ALIANȚA REPER SENS URS.PDF PENTRU SECTORUL 3", "PARTIDUL SOCIAL DEMOCRAT UNIT"],
            },
        ],
        [County] =
        [
            new(new("", "2012", "2012-06-10", "county council elections of 10 June 2012", AepElections.Local2012Package, AepElections.Local2012Files[0], None) { MoreFiles = Files2012Rest },
                AepCouncilLayout.Regional2012, ["usl", "pdl", "ppdd", "udmr", "unpr", "prm", "per", "psd", "pnl"]),
            new(new("", "2016", "2016-06-05", "county council elections of 5 June 2016", AepElections.Local2016Package, "exportpvpag2.csv", None),
                AepCouncilLayout.Reports2016, ["psd", "pnl", "alde", "udmr", "psd_unpr", "pmp", "unpr", "psro", "per", "prm"]) { SeatsFile = AepMayorPartyBuilder.Local2016MandatesFile },
            new(new("", "2020", "2020-09-27", "county council elections of 27 September 2020", AepMayorPartyBuilder.Local2020Package, AepMayorPartyBuilder.Local2020File, None),
                AepCouncilLayout.StationRows2020, ["pnl", "psd", "usr_plus", "pmp", "udmr", "pro_romania", "alde", "per", "aur", "prm"]) { SeatsFile = "pv_final_cntry_cj.csv" },
            new(new("", "2024", "2024-06-09", "county council elections of 9 June 2024", null, AepMayorPartyBuilder.Local2024Base + "pv_final_cnty_cj_", None),
                AepCouncilLayout.CountyFiles, ["psd", "pnl", "aur", "dreapta_unita", "udmr", "psd_pnl", "sos", "pusl", "per", "prm", "pro_romania", "usr", "pmp"]) { SeatsFile = AepMayorPartyBuilder.Local2024Base + "pv_final_cntry_cj.csv" },
        ],
    };
}
