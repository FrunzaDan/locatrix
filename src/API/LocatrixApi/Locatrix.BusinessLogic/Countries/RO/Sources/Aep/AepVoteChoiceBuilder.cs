using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Who each UAT voted for in one election type (ADR-0048 as amended 2026-12-21, sensitivity civic, no direction, never
/// ranked): the valid votes, each competitor's votes and their share, from AEP's polling-station files
/// (<see cref="AepVoteElections"/>), placed like the turnout's stations (<see cref="AepTurnout.AddUp"/>). Presidential
/// candidates are named; in parliamentary and European ballots only parties are, independents are one summed line.
/// The councils' ballots are <see cref="AepCouncilBuilder"/>'s.
/// </summary>
public sealed class AepVoteChoiceBuilder(string type) : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    private const string ShareFormula = "Votes ÷ valid votes × 100, from the sums of the place's polling stations (computed by Clar).";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private readonly IReadOnlyList<AepVoteFile> _files = AepVoteElections.Files[type];

    public string DatasetId => $"ro-vote-{type}";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators(type).Select(i => i.Id)];

    /// <summary>A share is a part of the valid votes, so 0–100; counties and the country are the sums of the places below them.</summary>
    public DatasetChecks Checks
    {
        get
        {
            var indicators = Indicators(type);
            List<string> counts = [.. indicators.Where(i => i.Aggregation == Aggregation.Sum).Select(i => i.Id)];
            return new DatasetChecks(DatasetId,
                [new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, counts, null, IssueSeverity.Error), new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, counts, null, IssueSeverity.Error)],
                [new RangeCheck([.. indicators.Where(i => i.Aggregation == Aggregation.None).Select(i => i.Id)], 0, 100, null, IssueSeverity.Error)],
                [], [], indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));
        }
    }

    /// <summary>
    /// The indicators of an election type: per round ("r1_", "r2_"; none without rounds) the valid votes, then each
    /// competitor's votes (parts of the valid votes) and share, "other" and "independents" last.
    /// </summary>
    public static IReadOnlyList<IndicatorDefinition> Indicators(string type)
    {
        var name = AepVoteElections.ElectionName(type);
        var list = new List<IndicatorDefinition>();
        foreach (var round in AepVoteElections.Files[type].GroupBy(f => f.Election.Round, StringComparer.Ordinal))
        {
            var prefix = Prefix(round.Key);
            var what = round.Key switch
            {
                "r1" => $"{name}, first round",
                "r2" => $"{name}, second round",
                _ => name,
            };
            IndicatorDefinition Count(string id, string title, string description, string? partOf) =>
                new IndicatorDefinition(prefix + id, title, description, "votes", Aggregation.Sum, 0, CountyAndCountry) with
                { Sensitivity = IndicatorSensitivity.Civic, PartOf = partOf };
            IndicatorDefinition Share(string id, string title, string description) =>
                new IndicatorDefinition(prefix + id + "_share", title, description, "%", Aggregation.None, 2, [], ShareFormula) with
                { Sensitivity = IndicatorSensitivity.Civic };

            var total = prefix + "valid_votes";
            string Years(Func<AepVoteFile, bool> on) => string.Join(", ", round.Where(on).Select(f => f.Election.Year));
            list.Add(Count("valid_votes", $"Valid votes, {what}",
                $"Valid votes at the polling stations in the place ({what}), as AEP's files record them; county and national values are sums of the UATs.", null));
            foreach (var competitor in AepCompetitors.Of(type).Where(c => round.Any(f => f.OnBallot.Contains(c.Slug, StringComparer.Ordinal))))
            {
                var years = Years(f => f.OnBallot.Contains(competitor.Slug, StringComparer.Ordinal));
                var full = competitor.Full is { } f ? $"{competitor.Shown} ({f})" : competitor.Shown;
                list.Add(Count(competitor.Slug + "_votes", $"Votes for {competitor.Shown}, {what}",
                    $"Valid votes for {full} at the polling stations in the place ({what}; on the ballot in {years}); county and national values are sums of the UATs.", total));
                list.Add(Share(competitor.Slug, $"Share of valid votes for {competitor.Shown}, {what}",
                    $"Votes for {full} as a share of all valid votes at the polling stations in the place ({what}; on the ballot in {years}). The result of a place, not of any person or group in it."));
            }

            var others = type == "presidential" ? "other candidates" : "other parties";
            if (round.Any(f => f.HasOther))
            {
                list.Add(Count(AepCompetitors.Other + "_votes", $"Votes, {others}, {what}",
                    $"Valid votes for the {others} together, those under 1 % in every election shown here ({what}; on the ballot in {Years(f => f.HasOther)}); the notes name them.", total));
                list.Add(Share(AepCompetitors.Other, $"Share of valid votes, {others}, {what}",
                    $"Votes for the {others} together, those under 1 % in every election shown here, as a share of all valid votes in the place ({what}; on the ballot in {Years(f => f.HasOther)}); the notes name them."));
            }

            if (round.Any(f => f.HasIndependents))
            {
                list.Add(Count(AepCompetitors.Independents + "_votes", $"Votes, independent candidates, {what}",
                    $"Valid votes for all independent candidates together ({what}; on the ballot in {Years(f => f.HasIndependents)}); they are not named.", total));
                list.Add(Share(AepCompetitors.Independents, $"Share of valid votes, independent candidates, {what}",
                    $"Votes for all independent candidates together as a share of all valid votes in the place ({what}; on the ballot in {Years(f => f.HasIndependents)}); they are not named."));
            }
        }

        return list;
    }

    private static string Prefix(string round) => round.Length > 0 ? round + "_" : "";

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrieved = DateTimeOffset.MinValue;
        var named = new List<(AepCompetitor Competitor, string Election, double Percent)>();
        var notes = new List<string>
        {
            "These are the results of places, not of persons: they say how all the voters of a place's polling stations voted together, never how a person or a group in it voted. A link between a place's votes and its people's age, schooling or income is a link between places (an ecological comparison).",
            "Each place's values are sums of its polling stations, matched to the UAT by SIRUTA code (a village's code to its UAT; Bucharest's sectors to Bucharest), or by name where a file has no codes; county and national values are sums of the UATs, and every share is computed from those sums (computed by Clar).",
            "Votes at polling stations abroad and by post belong to no place: they are in no value here. The national value is the country's own polling stations added up, so it differs from the official national result, which counts them.",
            type == "presidential"
                ? "A candidate has a line of his or her own with at least 1 % of the valid votes in AEP's file (stations abroad included where the file has them) of at least one round shown here; the others are added up as \"other candidates\"."
                : "A party, alliance or minority organisation has a line of its own with at least 1 % of the valid votes in AEP's file (stations abroad included where the file has them) of at least one election shown here; the rest are added up as \"other parties\". An alliance is a competitor of its own, never merged with or split between its members. Independent candidates are added up in one line and not named; a party whose registered name contains a person's name is shown by its abbreviation.",
            "A competitor that was not on a place's ballot in a year has no value there; 0 means it was on the ballot and got no votes.",
            "Civic data: shown in full, in neutral colours, never ranked or called better or worse.",
        };
        foreach (var file in _files)
        {
            var election = file.Election;
            var label = $"{election.Name} ({election.Year}), votes";
            var url = (await AepTurnoutBuilder.ResolveAsync(ckan, election, ct)).Single();
            var raw = await context.Raw.GetAsync(election.SourceId, url, ct);
            urls.Add(url);
            retrieved = raw.RetrievedAt > retrieved ? raw.RetrievedAt : retrieved;
            var votes = AepVoteReader.Read(AepTurnout.Rows(raw.OpenRead, election.Layout.Xls), type, file, context.Issues, label);
            context.RowsRead += votes.Stations.Count;
            var result = AepTurnout.AddUp(votes.Stations, context, label, localities, votes: true);
            observations.AddRange(Observations(result, votes.Slugs, Prefix(election.Round), election.Year, context));

            var total = votes.Total;
            named.AddRange(votes.Named.Select(n => (n.Competitor, label, n.Votes / total * 100)));
            context.Issues.Info("source.votes_per_competitor", string.Create(CultureInfo.InvariantCulture,
                $"{label}: {total:N0} valid votes in the file, stations abroad included where it has them: {string.Join("; ", votes.Named.Where(n => n.Competitor.Slug != AepCompetitors.Other).Select(n => string.Create(CultureInfo.InvariantCulture, $"{n.Competitor.Shown} {n.Votes:N0} ({n.Votes / total * 100:0.00} %)")))}."), label);

            notes.Add($"{election.Year}: {election.Name}, election day {election.Date}.");
            if (election.Note is not null)
            {
                notes.Add(election.Note);
            }

            if (result.AbroadStations > 0)
            {
                notes.Add(string.Create(CultureInfo.InvariantCulture,
                    $"{election.Year}, not in any value here: {result.Abroad.Voters:N0} valid votes at {result.AbroadStations:N0} polling stations abroad ({election.Name})."));
            }

            if (votes.Named.Where(n => n.Competitor.Slug == AepCompetitors.Other).Select(n => n.Competitor.Shown).ToList() is { Count: > 0 } others)
            {
                notes.Add($"{election.Year}, {(type == "presidential" ? "other candidates" : "other parties")} of the {election.Name}: {string.Join("; ", others)}.");
            }
        }

        CheckOwnLines(named, context.Issues, DatasetId);
        if (_files.Any(f => f.Election.Package is null))
        {
            notes.Add($"{string.Join(", ", _files.Where(f => f.Election.Package is null).Select(f => f.Election.Year).Distinct(StringComparer.Ordinal))}: the files come from AEP's site prezenta.roaep.ro, which states no licence (recorded as \"licence not stated\").");
        }

        var name = AepVoteElections.TypeName(type);
        var draft = new DatasetDraft(
            DatasetId,
            $"How each municipality voted: {name} (AEP)",
            $"Valid votes, and the votes and share of each {(type == "presidential" ? "candidate" : "party")}, per municipality, town and commune for every {AepVoteElections.ElectionName(type)} with a polling-station results file from AEP ({string.Join(", ", _files.Select(f => f.Election.Year).Distinct(StringComparer.Ordinal))}).",
            Categories.Civic, ["elections", "votes", "results", type, "uat"],
            [.. _files.Select(f => f.Election.SourceId).Distinct(StringComparer.Ordinal)], TemporalResolution.Annual, "After each election",
            Indicators(type), urls, retrieved, null, notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Warns when the competitors' own lines and "other" do not follow the 1 % rule the notes state: an own line under 1 %
    /// in every election, or an "other" competitor at 1 % or more in one. Public for tests.
    /// </summary>
    public static void CheckOwnLines(IReadOnlyList<(AepCompetitor Competitor, string Election, double Percent)> shares, IssueLog issues, string datasetId)
    {
        ArgumentNullException.ThrowIfNull(shares);
        ArgumentNullException.ThrowIfNull(issues);
        foreach (var group in shares.GroupBy(s => s.Competitor))
        {
            var top = group.MaxBy(s => s.Percent);
            if (top.Percent >= AepCompetitors.OwnFromPercent == (group.Key.Slug == AepCompetitors.Other))
            {
                issues.Warning("source.votes_own_line", string.Create(CultureInfo.InvariantCulture,
                    $"{group.Key.Shown} is {(group.Key.Slug == AepCompetitors.Other ? "added up with the others" : "a line of its own")} with at most {top.Percent:0.00} % of the valid votes ({top.Election}); the rule is a line of its own from {AepCompetitors.OwnFromPercent:0} %."), datasetId);
            }
        }
    }

    /// <summary>
    /// The valid votes, each competitor's votes and share per UAT, county (sums of its UATs) and country (sum of every
    /// county, only when every county has stations). A competitor on no ballot of a place has no value there. A third part
    /// per competitor, when the stations carry it, is its council seats (<see cref="AepCouncilBuilder"/>). Public for tests.
    /// </summary>
    public static List<Observation> Observations(AepTurnoutResult result, IReadOnlyList<string> slugs, string prefix, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(slugs);
        ArgumentNullException.ThrowIfNull(context);
        var observations = new List<Observation>();
        var noVotes = 0;
        void Add(string geo, double[] parts)
        {
            var total = parts.Take(slugs.Count).Sum();
            observations.Add(new Observation(prefix + "valid_votes", geo, period, total));
            noVotes += total > 0 ? 0 : 1;
            var seats = parts.Length > slugs.Count * 2;
            if (seats)
            {
                observations.Add(new Observation(prefix + AepCouncilBuilder.SeatsId, geo, period, parts.Skip(slugs.Count * 2).Sum()));
            }

            for (var i = 0; i < slugs.Count; i++)
            {
                if (parts[slugs.Count + i] <= 0)
                {
                    continue;
                }

                observations.Add(new Observation($"{prefix}{slugs[i]}_votes", geo, period, parts[i]));
                if (seats)
                {
                    observations.Add(new Observation($"{prefix}{slugs[i]}_{AepCouncilBuilder.SeatsId}", geo, period, parts[(slugs.Count * 2) + i]));
                }

                if (total > 0)
                {
                    observations.Add(new Observation($"{prefix}{slugs[i]}_share", geo, period, Math.Round(parts[i] / total * 100, 2)));
                }
            }
        }

        var length = result.PartsByUat.Values.FirstOrDefault()?.Length ?? slugs.Count * 2;
        double[] Sum(IEnumerable<double[]> all)
        {
            var sums = new double[length];
            foreach (var parts in all)
            {
                for (var i = 0; i < length; i++)
                {
                    sums[i] += parts[i];
                }
            }

            return sums;
        }

        foreach (var (uat, parts) in result.PartsByUat.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(uat, parts);
        }

        var byCounty = result.PartsByUat.GroupBy(p => context.Geography.Matcher.ById(p.Key)!.ParentId!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => Sum(g.Select(p => p.Value)), StringComparer.Ordinal);
        foreach (var (county, parts) in byCounty.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(county, parts);
        }

        var uats = context.Geography.AtLevel(GeoLevels.Lau);
        if (uats.Where(u => !result.PartsByUat.ContainsKey(u.Id)).OrderBy(u => u.Id, StringComparer.Ordinal).ToList() is { Count: > 0 } without)
        {
            context.Issues.Info("source.uats_without_stations",
                $"{prefix}{period}: {without.Count} UATs have no polling station in the file and no value: {string.Join(", ", without.Take(20).Select(u => $"{u.Id} ({u.Name})"))}{(without.Count > 20 ? ", …" : "")}.", period);
        }

        var withUats = uats.Select(u => u.ParentId).ToHashSet(StringComparer.Ordinal);
        var missing = context.Geography.AtLevel(GeoLevels.Nuts3).Where(c => withUats.Contains(c.Id) && !byCounty.ContainsKey(c.Id))
            .Select(c => c.Name).Order(StringComparer.Ordinal).ToList();
        if (missing.Count == 0)
        {
            Add(context.Geography.CountryCode, Sum(byCounty.Values));
        }
        else
        {
            context.Issues.Warning(IssueCodes.ValueInvalid,
                $"{prefix}{period}: the file has no polling station in {missing.Count} counties ({string.Join(", ", missing)}); they have no value and the national value is not given.", period);
        }

        if (noVotes > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{prefix}{period}: {noVotes} places have no valid votes in the file; no shares.", period);
        }

        return observations;
    }
}
