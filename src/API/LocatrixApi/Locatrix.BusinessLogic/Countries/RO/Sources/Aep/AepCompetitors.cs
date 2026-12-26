using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>One competitor of the ballots read for the votes datasets.</summary>
/// <param name="Slug">Its indicators' id part ("simion", "psd"); <see cref="AepCompetitors.Other"/> when it is added up with the others.</param>
/// <param name="Shown">What visitors read: a presidential candidate's name, a party's abbreviation, or the party's name.</param>
/// <param name="Full">The party's or alliance's name in full for the description; null when <paramref name="Shown"/> says it all.</param>
/// <param name="Names">Its spellings in AEP's files, compared by <see cref="NameNormalizer.Key"/>.</param>
public sealed record AepCompetitor(string Slug, string Shown, string? Full, params string[] Names);

/// <summary>
/// The competitors of AEP's ballots by the names AEP's files give them. Presidential candidates are named (owner,
/// 2026-12-21, ADR-0048 amended). In parliamentary and European ballots nobody is: every party, alliance and minority
/// organisation is listed here, and a column that is on no list is an independent candidate's, counted but never named
/// (<see cref="AepVoteReader"/>). A party name containing a person's name is shown by its abbreviation. One slug per
/// competitor: an alliance is its own, never merged with or split between its members. A competitor has its own slug when
/// it had at least 1 % of the valid votes in AEP's file of at least one election of its dataset
/// (<see cref="AepVoteChoiceBuilder"/> checks it on every build); the rest are "other".
/// </summary>
public static class AepCompetitors
{
    /// <summary>The slug of the competitors added up in one line, under 1 % in every election.</summary>
    public const string Other = "other";

    /// <summary>The slug of the independent candidates of parliamentary and European ballots, added up and never named.</summary>
    public const string Independents = "independents";

    /// <summary>The share of a file's valid votes from which a competitor has its own indicators.</summary>
    public const double OwnFromPercent = 1;

    /// <summary>
    /// Presidential candidates, 2009–2025. The slug is the surname; two candidates named Diaconescu stood (2014 and 2024),
    /// so the earlier one's has his first name too.
    /// </summary>
    public static readonly IReadOnlyList<AepCompetitor> Presidential =
    [
        new("simion", "George Simion", null, "GEORGE-NICOLAE SIMION"),
        new("dan", "Nicușor Dan", null, "NICUȘOR-DANIEL DAN"),
        new("antonescu", "Crin Antonescu", null, "GEORGE-CRIN-LAURENȚIU ANTONESCU"),
        new("ponta", "Victor Ponta", null, "VICTOR-VIOREL PONTA"),
        new("lasconi", "Elena Lasconi", null, "ELENA-VALERICA LASCONI"),
        new("georgescu", "Călin Georgescu", null, "CĂLIN GEORGESCU"),
        new("ciolacu", "Marcel Ciolacu", null, "ION-MARCEL CIOLACU"),
        new("ciuca", "Nicolae Ciucă", null, "NICOLAE-IONEL CIUCĂ"),
        new("geoana", "Mircea Geoană", null, "MIRCEA-DAN GEOANĂ"),
        new("kelemen", "Hunor Kelemen", null, "HUNOR KELEMEN"),
        new("diaconescu", "Cristian Diaconescu", null, "CRISTIAN DIACONESCU"),
        new("terhes", "Cristian Terheș", null, "CRISTIAN-VASILE TERHEȘ"),
        new("iohannis", "Klaus Iohannis", null, "KLAUS-WERNER IOHANNIS"),
        new("dancila", "Viorica Dăncilă", null, "VASILICA-VIORICA DĂNCILĂ"),
        new("barna", "Dan Barna", null, "ILIE-DAN BARNA"),
        new("diaconu", "Mircea Diaconu", null, "MIRCEA DIACONU"),
        new("paleologu", "Theodor Paleologu", null, "THEODOR PALEOLOGU"),
        new("bruynseels", "Ramona Bruynseels", null, "RAMONA-IOANA BRUYNSEELS"),
        new("cumpanasu", "Alexandru Cumpănașu", null, "ALEXANDRU CUMPĂNAȘU"),
        new("popescu_tariceanu", "Călin Popescu-Tăriceanu", null, "CĂLIN-CONSTANTIN-ANTON POPESCU-TĂRICEANU"),
        new("udrea", "Elena Udrea", null, "ELENA-GABRIELA UDREA"),
        new("macovei", "Monica Macovei", null, "MONICA-LUISA MACOVEI"),
        new("diaconescu_dan", "Dan Diaconescu", null, "CRISTIAN-DAN DIACONESCU"),
        new("vadim_tudor", "Corneliu Vadim Tudor", null, "CORNELIU VADIM-TUDOR"),
        new("melescanu", "Teodor Meleșcanu", null, "TEODOR-VIOREL MELEȘCANU"),
        new("basescu", "Traian Băsescu", null, "TRAIAN BĂSESCU"),
        new("oprescu", "Sorin Oprescu", null, "SORIN-MIRCEA OPRESCU"),
        new("becali", "George Becali", null, "GEORGE BECALI"),
        new(Other, "Ana Birchall", null, "ANA BIRCHALL"),
        new(Other, "Alexandra-Beatrice Bertalan-Păcuraru", null, "ALEXANDRA-BEATRICE BERTALAN-PĂCURARU"),
        new(Other, "Sebastian-Constantin Popescu", null, "SEBASTIAN-CONSTANTIN POPESCU"),
        new(Other, "Ludovic Orban", null, "LUDOVIC ORBAN"),
        new(Other, "Silviu Predoiu", null, "SILVIU PREDOIU"),
        new(Other, "Marcela-Lavinia Șandru", null, "MARCELA-LAVINIA ȘANDRU"),
        new(Other, "John-Ion Banu-Muscel", null, "JOHN-ION BANU-MUSCEL"),
        new(Other, "Petru-Daniel Funeriu", null, "PETRU-DANIEL FUNERIU"),
        new(Other, "Cătălin-Sorin Ivan", null, "CĂTĂLIN-SORIN IVAN"),
        new(Other, "Ninel Peia", null, "NINEL PEIA"),
        new(Other, "John-Ion Banu", null, "JOHN-ION BANU"),
        new(Other, "Bogdan-Dragoș-Aureliu Marian-Stanoevici", null, "BOGDAN-DRAGOS-AURELIU MARIAN-STANOEVICI"),
        new(Other, "Viorel Cataramă", null, "VIOREL CATARAMĂ"),
        new(Other, "William Gabriel Brînză", null, "WILLIAM GABRIEL BRÎNZĂ"),
        new(Other, "Mirel-Mircea Amariței", null, "MIREL-MIRCEA AMARIȚEI"),
        new(Other, "Gheorghe Funar", null, "GHEORGHE FUNAR"),
        new(Other, "Zsolt Szilágyi", null, "ZSOLT SZILÁGYI"),
        new(Other, "Constantin Rotaru", null, "CONSTANTIN ROTARU"),
        new(Other, "Ovidiu-Cristian Iane", null, "OVIDIU-CRISTIAN IANE"),
        new(Other, "Gheorghe-Eduard Manole", null, "GHEORGHE-EDUARD MANOLE"),
        new(Other, "Remus-Florinel Cernea", null, "REMUS-FLORINEL CERNEA"),
        new(Other, "Constantin-Ninel Potîrcă", null, "CONSTANTIN-NINEL POTIRCA"),
    ];

    private static readonly AepCompetitor Psd = new("psd", "PSD", "Partidul Social Democrat", "PARTIDUL SOCIAL DEMOCRAT");
    private static readonly AepCompetitor Pnl = new("pnl", "PNL", "Partidul Național Liberal", "PARTIDUL NAȚIONAL LIBERAL");
    private static readonly AepCompetitor Udmr = new("udmr", "UDMR", "Uniunea Democrată Maghiară din România", "UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA");
    private static readonly AepCompetitor Sos = new("sos", "S.O.S. România", null, "PARTIDUL S.O.S. ROMÂNIA");
    private static readonly AepCompetitor Pmp = new("pmp", "PMP", "Partidul Mișcarea Populară", "PARTIDUL MIȘCAREA POPULARĂ");
    private static readonly AepCompetitor Alde = new("alde", "ALDE", "Partidul Alianța Liberalilor și Democraților", "PARTIDUL ALIANȚA LIBERALILOR ȘI DEMOCRAȚILOR");
    private static readonly AepCompetitor ProRomania = new("pro_romania", "PRO România", null, "PARTIDUL PRO ROMÂNIA");
    private static readonly AepCompetitor Prm = new("prm", "PRM", "Partidul România Mare", "PARTIDUL ROMÂNIA MARE");
    private static readonly AepCompetitor Per = new("per", "PER", "Partidul Ecologist Român", "PARTIDUL ECOLOGIST ROMÂN");
    private static readonly AepCompetitor Reper = new("reper", "REPER", "Reînnoim Proiectul European al României",
        "REÎNNOIM PROIECTUL EUROPEAN AL ROMÂNIEI", "PARTIDUL REÎNNOIM PROIECTUL EUROPEAN AL ROMÂNIEI");

    /// <summary>The party's registered name contains a person's name, so only its abbreviation is shown (ADR-0048).</summary>
    private static readonly AepCompetitor PpDd = new("ppdd", AepMayorPartyBuilder.ShownParty("PARTIDUL POPORULUI - DAN DIACONESCU"), null, "PARTIDUL POPORULUI - DAN DIACONESCU");

    private static readonly AepCompetitor Aur = new("aur", "AUR", "Alianța pentru Unirea Românilor", "ALIANȚA PENTRU UNIREA ROMÂNILOR");
    private static readonly AepCompetitor Usr = new("usr", "USR", "Uniunea Salvați România", "UNIUNEA SALVAȚI ROMÂNIA");
    private static readonly AepCompetitor UsrPlus = new("usr_plus", "USR PLUS", "Alianța USR PLUS", "ALIANȚA USR PLUS");
    private static readonly AepCompetitor Usl = new("usl", "USL", "Uniunea Social Liberală", "UNIUNEA SOCIAL LIBERALĂ");
    private static readonly AepCompetitor Pdl = new("pdl", "PDL", "Partidul Democrat Liberal", "PARTIDUL DEMOCRAT LIBERAL");
    private static readonly AepCompetitor Pusl = new("pusl", "PUSL", "Partidul Umanist Social Liberal", "PARTIDUL UMANIST SOCIAL LIBERAL");
    private static readonly AepCompetitor PsdPnl = new("psd_pnl", "PSD PNL", "Alianța Electorală PSD PNL", "ALIANȚA ELECTORALĂ PSD PNL");
    private static readonly AepCompetitor DreaptaUnita = new("dreapta_unita", "Alianța Dreapta Unită",
        "Alianța Dreapta Unită USR - PMP - Forța Dreptei", "ALIANȚA DREAPTA UNITĂ USR - PMP - FORȚA DREPTEI");

    private static AepCompetitor Lumped(string shown, params string[] names) => new(Other, shown, null, names.Length > 0 ? names : [shown]);

    /// <summary>
    /// Parties, alliances and minority organisations of the two chambers' ballots, 2012–2024. The Senate has the same own
    /// lines: every competitor from 1 % there has 1 % for the Chamber too.
    /// </summary>
    public static readonly IReadOnlyList<AepCompetitor> Parliamentary =
    [
        Psd,
        Aur,
        Pnl,
        Usr,
        Sos,
        new("pot", "POT", "Partidul Oamenilor Tineri", "PARTIDUL OAMENILOR TINERI"),
        Udmr,
        new("sens", "SENS", "Sănătate Educație Natură Sustenabilitate", "SĂNĂTATE EDUCAȚIE NATURĂ SUSTENABILITATE"),
        new("forta_dreptei", "Forța Dreptei", null, "FORȚA DREPTEI"),
        new("psdu", "PSDU", "Partidul Social Democrat Unit", "PARTIDUL SOCIAL DEMOCRAT UNIT"),
        Reper,
        new("drept", "DREPT", "Dreptate și Respect în Europa pentru Toți", "DREPTATE ȘI RESPECT ÎN EUROPA PENTRU TOȚI"),
        UsrPlus,
        Pmp,
        ProRomania,
        Per,
        new("ppu", "PPU (social-liberal)", "Partidul Puterii Umaniste (social-liberal)", "PARTIDUL PUTERII UMANISTE (SOCIAL-LIBERAL)"),
        Alde,
        new("pru", "PRU", "Partidul România Unită", "PARTIDUL ROMÂNIA UNITĂ"),
        Prm,
        Usl,
        new("ard", "ARD", "Alianța România Dreaptă", "ALIANȚA ROMÂNIA DREAPTĂ"),
        PpDd,
        Lumped("Alianța Național Creștină"),
        Lumped("Alianța Noastră România"),
        Lumped("Alianța Renașterea Națională"),
        Lumped("Alternativa Dreaptă"),
        Lumped("Alternativa pentru Demnitate Națională"),
        Lumped("Asociația Italienilor din România RO.AS.IT."),
        Lumped("Asociația Liga Albanezilor din România"),
        Lumped("Asociația Macedonenilor din România"),
        Lumped("Asociația Partida Romilor Pro-Europa"),
        Lumped("Blocul Unității Naționale", "BLOCUL UNITĂȚII NAȚIONALE", "PARTIDUL BLOCUL UNITĂȚII NAȚIONALE"),
        Lumped("Comunitatea Rușilor Lipoveni din România"),
        Lumped("Erdélyi Magyar Néppárt - Partidul Popular Maghiar din Transilvania"),
        Lumped("Federația Comunităților Evreiești din România"),
        Lumped("Forumul Cehilor din România"),
        Lumped("Forumul Democrat al Germanilor din România"),
        Lumped("Liga Acțiunii Naționale"),
        Lumped("Partidul Alianța Socialistă"),
        Lumped("Partidul Comuniștilor"),
        Lumped("Partidul Dreptății"),
        Lumped("Partidul Forța Națională"),
        Lumped("Partidul Național Conservator Român"),
        Lumped("Partidul Național Democrat Creștin"),
        Lumped("Partidul Național Țărănesc Creștin Democrat"),
        Lumped("PNȚMM", "PARTIDUL NAȚIONAL ȚĂRĂNESC MANIU-MIHALACHE"),
        Lumped("Partidul Națiunea Română"),
        Lumped("Partidul Noua Dreaptă"),
        Lumped("Partidul Noua Românie"),
        Lumped("Partidul Oamenilor Credincioși"),
        Lumped("Partidul Patria"),
        Lumped("Partidul Pensionarilor Uniți"),
        Lumped("Partidul Phralipe al Romilor"),
        Lumped("Partidul Platforma Acțiunea Civică a Tinerilor"),
        Lumped("Partidul Popular"),
        Lumped("Partidul Popular și al Protecției Sociale"),
        Lumped("Partidul RE:START România"),
        Lumped("Partidul Republican din România"),
        Lumped("Partidul România în Acțiune"),
        Lumped("Partidul Romilor Democrați"),
        Lumped("Partidul Social Democrat al Muncitorilor"),
        Lumped("Partidul Social Democrat Independent"),
        Lumped("Partidul Socialist Român"),
        Lumped("Partidul Uniunea Geto-Dacilor"),
        Lumped("Partidul Verde"),
        Lumped("Partidul Vrancea Noastră"),
        Lumped("Patrioții Poporului Român"),
        Lumped("România Socialistă"),
        Lumped("Uniunea Armenilor din România"),
        Lumped("Uniunea Bulgară din Banat-România"),
        Lumped("Uniunea Croaților din România"),
        Lumped("Uniunea Culturală a Rutenilor din România"),
        Lumped("Uniunea Democrată a Tătarilor Turco-Musulmani din România"),
        Lumped("Uniunea Democrată Turcă din România"),
        Lumped("Uniunea Democratică a Slovacilor și Cehilor din România"),
        Lumped("Uniunea Elenă din România"),
        Lumped("Uniunea Polonezilor din România"),
        Lumped("Uniunea Sârbilor din România"),
        Lumped("Uniunea Ucrainenilor din România"),
    ];

    /// <summary>Parties and alliances of the European Parliament ballots, 2009–2024.</summary>
    public static readonly IReadOnlyList<AepCompetitor> European =
    [
        PsdPnl,
        new("alianta_aur", "Alianța AUR", null, "ALIANȚA AUR"),
        DreaptaUnita,
        Udmr,
        Sos,
        Reper,
        new("pdu", "Partidul Diaspora Unită", null, "PARTIDUL DIASPORA UNITĂ"),
        Pusl,
        Pnl,
        Psd,
        new("usr_plus", "Alianța 2020 USR PLUS", null, "ALIANȚA 2020 USR PLUS"),
        ProRomania,
        Pmp,
        Alde,
        new("psd_unpr_pc", "PSD-UNPR-PC", "Alianța Electorală PSD-UNPR-PC", "ALIANȚA ELECTORALĂ PSD-UNPR-PC"),
        Pdl,
        PpDd,
        Prm,
        new("forta_civica", "Forța Civică", null, "FORȚA CIVICĂ"),
        Per,
        new("psd_pc", "PSD+PC", "Alianța Electorală PSD+PC", "ALIANȚA ELECTORALĂ PSD+PC"),
        new("pntcd", "PNȚCD", "Partidul Național Țărănesc Creștin Democrat", "PARTIDUL NAȚIONAL ȚĂRĂNESC CREȘTIN DEMOCRAT"),
        Lumped("Alianța Națională a Agricultorilor"),
        Lumped("Blocul Unității Naționale"),
        Lumped("Partidul Alternativa Dreaptă"),
        Lumped("Partidul Alternativa Socialistă"),
        Lumped("Partidul Dreptății Sociale"),
        Lumped("Partidul Noua Republică"),
        Lumped("Partidul Patrioților"),
        Lumped("Partidul Prodemo"),
        Lumped("Partidul România Unită"),
        Lumped("Partidul Social Democrat Independent"),
        Lumped("Partidul Socialist Român"),
        Lumped("Partidul Verde"),
        Lumped("România Socialistă"),
        Lumped("Uniunea Națională pentru Progresul României"),
    ];

    /// <summary>
    /// The parties and alliances with their own line in the council ballots of 2012–2024, local and county alike: at least
    /// 1 % of all valid votes in one election and on the ballot in two counties or more (<see cref="AepCouncilBuilder"/>
    /// checks it on every build). Some 250 more stood in one town or county only: they are added up as "other", and the
    /// one that came first in a place is named by the place's own indicator.
    /// </summary>
    public static readonly IReadOnlyList<AepCompetitor> Councils =
    [
        Psd,
        Pnl,
        Aur,
        Udmr,
        DreaptaUnita,
        PsdPnl,
        Usr,
        Pusl,
        Sos,
        UsrPlus with { Names = ["ALIANȚA USR PLUS", "ALIANȚA U.S.R. PLUS"] },
        Pmp,
        ProRomania,
        Alde with { Names = ["PARTIDUL ALIANȚA LIBERALILOR ȘI DEMOCRAȚILOR", "PARTIDUL ALIANŢA LIBERALILOR ŞI DEMOCRAŢILOR – ALDE"] },
        Per,
        new("psd_unpr", "PSD + UNPR", "Alianța Electorală PSD + UNPR", "ALIANŢA ELECTORALĂ PSD + UNPR"),
        new("unpr", "UNPR", "Uniunea Națională pentru Progresul României", "UNIUNEA NAȚIONALĂ PENTRU PROGRESUL ROMÂNIEI"),
        new("psro", "PSRO", "Partidul Social Românesc", "PARTIDUL SOCIAL ROMÂNESC"),
        Usl,
        Pdl,
        PpDd,
        Prm,
    ];

    /// <summary>The own lines of the county councils' ballots: USR alone stood in few counties and had 0.2 % there.</summary>
    private static readonly IReadOnlyList<AepCompetitor> CountyCouncils = [.. Councils.Where(c => c.Slug != "usr")];

    /// <summary>The competitors of an election type ("presidential", "parliamentary", "senate", "european", or a council's).</summary>
    public static IReadOnlyList<AepCompetitor> Of(string type) => type switch
    {
        "presidential" => Presidential,
        "parliamentary" or "senate" => Parliamentary,
        "european" => European,
        AepCouncilElections.Local => Councils,
        AepCouncilElections.County => CountyCouncils,
        _ => throw new ArgumentOutOfRangeException(nameof(type), type, "No votes dataset for this election type."),
    };

    /// <summary>
    /// A council party's name as shown: one spelling for a party with its own line, else as AEP writes it, and the
    /// abbreviation of a party whose registered name contains a person's.
    /// </summary>
    public static string CouncilParty(string party)
    {
        ArgumentNullException.ThrowIfNull(party);
        return AepMayorPartyBuilder.ShownParty(CouncilNames.GetValueOrDefault(NameNormalizer.Key(party))?.Names[0] ?? party.Trim());
    }

    private static readonly IReadOnlyDictionary<string, AepCompetitor> CouncilNames = ByName(AepCouncilElections.Local);

    /// <summary>The competitors of an election type by the key of each of their names in AEP's files.</summary>
    public static IReadOnlyDictionary<string, AepCompetitor> ByName(string type) =>
        Of(type).SelectMany(c => c.Names.Select(n => (Key: NameNormalizer.Key(n), Competitor: c)))
            .GroupBy(p => p.Key, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.DistinctBy(p => p.Competitor).Single().Competitor, StringComparer.Ordinal);
}
