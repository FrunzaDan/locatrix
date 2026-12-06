using System.Globalization;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>One mayor of AEP's 2016 list of mandates: the ballot ("PRIMARI" or "PRIMAR GENERAL"), where, and the party only.</summary>
public sealed record AepMayor2016(string Ballot, string County, string Siruta, string Circumscription, string Party);

/// <summary>
/// The party of the mayor elected in each UAT (ADR-0048, sensitivity civic, a categorical indicator): the party, alliance
/// or "independent" of the candidate with the most valid votes, as AEP writes it. Locals of 10 June 2012 and 5 June 2016
/// (data.gov.ro, OGL-ROU-1.0: the elected candidate as AEP's files mark it), 27 September 2020 (data.gov.ro,
/// CC BY 4.0, votes per polling station and competitor with <c>uat_siruta</c>) and 9 June 2024 (prezenta.roaep.ro, licence
/// not stated, one file per county with a row per UAT). Candidate names are never kept: in 2020 the competitor of an
/// independent is "CANDIDAT INDEPENDENT-&lt;name&gt;" and is read as "independent"; in 2024 the columns are
/// "&lt;candidate&gt;-&lt;party&gt;-voturi" and only the party (a name from the national file's party columns) is read.
/// Ties, sector mayors of Bucharest, later rounds and by-elections are reported, not merged.
/// </summary>
public sealed class AepMayorPartyBuilder : IDatasetBuilder
{
    public const string Local2020Package = "alegeri-pentru-autoritatile-administratiei-publice-locale-2020";
    public const string Local2020File = "bd_sectii_27.09.202024.01.2021.csv";
    public const string Local2024Base = "https://prezenta.roaep.ro/locale09062024v2/data/csv/sicpv/";
    public const string Local2016MandatesFile = "exportmandate.csv";
    public const string Local2016FinalMandatesFile = "exportmandate-2.csv";
    public const string Independent = "independent";

    /// <summary>The 42 county codes of prezenta.roaep.ro's per-county files (licence plates; "b" for Bucharest).</summary>
    public static readonly IReadOnlyList<string> CountyCodes =
    [
        "ab", "ar", "ag", "bc", "bh", "bn", "bt", "bv", "br", "bz", "cs", "cl", "cj", "ct", "cv", "db", "dj", "gl", "gr", "gj", "hr",
        "hd", "il", "is", "if", "mm", "mh", "ms", "nt", "ot", "ph", "sm", "sj", "sb", "sv", "tr", "tm", "tl", "vs", "vl", "vn", "b",
    ];

    public string DatasetId => "ro-mayor-party";

    public IReadOnlyCollection<string> IndicatorIds => ["mayor_party"];

    /// <summary>Registered party names that contain a person's name, by key, and the party's own abbreviation shown instead.</summary>
    private static readonly Dictionary<string, string> PersonNamedParties = new(StringComparer.Ordinal)
    {
        [NameNormalizer.Key("PARTIDUL POPORULUI - DAN DIACONESCU")] = "PP-DD",
    };

    /// <summary>The party as shown: its abbreviation when its registered name contains a person's name. Public for tests.</summary>
    public static string ShownParty(string party) =>
        PersonNamedParties.TryGetValue(NameNormalizer.Key(party), out var shown) ? shown : party;

    /// <summary>The indicator, with the category list of the build.</summary>
    public static IndicatorDefinition Indicator(IReadOnlyList<ValueCategory> categories) =>
        new IndicatorDefinition("mayor_party", "Party of the elected mayor",
            "The party, alliance or \"independent\" of the mayoral candidate with the most valid votes in the UAT, as AEP writes it (the party at the election, not later changes). Candidates' names are not shown; a party whose registered name contains a person's name is shown by its abbreviation.",
            "party", Aggregation.None, 0, [])
        with
        { Sensitivity = IndicatorSensitivity.Civic, Categories = categories };

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var package = await ckan.PackageShowAsync(Local2020Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.FirstOrDefault(r => Uri.UnescapeDataString(r.Url).EndsWith("/" + Local2020File, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{Local2020Package} has no resource '{Local2020File}'.");
        var file2020 = await context.Raw.GetAsync(SourceRegistry.AepCcBy.Id, resource.Url, ct);
        var winners = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal)
        {
            ["2020"] = Winners2020(AepTurnout.Rows(file2020.OpenRead, xls: false), context, localities),
        };
        var urls = new List<string> { resource.Url };
        var retrieved = file2020.RetrievedAt;

        var package2012 = await ckan.PackageShowAsync(AepElections.Local2012Package, ct);
        CountySeries.RequireLicence(package2012, SourceRegistry.CkanOglRou10);
        var by2012 = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var name in AepElections.Local2012Files)
        {
            var url = package2012.Resources.Select(r => r.Url).FirstOrDefault(u => Uri.UnescapeDataString(u).EndsWith("/" + name, StringComparison.OrdinalIgnoreCase))
                ?? throw new InvalidDataException($"{AepElections.Local2012Package} has no resource '{name}'.");
            url = url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? "https://" + url["http://".Length..] : url;
            var file = await context.Raw.GetAsync(SourceRegistry.AepOgl.Id, url, ct);
            urls.Add(url);
            foreach (var (uat, party) in Winners2012(AepTurnout.Rows(file.OpenRead, xls: false), context, name, localities))
            {
                by2012[uat] = party;
            }
        }

        winners["2012"] = by2012;

        // 2016: AEP's list of the competitors who won a mandate on 5 June, and the same list after the rounds of 19 June
        // (read only to name the mayoralties run again, which are not merged).
        var mayors2016 = await Mayors2016FileAsync(ckan, AepElections.Local2016Package, Local2016MandatesFile, context, urls, ct);
        var final2016 = await Mayors2016FileAsync(ckan, AepElections.Local2016RerunPackage, Local2016FinalMandatesFile, context, urls, ct);
        winners["2016"] = Winners2016(mayors2016, context, localities);
        ReportReruns2016(mayors2016, final2016, context);

        var national = await context.Raw.GetAsync(SourceRegistry.AepPrezenta.Id, Local2024Base + "pv_final_cntry_p.csv", ct);
        var parties = PartiesOfNationalFile([.. AepTurnout.Rows(national.OpenRead, xls: false).Take(1)]);
        urls.Add(national.Url);
        var by2024 = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var code in CountyCodes)
        {
            var file = await context.Raw.GetAsync(SourceRegistry.AepPrezenta.Id, $"{Local2024Base}pv_final_cnty_p_{code}.csv", ct);
            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
            urls.Add(file.Url);
            foreach (var (uat, party) in Winners2024([.. AepTurnout.Rows(file.OpenRead, xls: false)], parties, context, code))
            {
                by2024[uat] = party;
            }
        }

        winners["2024"] = by2024;
        CompareWithMandates([.. AepTurnout.Rows(national.OpenRead, xls: false)], by2024, context);

        // A registered party name that contains a person's name is shown by the party's own abbreviation (owner,
        // 2026-12-04: no person is named except members of parliament; ADR-0048).
        foreach (var year in winners.Keys.ToList())
        {
            if (winners[year].Values.Any(p => PersonNamedParties.ContainsKey(NameNormalizer.Key(p))))
            {
                winners[year] = winners[year].ToDictionary(p => p.Key, p => ShownParty(p.Value), StringComparer.Ordinal);
                context.Issues.Info("source.party_abbreviated",
                    $"{year}: a party whose registered name contains a person's name is shown by its abbreviation ({string.Join(", ", PersonNamedParties.Values)}).", year);
            }
        }
        context.Issues.Info("source.bucharest_mayor_2024",
            "2024: the general mayor of Bucharest is not in prezenta.roaep.ro's per-county mayor files (its own file was not found), so Bucharest has no value for 2024.", "2024");

        var categories = CategoryList(winners);
        var codes = categories.ToDictionary(c => NameNormalizer.Key(c.Label), c => c.Code, StringComparer.Ordinal);
        var observations = new List<Observation>();
        foreach (var (period, byUat) in winners.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            foreach (var (uat, party) in byUat.OrderBy(p => p.Key, StringComparer.Ordinal))
            {
                observations.Add(new Observation("mayor_party", uat, period, codes[NameNormalizer.Key(party)]));
            }

            context.Issues.Info("source.mayors_per_party", string.Create(CultureInfo.InvariantCulture,
                $"{period}: {byUat.Count:N0} UATs with an elected mayor; per party: {string.Join("; ", byUat.Values.GroupBy(NameNormalizer.Key).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Select(g => $"{g.First()} {g.Count()}"))}."), period);
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Party of the elected mayor per municipality (AEP)",
            "The party, alliance or independent status of the mayor elected in each municipality, town and commune at the local elections of 2012, 2016, 2020 and 2024, from AEP's results.",
            Categories.Civic, ["elections", "mayor", "party", "uat"],
            [SourceRegistry.AepOgl.Id, SourceRegistry.AepCcBy.Id, SourceRegistry.AepPrezenta.Id], TemporalResolution.Annual, "After each local election",
            [Indicator(categories)], urls, retrieved, null,
            [
                "2012: local elections of 10 June 2012 (data.gov.ro, OGL-ROU-1.0): the candidate AEP's file marks as elected mayor on each circumscription's mayor ballot, the circumscription matched to its UAT by name; Bucharest's general mayor from the general-mayor ballot. Circumscriptions whose name matches no UAT are in the build report.",
                "2016: local elections of 5 June 2016 (data.gov.ro, OGL-ROU-1.0): the mayor AEP's list of the competitors who won a mandate gives for each circumscription, placed by the UAT's SIRUTA code; Bucharest's general mayor from the general-mayor ballot. Independents are read from the competitor's type, never from the name.",
                "2020: local elections of 27 September 2020 (data.gov.ro, CC BY 4.0): valid votes per polling station and competitor on the mayor ballot, added up per UAT by SIRUTA code; Bucharest's general mayor from the general-mayor ballot of its six sectors.",
                "2024: local elections of 9 June 2024 (prezenta.roaep.ro, licence not stated): the final count per UAT of each county's mayor file. Bucharest's general mayor is not in these files: no value for 2024.",
                "The party is the one the winning candidate stood for, as AEP writes it (alliances by their own name); \"independent\" for independent candidates. Mayors who changed party later are not followed. Candidates' names are not shown.",
                "A tie for first place, the rounds run again on later dates (24 June 2012, 19 June 2016, 11 October 2020, 23 June and 7 July 2024) and by-elections are not merged: the UAT has no value for that year and the build report names it.",
                "Bucharest's sector mayors are not UATs and are not shown.",
                "Codes follow the number of mayors per party in 2024, then the alphabet; parties that won no mayoralty in 2024 come after. PSD, PNL, USR, AUR and UDMR are drawn in their own colours (red, blue, cyan, yellow, green); alliances and other parties in neutral colours (ADR-0048 amendment).",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The party of a 2020 competitor: the competitor as written, or "independent" for "CANDIDAT INDEPENDENT-&lt;name&gt;".</summary>
    public static string Party2020(string competitor)
    {
        ArgumentNullException.ThrowIfNull(competitor);
        return NameNormalizer.Key(competitor).StartsWith("CANDIDAT INDEPENDENT", StringComparison.Ordinal) ? Independent : competitor.Trim();
    }

    /// <summary>
    /// The winning party per UAT in the 2020 polling-station file: valid votes ("VVE") summed per UAT and competitor on the
    /// mayor ballot ("P"); Bucharest's general-mayor ballot ("PG") summed over its sectors. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2020(IEnumerable<string[]> rows, BuildContext context, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException("The 2020 locals file is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Col(string name) => Array.IndexOf(header, name) is var i and >= 0 ? i : throw new InvalidDataException($"The 2020 locals file has no column '{name}'.");
        int tip = Col("TIP"), siruta = Col("UAT SIRUTA"), competitor = Col("COMPETITOR"), votes = Col("VVE");
        int countyName = Col("COUNTY NAME"), uatName = Col("UAT NAME");
        var byName = new Dictionary<string, GeoEntity?>(StringComparer.Ordinal);
        var tally = new Dictionary<string, Dictionary<string, double>>(StringComparer.Ordinal);
        var sectors = new HashSet<string>(StringComparer.Ordinal);
        var unmatched = new HashSet<string>(StringComparer.Ordinal);
        var nonFinite = 0;
        while (enumerator.MoveNext())
        {
            var row = enumerator.Current;
            context.RowsRead++;
            if (row.Length <= votes)
            {
                continue;
            }

            var ballot = row[tip].Trim();
            if (ballot is not ("P" or "PG") || !Numbers.TryParseFinite(row[votes], out var v))
            {
                nonFinite += ballot is "P" or "PG" && Numbers.IsNonFinite(row[votes]) ? 1 : 0;
                continue;
            }

            var code = row[siruta].Trim();
            var own = context.Geography.Matcher.ByLocalCode(code);
            string place;
            if (ballot == "PG")
            {
                if (context.Geography.MunicipalityOf(code) is not { } city)
                {
                    unmatched.Add(code);
                    continue;
                }

                place = city.Id;
            }
            else if (own?.Level == GeoLevels.Lau)
            {
                place = own.Id;
            }
            else if (context.Geography.MunicipalityOf(code) is not null)
            {
                sectors.Add(code);
                continue;
            }
            else if (NamedUat(code, row[countyName], row[uatName]) is { } named)
            {
                place = named.Id;
            }
            else
            {
                unmatched.Add(code);
                continue;
            }

            var party = Party2020(row[competitor]);
            var votesOf = tally.TryGetValue(place, out var existing) ? existing : tally[place] = new Dictionary<string, double>(StringComparer.Ordinal);
            votesOf[party] = votesOf.GetValueOrDefault(party) + v;
        }

        if (sectors.Count > 0)
        {
            context.Issues.Info("source.sector_mayors", $"2020: {sectors.Count} sector mayor ballots (Bucharest's sectors, not UATs) are not shown.", "2020");
        }

        foreach (var code in unmatched.Order(StringComparer.Ordinal))
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"2020: SIRUTA {code} of the mayor ballot matches no UAT; its mayor is not shown.", "2020");
        }

        ReportNonFiniteVotes(nonFinite, "2020", "2020", context);

        return PickWinners(tally, context, "2020");

        // A code SIRUTA 2026 no longer has (Băneasa, Constanța: 63171 in 2020): the UAT by its name, reported once.
        GeoEntity? NamedUat(string code, string county, string uat)
        {
            if (byName.TryGetValue(code, out var known))
            {
                return known;
            }

            var countyEntity = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, county).Entity;
            var named = countyEntity is null || uat.Trim().Length == 0 ? null : AepTurnout.MatchUatName(context, countyEntity, uat.Trim(), localities);
            if (named is not null)
            {
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"2020: SIRUTA {code} of the mayor ballot is not in SIRUTA 2026; '{uat.Trim()}' ({county.Trim()}) matched {named.Id} ({named.Name}) by name.", "2020");
            }

            byName[code] = named;
            return named;
        }
    }

    /// <summary>
    /// The elected mayor's party per UAT in one 2012 regional file: the circumscription rows (polling station 0) of the
    /// mayor ballot (TIPPV 1) of the first round whose competitor AEP marks as elected (MAN_1 = 1); the party is DENP
    /// ("CANDIDAT INDEPENDENT" is "independent"). The circumscription is matched to a UAT of its county by name
    /// (<see cref="UatNameMatcher"/>); Bucharest's general mayor (TIPPV 0 in the county of a single UAT) is Bucharest's.
    /// Candidate names (NUMEC) and sex are never read. Rounds run again (TUR 2) are reported, not merged. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2012(IEnumerable<string[]> rows, BuildContext context, string fileName, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException($"The 2012 locals file {fileName} is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Col(string name) => Array.IndexOf(header, name) is var i and >= 0 ? i : throw new InvalidDataException($"The 2012 locals file {fileName} has no column '{name}'.");
        int tur = Col("TUR"), county = Col("DEN JUD"), circ = Col("DEN CIRC"), sv = Col("SV"), tippv = Col("TIPPV"), elected = Col("MAN 1"), party = Col("DENP");
        var winners = new Dictionary<string, string>(StringComparer.Ordinal);
        var rerun = new List<string>();
        var sectors = 0;
        foreach (var row in Enumerate(enumerator))
        {
            context.RowsRead++;
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            if (Cell(sv) != "0" || Cell(elected) != "1" || Cell(tippv) is not ("1" or "0"))
            {
                continue;
            }

            if (context.Geography.Matcher.MatchName(GeoLevels.Nuts3, Cell(county)).Entity is not { } countyEntity)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"2012 ({fileName}): county '{Cell(county)}' matches none; its elected mayors are not shown.", "2012");
                continue;
            }

            var uats = context.Geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == countyEntity.Id).Take(2).ToList();
            GeoEntity? uat;
            if (Cell(tippv) == "0")
            {
                // The general mayor of a county that is one municipality (Bucharest); elsewhere TIPPV 0 is the county council's president.
                if (uats.Count != 1)
                {
                    continue;
                }

                uat = uats[0];
            }
            else if (NameNormalizer.Key(Cell(circ)).Contains("SECTOR", StringComparison.Ordinal))
            {
                sectors++;
                continue;
            }
            else
            {
                uat = AepTurnout.MatchUatName(context, countyEntity, Cell(circ), localities);
                if (uat is null)
                {
                    context.Issues.Warning(IssueCodes.GeoUnmatched, $"2012: '{Cell(circ)}' ({countyEntity.Name}) matches no UAT; its elected mayor is not shown.", countyEntity.Id);
                }
            }

            if (uat is null)
            {
                continue;
            }

            if (Cell(tur) != "1")
            {
                rerun.Add($"{uat.Id} ({uat.Name})");
                continue;
            }

            var name = NameNormalizer.Key(Cell(party)) == "CANDIDAT INDEPENDENT" ? Independent : Cell(party);
            if (!winners.TryAdd(uat.Id, name))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"2012: two elected mayors for {uat.Id} ({uat.Name}); the first is kept.", uat.Id);
            }
        }

        if (sectors > 0)
        {
            context.Issues.Info("source.sector_mayors", $"2012 ({fileName}): {sectors} sector mayors (Bucharest's sectors, not UATs) are not shown.", "2012");
        }

        if (rerun.Count > 0)
        {
            context.Issues.Info("source.mayor_rerun", $"2012 ({fileName}): the mayor was elected only in the election run again on 24 June 2012, which is not merged, so these UATs have no value for 2012: {string.Join(", ", rerun)}.", "2012");
        }

        return winners;
    }

    /// <summary>Reads one 2016 mandates file of a package (its licence checked) and adds its URL to <paramref name="urls"/>.</summary>
    private static async Task<List<AepMayor2016>> Mayors2016FileAsync(CkanClient ckan, string packageId, string fileName, BuildContext context, List<string> urls, CancellationToken ct)
    {
        var package = await ckan.PackageShowAsync(packageId, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var url = package.Resources.Select(r => r.Url).FirstOrDefault(u => Uri.UnescapeDataString(u).EndsWith("/" + fileName, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{packageId} has no resource '{fileName}'.");
        url = url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? "https://" + url["http://".Length..] : url;
        var file = await context.Raw.GetAsync(SourceRegistry.AepOgl.Id, url, ct);
        urls.Add(url);
        return Mayors2016(AepTurnout.Rows(file.OpenRead, xls: false), fileName);
    }

    /// <summary>
    /// The mayors of a 2016 mandates file ("Lista competitorilor care au obtinut mandate", exportmandate.csv): the rows of
    /// the mayor ("PRIMARI") and general-mayor ("PRIMAR GENERAL") ballots with a mandate. The party is "Competitor", or
    /// "independent" when "TipCompetitor" is "Candidat Independent" (then "Competitor" is the candidate's name and is not
    /// read); "CandidaturaPersoana" (the candidate) is never read. Public for tests.
    /// </summary>
    public static List<AepMayor2016> Mayors2016(IEnumerable<string[]> rows, string fileName)
    {
        ArgumentNullException.ThrowIfNull(rows);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException($"The 2016 mandates file {fileName} is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Col(string name) => Array.IndexOf(header, NameNormalizer.Key(name)) is var i and >= 0 ? i : throw new InvalidDataException($"The 2016 mandates file {fileName} has no column '{name}'.");
        int ballot = Col("Alegeri"), county = Col("NumeJudet"), circ = Col("Localitate"), siruta = Col("Siruta"), type = Col("TipCompetitor"),
            competitor = Col("Competitor"), mandates = Col("NumarMandate");
        var mayors = new List<AepMayor2016>();
        foreach (var row in Enumerate(enumerator))
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            var kind = NameNormalizer.Key(Cell(ballot));
            if (kind is not ("PRIMARI" or "PRIMAR GENERAL") || !Numbers.TryParseFinite(Cell(mandates), out var won) || won < 1)
            {
                continue;
            }

            var party = NameNormalizer.Key(Cell(type)) == "CANDIDAT INDEPENDENT" ? Independent : Cell(competitor);
            mayors.Add(new AepMayor2016(kind, Cell(county), Cell(siruta), Cell(circ), party));
        }

        return mayors;
    }

    /// <summary>
    /// The elected mayor's party per UAT in 2016: a mayor by the UAT's SIRUTA code (a Bucharest sector's mayor is counted and
    /// not shown), else by the circumscription's name within its county (<see cref="AepTurnout.MatchUatName"/>); the general
    /// mayor of a county that is one UAT (Bucharest) is that UAT's. Unmatched mayors are reported. Public for tests.
    /// </summary>
    public static Dictionary<string, string> Winners2016(IReadOnlyList<AepMayor2016> mayors, BuildContext context, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(mayors);
        ArgumentNullException.ThrowIfNull(context);
        var winners = new Dictionary<string, string>(StringComparer.Ordinal);
        var sectors = 0;
        foreach (var mayor in mayors)
        {
            var uat = Uat2016(mayor, context, localities, ref sectors);
            if (uat is null)
            {
                continue;
            }

            if (!winners.TryAdd(uat.Id, mayor.Party))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"2016: two elected mayors for {uat.Id} ({uat.Name}); the first is kept.", uat.Id);
            }
        }

        if (sectors > 0)
        {
            context.Issues.Info("source.sector_mayors", $"2016: {sectors} sector mayors (Bucharest's sectors, not UATs) are not shown.", "2016");
        }

        context.Issues.Info("source.national_total", string.Create(CultureInfo.InvariantCulture,
            $"2016: AEP's list of mandates gives {mayors.Count(m => m.Ballot == "PRIMARI"):N0} mayors and {mayors.Count(m => m.Ballot == "PRIMAR GENERAL")} general mayor; {sectors} are sector mayors; {winners.Count:N0} UATs have an elected mayor here."), "2016");
        return winners;
    }

    /// <summary>The UAT of a 2016 mayor; null for a sector mayor (counted) or a mayor that matches no UAT (reported).</summary>
    private static GeoEntity? Uat2016(AepMayor2016 mayor, BuildContext context, UatLocalities? localities, ref int sectors)
    {
        var countyEntity = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, mayor.County).Entity;
        if (mayor.Ballot == "PRIMAR GENERAL")
        {
            List<GeoEntity> only = countyEntity is null ? [] : [.. context.Geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == countyEntity.Id).Take(2)];
            if (only.Count != 1)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"2016: the general mayor of '{mayor.County}' matches no single UAT; not shown.", "2016");
                return null;
            }

            return only[0];
        }

        if (mayor.Siruta.Length > 0)
        {
            if (context.Geography.Matcher.ByLocalCode(mayor.Siruta) is { Level: GeoLevels.Lau } own)
            {
                return own;
            }

            if (context.Geography.MunicipalityOf(mayor.Siruta) is not null)
            {
                sectors++;
                return null;
            }
        }

        var named = countyEntity is null ? null : AepTurnout.MatchUatName(context, countyEntity, mayor.Circumscription, localities);
        if (named is null)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"2016: SIRUTA {mayor.Siruta} '{mayor.Circumscription}' ({mayor.County}) matches no UAT; its elected mayor is not shown.", "2016");
        }
        else
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"2016: SIRUTA {mayor.Siruta} of the mayor list is not in SIRUTA 2026; '{mayor.Circumscription}' ({mayor.County}) matched {named.Id} ({named.Name}) by name.", "2016");
        }

        return named;
    }

    /// <summary>
    /// Names the mayoralties decided only in the rounds run again on 19 June 2016: mayors of the final list whose
    /// circumscription has none in the 5 June list. They are not merged (as 2012's 24 June). Public for tests.
    /// </summary>
    public static void ReportReruns2016(IReadOnlyList<AepMayor2016> firstRound, IReadOnlyList<AepMayor2016> final, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(firstRound);
        ArgumentNullException.ThrowIfNull(final);
        ArgumentNullException.ThrowIfNull(context);
        var known = firstRound.Select(m => (m.Ballot, NameNormalizer.Key(m.County), m.Siruta, NameNormalizer.Key(m.Circumscription))).ToHashSet();
        var reruns = final.Where(m => !known.Contains((m.Ballot, NameNormalizer.Key(m.County), m.Siruta, NameNormalizer.Key(m.Circumscription))))
            .Select(m => context.Geography.Matcher.ByLocalCode(m.Siruta) is { Level: GeoLevels.Lau } uat ? $"{uat.Id} ({uat.Name})" : $"'{m.Circumscription}' ({m.County})")
            .ToList();
        if (reruns.Count > 0)
        {
            context.Issues.Info("source.mayor_rerun", $"2016: the mayor was elected only in the round run again on 19 June 2016, which is not merged, so these UATs have no value for 2016: {string.Join(", ", reruns)}.", "2016");
        }
    }

    private static IEnumerable<string[]> Enumerate(IEnumerator<string[]> enumerator)
    {
        while (enumerator.MoveNext())
        {
            yield return enumerator.Current;
        }
    }

    /// <summary>
    /// Compares the mayors per party found per UAT with the national file's own count of mayors per party (its "-mandate"
    /// columns, summed over the counties) and reports both. Public for tests.
    /// </summary>
    public static void CompareWithMandates(IReadOnlyList<string[]> national, IReadOnlyDictionary<string, string> winners, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(national);
        ArgumentNullException.ThrowIfNull(winners);
        ArgumentNullException.ThrowIfNull(context);
        var header = national[0];
        var file = new Dictionary<string, double>(StringComparer.Ordinal);
        for (var i = 0; i < header.Length; i++)
        {
            if (!header[i].EndsWith("-mandate", StringComparison.Ordinal))
            {
                continue;
            }

            var key = NameNormalizer.Key(header[i][..^"-mandate".Length]);
            key = key == "CANDIDAT INDEPENDENT" ? NameNormalizer.Key(Independent) : key;
            foreach (var row in national.Skip(1))
            {
                if (i < row.Length && Numbers.TryParseFinite(row[i], out var n))
                {
                    file[key] = file.GetValueOrDefault(key) + n;
                }
            }
        }

        var mine = winners.Values.GroupBy(NameNormalizer.Key).ToDictionary(g => g.Key, g => (double)g.Count(), StringComparer.Ordinal);
        var differences = file.Keys.Union(mine.Keys).Where(k => file.GetValueOrDefault(k) != mine.GetValueOrDefault(k)).Order(StringComparer.Ordinal)
            .Select(k => string.Create(CultureInfo.InvariantCulture, $"{k} {mine.GetValueOrDefault(k):0} here, {file.GetValueOrDefault(k):0} in the file")).ToList();
        var message = string.Create(CultureInfo.InvariantCulture,
            $"2024: {mine.Values.Sum():0} mayors found per UAT; the national file counts {file.Values.Sum():0} mayors (its \"-mandate\" columns)");
        if (differences.Count == 0)
        {
            context.Issues.Info("source.national_total", message + "; every party's count is the same.", "2024");
        }
        else
        {
            context.Issues.Info("source.national_total", message + $"; parties that differ: {string.Join("; ", differences)}.", "2024");
        }
    }

    /// <summary>
    /// The parties of the 2024 national mayor file, from its "&lt;party&gt;-voturi" columns ("Candidat Independent " is
    /// "independent"). Public for tests.
    /// </summary>
    public static List<string> PartiesOfNationalFile(IReadOnlyList<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        return [.. rows[0].Where(h => h.EndsWith("-voturi", StringComparison.Ordinal)).Select(h => h[..^"-voturi".Length].Trim()).Where(p => p.Length > 0).Distinct(StringComparer.Ordinal)];
    }

    /// <summary>
    /// The party of a 2024 column "&lt;candidate&gt;-&lt;party&gt;-voturi": the longest party of <paramref name="parties"/> that ends
    /// the column after a '-'; null when none does. The candidate's part is dropped here and never returned. Public for tests.
    /// </summary>
    public static string? Party2024(string column, IReadOnlyList<string> parties)
    {
        ArgumentNullException.ThrowIfNull(column);
        ArgumentNullException.ThrowIfNull(parties);
        if (!column.EndsWith("-voturi", StringComparison.Ordinal))
        {
            return null;
        }

        var body = NameNormalizer.Key(column[..^"-voturi".Length]);
        string? best = null;
        foreach (var party in parties)
        {
            var key = NameNormalizer.Key(party);
            if (key.Length > 0 && body.Length > key.Length && body.EndsWith(key, StringComparison.Ordinal) && body[^(key.Length + 1)] == ' '
                && (best is null || key.Length > NameNormalizer.Key(best).Length))
            {
                best = party;
            }
        }

        return best is null ? null : NameNormalizer.Key(best) == "CANDIDAT INDEPENDENT" ? Independent : best;
    }

    /// <summary>
    /// The party of a 2024 county-file column: a party of the national file, else "independent": independents' columns are
    /// "&lt;candidate&gt;-voturi", with no party part. Public for tests.
    /// </summary>
    public static string PartyOrIndependent2024(string column, IReadOnlyList<string> parties) =>
        Party2024(column, parties) ?? Independent;

    /// <summary>The winning party per UAT of one 2024 county file (a row per UAT, final count). Public for tests.</summary>
    public static Dictionary<string, string> Winners2024(IReadOnlyList<string[]> rows, IReadOnlyList<string> parties, BuildContext context, string county)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var header = rows[0];
        var siruta = Array.FindIndex(header, h => NameNormalizer.Key(h) == "UAT SIRUTA");
        var stage = Array.FindIndex(header, h => NameNormalizer.Key(h) == "REPORT STAGE CODE");
        if (siruta < 0)
        {
            throw new InvalidDataException($"The 2024 mayor file of '{county}' has no uat_siruta column.");
        }

        var partyOf = new Dictionary<int, string>();
        var unknown = 0;
        for (var i = 0; i < header.Length; i++)
        {
            if (!header[i].EndsWith("-voturi", StringComparison.Ordinal))
            {
                continue;
            }

            if (Party2024(header[i], parties) is null)
            {
                unknown++;
            }

            partyOf[i] = PartyOrIndependent2024(header[i], parties);
        }

        if (unknown > 0)
        {
            // The column holds a candidate's name: report only its count.
            context.Issues.Info("source.independent_columns", $"2024 ({county}): {unknown} candidate columns name no party of the national file: read as independent candidates.", "2024");
        }

        var tally = new Dictionary<string, Dictionary<string, double>>(StringComparer.Ordinal);
        var nonFinite = 0;
        foreach (var row in rows.Skip(1))
        {
            if (row.Length <= siruta || row[siruta].Trim().Length == 0)
            {
                continue;
            }

            if (stage >= 0 && stage < row.Length && row[stage].Trim().Length > 0 && !row[stage].Trim().Equals("FINAL", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var code = row[siruta].Trim();
            if (context.Geography.Matcher.ByLocalCode(code) is not { Level: GeoLevels.Lau } uat)
            {
                var message = context.Geography.MunicipalityOf(code) is null
                    ? $"2024 ({county}): SIRUTA {code} matches no UAT; its mayor is not shown."
                    : $"2024 ({county}): SIRUTA {code} is a sector of Bucharest, not a UAT; its sector mayor is not shown.";
                context.Issues.Info(IssueCodes.GeoUnmatched, message, "2024");
                continue;
            }

            var votesOf = tally.TryGetValue(uat.Id, out var existing) ? existing : tally[uat.Id] = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (var (column, party) in partyOf)
            {
                if (column < row.Length && Numbers.TryParseFinite(row[column], out var v) && v > 0)
                {
                    votesOf[party] = votesOf.GetValueOrDefault(party) + v;
                }
                else if (column < row.Length && Numbers.IsNonFinite(row[column]))
                {
                    nonFinite++;
                }
            }
        }

        ReportNonFiniteVotes(nonFinite, $"2024 ({county})", "2024", context);
        return PickWinners(tally, context, "2024");
    }

    /// <summary>Vote cells holding "NaN" or "Infinity" are left out like blank ones, but said.</summary>
    private static void ReportNonFiniteVotes(int count, string where, string period, BuildContext context)
    {
        if (count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{where}: {count} vote counts are not finite numbers (NaN or infinity); left out.", period);
        }
    }

    /// <summary>The party with the most votes per place; a tie for first place is reported and the place left out.</summary>
    private static Dictionary<string, string> PickWinners(Dictionary<string, Dictionary<string, double>> tally, BuildContext context, string period)
    {
        var winners = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (place, votes) in tally.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            var ranked = votes.Where(p => p.Value > 0).OrderByDescending(p => p.Value).ToList();
            if (ranked.Count == 0)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"{period}: {place} has no valid votes for mayor in the file; no value.", place);
                continue;
            }

            if (ranked.Count > 1 && ranked[0].Value == ranked[1].Value)
            {
                context.Issues.Warning("source.mayor_tie", string.Create(CultureInfo.InvariantCulture,
                    $"{period}: {place} ({context.Geography.Matcher.ById(place)?.Name}): a tie for first place ({ranked[0].Value:N0} votes each); the round run again later is not merged, so no value."), place);
                continue;
            }

            winners[place] = ranked[0].Key;
        }

        return winners;
    }

    /// <summary>
    /// One code list for every year: parties by their number of mayors in the latest year (most first), then alphabetical;
    /// a party's spelling is the latest year's (cedilla and comma letters are one party). Public for tests.
    /// </summary>
    public static List<ValueCategory> CategoryList(IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> winners)
    {
        ArgumentNullException.ThrowIfNull(winners);
        var latest = winners.Keys.Max(StringComparer.Ordinal)!;
        var label = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (_, byUat) in winners.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            foreach (var party in byUat.Values)
            {
                label[NameNormalizer.Key(party)] = party;
            }
        }

        var counts = winners[latest].Values.GroupBy(NameNormalizer.Key).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        return [.. label
            .OrderByDescending(p => counts.GetValueOrDefault(p.Key))
            .ThenBy(p => p.Key, StringComparer.Ordinal)
            .Select((p, i) => new ValueCategory(i + 1, p.Value, PartyColors.GetValueOrDefault(p.Key)))];
    }

    /// <summary>
    /// The main parties' own colours (ADR-0048 amendment, the owner's choice), by <see cref="NameNormalizer.Key"/> of the
    /// party as AEP writes it: PSD red, PNL blue, USR cyan, AUR yellow, UDMR green. Alliances and every other party keep
    /// a neutral slot. Light-theme colours; the web app pairs each with its dark-theme colour.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> PartyColors = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        [NameNormalizer.Key("PARTIDUL SOCIAL DEMOCRAT")] = "#d62b2b",
        [NameNormalizer.Key("PARTIDUL NAȚIONAL LIBERAL")] = "#1f5fbf",
        [NameNormalizer.Key("UNIUNEA SALVAȚI ROMÂNIA")] = "#00a6d6",
        [NameNormalizer.Key("ALIANȚA PENTRU UNIREA ROMÂNILOR")] = "#f2c200",
        [NameNormalizer.Key("UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA")] = "#1e9e3e",
    };
}
