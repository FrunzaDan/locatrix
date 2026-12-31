using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// The names of one reading, each worked out once: AEP's files repeat a few hundred party names on every report (157,777
/// lists in the 2024 county councils alone). It lives as long as the reading and is not kept with the result.
/// </summary>
public sealed class AepNames
{
    private readonly Dictionary<string, string> _keys = new(StringComparer.Ordinal);
    private readonly Dictionary<string, (string Party, string Key)> _parties = new(StringComparer.Ordinal);

    /// <summary>The <see cref="NameNormalizer.Key"/> of a name as written.</summary>
    public string Key(string name) =>
        _keys.TryGetValue(name, out var key) ? key : _keys[name] = NameNormalizer.Key(name);

    /// <summary>A council party's name as shown (<see cref="AepCompetitors.CouncilParty"/>) and that name's key.</summary>
    public (string Party, string Key) Party(string name)
    {
        if (!_parties.TryGetValue(name, out var party))
        {
            var shown = AepCompetitors.CouncilParty(name);
            _parties[name] = party = (shown, NameNormalizer.Key(shown));
        }

        return party;
    }
}

/// <summary>What one place voted and which seats came of it: every party by its full name, every independent apart.</summary>
public sealed class AepCouncilPlace
{
    private readonly Dictionary<string, (string Party, double Votes, double Seats)> _parties = new(StringComparer.Ordinal);
    private readonly Dictionary<int, (double Votes, double Seats)> _independents = [];

    /// <summary>The reports added; above 1 for a local council only in Bucharest, whose six sectors have a council each.</summary>
    public int Ballots { get; private set; }

    public double Votes { get; private set; }

    public double Seats { get; private set; }

    /// <param name="names">The names of the reading, when more than one report is added.</param>
    public void Add(AepCouncilBallot ballot, AepNames? names = null)
    {
        ArgumentNullException.ThrowIfNull(ballot);
        names ??= new AepNames();
        Ballots++;
        foreach (var list in ballot.Lists)
        {
            Votes += list.Votes;
            Seats += list.Seats;
            if (list.Party is null)
            {
                var (votes, seats) = _independents.GetValueOrDefault(list.Independent);
                _independents[list.Independent] = (votes + list.Votes, seats + list.Seats);
            }
            else
            {
                var (name, key) = names.Party(list.Party);
                var (party, votes, seats) = _parties.GetValueOrDefault(key, (name, 0, 0));
                _parties[key] = (party, votes + list.Votes, seats + list.Seats);
            }
        }
    }

    /// <summary>The seats of a party by its full name; null when it had no list here.</summary>
    public double? SeatsOf(string party) =>
        _parties.TryGetValue(NameNormalizer.Key(AepCompetitors.CouncilParty(party)), out var found) ? found.Seats : null;

    /// <summary>
    /// Who came first, by seats or by votes, and with how many; the party is null when two or more share the first place.
    /// Independents count one by one, never added up. Null when nobody has any.
    /// </summary>
    public (string? Party, double Count)? First(bool bySeats)
    {
        var all = _parties.Values.Select(p => (p.Party, Count: bySeats ? p.Seats : p.Votes))
            .Concat(_independents.Values.Select(i => (Party: AepMayorPartyBuilder.Independent, Count: bySeats ? i.Seats : i.Votes))).ToList();
        var top = all.Count == 0 ? 0 : all.Max(a => a.Count);
        var first = all.Where(a => a.Count == top).Take(2).ToList();
        return top <= 0 ? null : (first.Count == 1 ? first[0].Party : null, top);
    }
}

/// <summary>One council election read and placed.</summary>
/// <param name="Result">The votes, ballots and (local councils) seats per competitor and UAT, as <see cref="AepCouncils.Slugs"/> orders them.</param>
/// <param name="Places">Per UAT, and for county councils also per county, every party by name.</param>
/// <param name="CountySeats">County councils' seats: a report per county; empty for local councils.</param>
public sealed record AepCouncilYear(
    AepCouncilFile File, AepTurnoutResult Result, IReadOnlyDictionary<string, AepCouncilPlace> Places, IReadOnlyList<AepCouncilBallot> CountySeats,
    IReadOnlyList<string> Urls, DateTimeOffset Retrieved, IReadOnlyList<(AepCompetitor Competitor, string Party, double Percent, int Counties)> Shares);

/// <summary>Reads a council election's files, checks them and places them; shared by the two council datasets and the mayors' majority.</summary>
public static class AepCouncils
{
    /// <summary>The slugs of an election's lines: its ballot's own ones, then "other" and "independents".</summary>
    public static List<string> Slugs(AepCouncilFile file)
    {
        ArgumentNullException.ThrowIfNull(file);
        return [.. file.OnBallot, AepCompetitors.Other, AepCompetitors.Independents];
    }

    /// <summary>
    /// The elections as read and placed, one a council type and year, shared by the steps of a run that need them: the
    /// councils' own dataset and the mayors compared with them. Only sums per place are kept (2026-12: ~70 MB for all eight).
    /// </summary>
    private static readonly Dictionary<(string Type, string Year), RunMemo<Loaded>> Memos = AepCouncilElections.Files
        .SelectMany(t => t.Value.Select(f => (t.Key, f.Election.Year))).ToDictionary(k => k, _ => new RunMemo<Loaded>());

    private sealed record Loaded(AepCouncilYear Year, int Rows);

    /// <summary>How many times an election was read in this process (not reused).</summary>
    public static int Loads(string type, string year) => Memos[(type, year)].Loads;

    /// <summary>
    /// One election. Its files are requested on every call, so each step records them (ADR-0038); they are read once per run
    /// (<see cref="RunMemo{T}"/>), the issues and the row count given again to each caller. The result is shared and must
    /// not be changed.
    /// </summary>
    public static async Task<AepCouncilYear> ReadAsync(string type, AepCouncilFile file, BuildContext context, UatLocalities localities, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(context);
        var election = file.Election;
        List<string> urls = file.Layout == AepCouncilLayout.CountyFiles
            ? [file.SeatsFile!, .. AepMayorPartyBuilder.CountyCodes.Select(code => $"{election.File}{code}.csv")]
            : await AepTurnoutBuilder.ResolveAsync(new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro"),
                file.SeatsFile is { } s ? election with { MoreFiles = [s] } : election, ct);
        var files = new List<RawFile>(urls.Count);
        foreach (var url in urls)
        {
            files.Add(await context.Raw.GetAsync(election.SourceId, url, ct));
        }

        var loaded = await Memos[(type, election.Year)].GetAsync($"{string.Join(',', Slugs(file))}|{ReadKey(context.Geography, files)}", context.Issues,
            (log, _) => Task.FromResult(Read(type, file, files, new BuildContext(context.Raw, context.Geography, log), localities)), ct);
        context.RowsRead += loaded.Rows;
        return loaded.Year with { Urls = urls, Retrieved = files.Max(f => f.RetrievedAt) };
    }

    /// <summary>What a reading of AEP's files depends on: the geography (its register gives the localities too) and the files' contents.</summary>
    internal static string ReadKey(GeographyReference geography, IEnumerable<RawFile> files) =>
        string.Join('|', files.Select(f => $"{f.Url} {f.Sha256}").Prepend(BoundaryInputs.GeographyHash(geography)));

    /// <param name="files">The national file, then a file per county (<see cref="AepCouncilLayout.CountyFiles"/>); else the election's files in their order.</param>
    private static Loaded Read(string type, AepCouncilFile file, List<RawFile> files, BuildContext context, UatLocalities localities)
    {
        var local = type == AepCouncilElections.Local;
        var label = file.Election.Name;
        IEnumerable<string[]> Rows(int i) => AepTurnout.Rows(files[i].OpenRead, xls: false);

        List<AepCouncilBallot> ballots = [];
        List<AepCouncilBallot> countySeats = [];
        switch (file.Layout)
        {
            case AepCouncilLayout.CountyFiles:
                var parties = AepCouncilReader.Parties(Rows(0).First(), file.MoreParties);
                foreach (var (i, code) in AepMayorPartyBuilder.CountyCodes.Index())
                {
                    ballots.AddRange(AepCouncilReader.Wide(Rows(i + 1), parties, $"{label} ({code})"));
                }

                var totals = AepCouncilReader.Wide(Rows(0), parties, $"{label}, AEP's national file");
                CompareWithNational(ballots, totals, seats: local, context.Issues, label);
                countySeats = local ? [] : totals;
                break;
            case AepCouncilLayout.Regional2012:
                for (var i = 0; i < files.Count; i++)
                {
                    var region = AepCouncilReader.Regional2012(Rows(i), local, label);
                    ballots.AddRange(region.Ballots);
                    countySeats.AddRange(region.CountySeats);
                }

                break;
            case AepCouncilLayout.Reports2016:
                ballots = AepCouncilReader.Reports2016(Rows(0), local, AepCouncilReader.Seats2016(Rows(1), local, label), label);
                countySeats = local ? [] : AepCouncilReader.CountySeats2016(Rows(1), label);
                break;
            default:
                ballots = AepCouncilReader.StationRows2020(Rows(0), label);
                countySeats = AepCouncilReader.Wide(Rows(1), AepCouncilReader.Parties(Rows(1).First()), label);
                break;
        }

        AepCouncilReader.CheckValid(ballots, context.Issues, label);
        return new Loaded(Place(type, file, ballots, countySeats, context, localities), ballots.Count);
    }

    /// <summary>Places the reports on their UATs and adds them up. Public for tests.</summary>
    public static AepCouncilYear Place(
        string type, AepCouncilFile file, IReadOnlyList<AepCouncilBallot> ballots, IReadOnlyList<AepCouncilBallot> countySeats, BuildContext context, UatLocalities? localities = null)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(ballots);
        ArgumentNullException.ThrowIfNull(countySeats);
        ArgumentNullException.ThrowIfNull(context);
        var local = type == AepCouncilElections.Local;
        var slugs = Slugs(file);
        var byName = AepCompetitors.ByName(type);
        var names = new AepNames();
        var slots = new Dictionary<string, int>(StringComparer.Ordinal);
        int SlotOf(string? party)
        {
            if (party is null)
            {
                return slugs.Count - 1;
            }

            if (slots.TryGetValue(party, out var known))
            {
                return known;
            }

            var slug = byName.GetValueOrDefault(NameNormalizer.Key(party))?.Slug ?? AepCompetitors.Other;
            return slots[party] = slugs.IndexOf(slug) is var i and >= 0
                ? i : throw new InvalidDataException($"{file.Election.Name}: '{party}' is on the ballot, not in the election's list.");
        }

        var stations = new List<AepStation>(ballots.Count);
        foreach (var ballot in ballots)
        {
            // Votes, then 1 for each competitor on the ballot, then (local councils) seats.
            var parts = new double[slugs.Count * (local ? 3 : 2)];
            foreach (var list in ballot.Lists)
            {
                var slot = SlotOf(list.Party);
                parts[slot] += list.Votes;
                parts[slugs.Count + slot] = 1;
                if (local)
                {
                    parts[(slugs.Count * 2) + slot] += list.Seats;
                }
            }

            stations.Add(new AepStation(ballot.County, ballot.Siruta, ballot.Uat, ballot.Unit, 0, ballot.Lists.Sum(l => l.Votes), parts));
        }

        if (file.OnBallot.Where(slug => !stations.Any(s => s.Parts![slugs.Count + slugs.IndexOf(slug)] > 0)).ToList() is { Count: > 0 } missing)
        {
            throw new InvalidDataException($"{file.Election.Name}: no list of {string.Join(", ", missing)} on any ballot; the file's names changed.");
        }

        var result = AepTurnout.AddUp(stations, context, file.Election.Name, localities, votes: true);
        var places = new Dictionary<string, AepCouncilPlace>(StringComparer.Ordinal);
        var totals = new Dictionary<string, (string Party, double Votes, HashSet<string> Counties)>(StringComparer.Ordinal);
        foreach (var ballot in ballots)
        {
            if (!result.UatOfStation.TryGetValue((ballot.County, ballot.Unit), out var uat))
            {
                continue;
            }

            var county = context.Geography.Matcher.ById(uat)!.ParentId!;
            foreach (var list in ballot.Lists)
            {
                if (list.Party is { } party)
                {
                    var key = names.Party(party).Key;
                    var (name, votes, counties) = totals.GetValueOrDefault(key, (party, 0, []));
                    counties.Add(county);
                    totals[key] = (name, votes + list.Votes, counties);
                }
            }

            string[] ids = local ? [uat] : [uat, county];
            foreach (var id in ids)
            {
                if (!places.TryGetValue(id, out var place))
                {
                    places[id] = place = new AepCouncilPlace();
                }

                place.Add(ballot, names);
            }
        }

        var all = ballots.Sum(b => b.Lists.Sum(l => l.Votes));
        var shares = totals.Select(t => (byName.GetValueOrDefault(NameNormalizer.Key(t.Value.Party)) ?? new AepCompetitor(AepCompetitors.Other, t.Value.Party, null, t.Value.Party),
            t.Value.Party, t.Value.Votes / all * 100, t.Value.Counties.Count)).ToList();
        // The stations' places are not needed once the reports are placed, and the result is kept for the run.
        result = result with { UatOfStation = new Dictionary<(string, string), string>() };
        return new AepCouncilYear(file, result, places, countySeats, [], DateTimeOffset.MinValue, shares);
    }

    /// <summary>
    /// Compares each party's votes (and seats) in the county files with AEP's own national file, for the counties that file
    /// has, and reports both; the independents' columns are compared as one sum. Public for tests.
    /// </summary>
    public static void CompareWithNational(IReadOnlyList<AepCouncilBallot> ballots, IReadOnlyList<AepCouncilBallot> national, bool seats, IssueLog issues, string label)
    {
        ArgumentNullException.ThrowIfNull(ballots);
        ArgumentNullException.ThrowIfNull(national);
        ArgumentNullException.ThrowIfNull(issues);
        var names = new AepNames();
        Dictionary<string, (double Votes, double Seats)> Sums(IEnumerable<AepCouncilBallot> reports) =>
            reports.SelectMany(b => b.Lists).GroupBy(l => names.Key(l.Party ?? AepMayorPartyBuilder.Independent), StringComparer.Ordinal)
                .ToDictionary(g => g.Key, g => (g.Sum(l => l.Votes), g.Sum(l => l.Seats)), StringComparer.Ordinal);
        var counties = national.Select(b => NameNormalizer.Key(b.County)).ToHashSet(StringComparer.Ordinal);
        var left = ballots.Where(b => !counties.Contains(NameNormalizer.Key(b.County))).ToList();
        var mine = Sums(ballots.Except(left));
        var theirs = Sums(national);
        var differ = mine.Keys.Union(theirs.Keys)
            .Where(k => mine.GetValueOrDefault(k) is var m && theirs.GetValueOrDefault(k) is var t && (m.Votes != t.Votes || (seats && m.Seats != t.Seats)))
            .Order(StringComparer.Ordinal).ToList();
        var message = string.Create(CultureInfo.InvariantCulture,
            $"{label}: {mine.Values.Sum(m => m.Votes):N0} votes{(seats ? $" and {mine.Values.Sum(m => m.Seats):N0} seats" : "")} in the county files, {theirs.Values.Sum(t => t.Votes):N0}{(seats ? $" and {theirs.Values.Sum(t => t.Seats):N0}" : "")} in AEP's national file{(left.Count > 0 ? $" ({string.Join(", ", left.Select(b => b.County).Distinct(StringComparer.Ordinal).Take(6))} not in it)" : "")}");
        if (differ.Count == 0)
        {
            issues.Info("source.national_total", message + "; every party's count is the same.", label);
        }
        else
        {
            issues.Warning("source.national_total", message + $"; {differ.Count} parties differ: {string.Join(", ", differ.Take(10))}.", label);
        }
    }

    /// <summary>
    /// Warns when the own lines do not follow the rule the notes state: at least 1 % of the valid votes in one election, on
    /// the ballot in two counties or more in that election. Public for tests.
    /// </summary>
    public static void CheckOwnLines(IEnumerable<(AepCompetitor Competitor, string Party, double Percent, int Counties)> shares, IssueLog issues, string datasetId)
    {
        ArgumentNullException.ThrowIfNull(shares);
        ArgumentNullException.ThrowIfNull(issues);
        foreach (var group in shares.GroupBy(s => s.Competitor.Slug == AepCompetitors.Other ? NameNormalizer.Key(s.Party) : s.Competitor.Slug, StringComparer.Ordinal))
        {
            var passes = group.Any(s => s.Percent >= AepCompetitors.OwnFromPercent && s.Counties > 1);
            var own = group.First().Competitor.Slug != AepCompetitors.Other;
            if (passes != own)
            {
                issues.Warning("source.votes_own_line", string.Create(CultureInfo.InvariantCulture,
                    $"{group.First().Party} is {(own ? "a line of its own" : "added up with the others")} with at most {group.Max(s => s.Percent):0.00} % of the valid votes; the rule is a line of its own from {AepCompetitors.OwnFromPercent:0} % on the ballot of two counties."), datasetId);
            }
        }
    }

    /// <summary>The county a council's seats belong to, by the name AEP's file gives; null when it names none.</summary>
    public static GeoEntity? CountyOf(AepCouncilBallot seats, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(seats);
        ArgumentNullException.ThrowIfNull(context);
        return context.Geography.Matcher.MatchName(GeoLevels.Nuts3, seats.County).Entity;
    }
}
