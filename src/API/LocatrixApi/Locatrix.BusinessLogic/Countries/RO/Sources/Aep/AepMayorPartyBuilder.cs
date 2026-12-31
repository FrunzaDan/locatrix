using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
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
public sealed partial class AepMayorPartyBuilder : IDatasetBuilder, IRomaniaSpecific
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

    /// <summary>The party of the elected mayor per election year and UAT, as AEP writes it, and where it was read.</summary>
    internal sealed record Mayors(IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> ByYear, IReadOnlyList<string> Urls, DateTimeOffset Retrieved);

    /// <summary>The four elections as read (a party per UAT and year), shared by the three steps of a run that need them.</summary>
    private static readonly RunMemo<Loaded> Memo = new();

    private sealed record Loaded(IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> ByYear, int Rows);

    /// <summary>The four elections' files, each list in the order it is read.</summary>
    private sealed record MayorFiles(
        RawFile Locals2020, IReadOnlyList<(string Name, RawFile File)> Locals2012, RawFile Mandates2016, RawFile FinalMandates2016,
        RawFile National2024, IReadOnlyList<(string Code, RawFile File)> Counties2024, RawFile GeneralMayor2024)
    {
        public IEnumerable<RawFile> All =>
            [Locals2020, .. Locals2012.Select(f => f.File), Mandates2016, FinalMandates2016, National2024, .. Counties2024.Select(f => f.File), GeneralMayor2024];
    }

    /// <summary>How many times the mayors' files were read in this process (not reused).</summary>
    public static int WinnersLoads => Memo.Loads;

    /// <summary>
    /// The four elections' mayors; <see cref="AepMayorMajorityBuilder"/> and <see cref="AepMayorCountyCouncilBuilder"/> read
    /// them this way too. The files are requested on every call, so each step records them (ADR-0038); they are read once
    /// per run (<see cref="RunMemo{T}"/>), the issues and the row count given again to each caller. The result is shared and
    /// must not be changed.
    /// </summary>
    internal static async Task<Mayors> WinnersAsync(BuildContext context, UatLocalities localities, CancellationToken ct)
    {
        var urls = new List<string>();
        var files = await MayorFilesAsync(context, urls, ct);
        var loaded = await Memo.GetAsync(AepCouncils.ReadKey(context.Geography, files.All), context.Issues,
            (log, _) => Task.FromResult(ReadWinners(files, new BuildContext(context.Raw, context.Geography, log), localities)), ct);
        context.RowsRead += loaded.Rows;
        return new Mayors(loaded.ByYear, urls, files.Counties2024.Select(f => f.File.RetrievedAt).Append(files.Locals2020.RetrievedAt).Max());
    }

    /// <summary>Requests the files, their packages' licences checked, and adds their URLs to <paramref name="urls"/>.</summary>
    private static async Task<MayorFiles> MayorFilesAsync(BuildContext context, List<string> urls, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Local2020Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.FirstOrDefault(r => Uri.UnescapeDataString(r.Url).EndsWith("/" + Local2020File, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{Local2020Package} has no resource '{Local2020File}'.");
        var file2020 = await context.Raw.GetAsync(SourceRegistry.AepCcBy.Id, resource.Url, ct);
        urls.Add(resource.Url);

        var package2012 = await ckan.PackageShowAsync(AepElections.Local2012Package, ct);
        CountySeries.RequireLicence(package2012, SourceRegistry.CkanOglRou10);
        var files2012 = new List<(string, RawFile)>();
        foreach (var name in AepElections.Local2012Files)
        {
            var url = package2012.Resources.Select(r => r.Url).FirstOrDefault(u => Uri.UnescapeDataString(u).EndsWith("/" + name, StringComparison.OrdinalIgnoreCase))
                ?? throw new InvalidDataException($"{AepElections.Local2012Package} has no resource '{name}'.");
            url = url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? "https://" + url["http://".Length..] : url;
            files2012.Add((name, await context.Raw.GetAsync(SourceRegistry.AepOgl.Id, url, ct)));
            urls.Add(url);
        }

        // 2016: AEP's list of the competitors who won a mandate on 5 June, and the same list after the rounds of 19 June
        // (read only to name the mayoralties run again, which are not merged).
        var mandates2016 = await MandatesFile2016Async(ckan, AepElections.Local2016Package, Local2016MandatesFile, context, urls, ct);
        var final2016 = await MandatesFile2016Async(ckan, AepElections.Local2016RerunPackage, Local2016FinalMandatesFile, context, urls, ct);

        var national = await context.Raw.GetAsync(SourceRegistry.AepPrezenta.Id, Local2024Base + "pv_final_cntry_p.csv", ct);
        urls.Add(national.Url);
        var counties = new List<(string, RawFile)>();
        foreach (var code in CountyCodes)
        {
            var file = await context.Raw.GetAsync(SourceRegistry.AepPrezenta.Id, $"{Local2024Base}pv_final_cnty_p_{code}.csv", ct);
            counties.Add((code, file));
            urls.Add(file.Url);
        }

        // The general mayor's ballot is in the file of the county councils' presidents, a row per station.
        var general = await context.Raw.GetAsync(SourceRegistry.AepPrezenta.Id, Local2024Base + "pv_final_cnty_pcj_b.csv", ct);
        urls.Add(general.Url);
        return new MayorFiles(file2020, files2012, mandates2016, final2016, national, counties, general);
    }

    private static Loaded ReadWinners(MayorFiles files, BuildContext context, UatLocalities localities)
    {
        static IEnumerable<string[]> Rows(RawFile file) => AepTurnout.Rows(file.OpenRead, xls: false);
        var winners = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal)
        {
            ["2020"] = Winners2020(Rows(files.Locals2020), context, localities),
        };
        var by2012 = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (name, file) in files.Locals2012)
        {
            foreach (var (uat, party) in Winners2012(Rows(file), context, name, localities))
            {
                by2012[uat] = party;
            }
        }

        winners["2012"] = by2012;
        var mayors2016 = Mayors2016(Rows(files.Mandates2016), Local2016MandatesFile);
        var final2016 = Mayors2016(Rows(files.FinalMandates2016), Local2016FinalMandatesFile);
        winners["2016"] = Winners2016(mayors2016, context, localities);
        ReportReruns2016(mayors2016, final2016, context);

        var parties = PartiesOfNationalFile([.. Rows(files.National2024).Take(1)]);
        var by2024 = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (code, file) in files.Counties2024)
        {
            foreach (var (uat, party) in Winners2024([.. Rows(file)], parties, context, code))
            {
                by2024[uat] = party;
            }
        }

        CompareWithMandates([.. Rows(files.National2024)], by2024, context);
        foreach (var (uat, party) in GeneralMayor2024([.. Rows(files.GeneralMayor2024)], parties, context))
        {
            by2024[uat] = party;
        }

        winners["2024"] = by2024;
        return new Loaded(winners, context.RowsRead);
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var (byYear, urls, retrieved) = await WinnersAsync(context, localities, ct);
        var winners = new Dictionary<string, IReadOnlyDictionary<string, string>>(byYear, StringComparer.Ordinal);

        // A registered party name that contains a person's name is shown by the party's own abbreviation (owner,
        // 2026-12-04: no person is named except members of parliament and, since 2026-12-21, presidential candidates; ADR-0048).
        foreach (var year in winners.Keys.ToList())
        {
            if (winners[year].Values.Any(p => PersonNamedParties.ContainsKey(NameNormalizer.Key(p))))
            {
                winners[year] = winners[year].ToDictionary(p => p.Key, p => ShownParty(p.Value), StringComparer.Ordinal);
                context.Issues.Info("source.party_abbreviated",
                    $"{year}: a party whose registered name contains a person's name is shown by its abbreviation ({string.Join(", ", PersonNamedParties.Values)}).", year);
            }
        }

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
                "2012: local elections of 10 June 2012 (data.gov.ro, OGL-ROU-1.0): the candidate AEP's file marks as elected mayor on each constituency's mayor ballot, the constituency matched to its UAT by name; Bucharest's general mayor from the general-mayor ballot. Constituencies whose name matches no UAT are in the update report.",
                "2016: local elections of 5 June 2016 (data.gov.ro, OGL-ROU-1.0): each constituency's mayor is the one on AEP's list of the competitors who won a mandate, placed by the UAT's SIRUTA code; Bucharest's general mayor from the general-mayor ballot. Independents are read from the competitor's type, never from the name.",
                "2020: local elections of 27 September 2020 (data.gov.ro, CC BY 4.0): valid votes per polling station and competitor on the mayor ballot, added up per UAT by SIRUTA code; Bucharest's general mayor from the general-mayor ballot of its six sectors.",
                "2024: local elections of 9 June 2024 (prezenta.roaep.ro, licence not stated): the final count per UAT of each county's mayor file; Bucharest's general mayor from the general-mayor ballot of its polling stations.",
                "The party is the one the winning candidate stood for, as AEP writes it (alliances by their own name); \"independent\" for independent candidates. Mayors who changed party later are not followed. Candidates' names are not shown.",
                "A tie for first place, the rounds run again on later dates (24 June 2012, 19 June 2016, 11 October 2020, 23 June and 7 July 2024) and by-elections are not merged: the UAT has no value for that year and the update report names it.",
                "Bucharest's sector mayors are not UATs and are not shown.",
                "Codes follow the number of mayors per party in 2024, then the alphabet; parties that won no mayoralty in 2024 come after. PSD, PNL, USR, AUR and UDMR are drawn in their own colours (red, blue, cyan, yellow, green); alliances and other parties in neutral colours.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Vote cells holding "NaN" or "Infinity" are left out like blank ones, but said.</summary>
    private static void ReportNonFiniteVotes(int count, string where, string period, BuildContext context)
    {
        if (count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{where}: {count} vote counts are not finite numbers (NaN or infinity); left out.", period);
        }
    }

    /// <summary>
    /// The party of the candidate with the most votes per place; a tie for first place between candidates is reported and
    /// the place left out. Votes are tallied per candidate, never per party: several independents in one UAT are separate
    /// candidates, and adding them up would elect "independent" over a party's single candidate who beat each of them.
    /// </summary>
    private static Dictionary<string, string> PickWinners<TCandidate>(Dictionary<string, Dictionary<TCandidate, double>> tally, Func<TCandidate, string> partyOf, BuildContext context, string period)
        where TCandidate : notnull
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

            winners[place] = partyOf(ranked[0].Key);
        }

        return winners;
    }

    private static IEnumerable<string[]> Enumerate(IEnumerator<string[]> enumerator)
    {
        while (enumerator.MoveNext())
        {
            yield return enumerator.Current;
        }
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
