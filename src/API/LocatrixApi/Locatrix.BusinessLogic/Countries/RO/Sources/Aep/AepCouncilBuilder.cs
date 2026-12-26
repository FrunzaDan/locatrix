using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Who each place voted for on the ballot for the local council or for the county council, and the seats each party won
/// (ADR-0131; sensitivity civic: no direction, never ranked). Votes per UAT, summed to counties and the country; a local
/// council's seats per UAT, a county council's per county. Parties with a line of their own are
/// <see cref="AepCompetitors.Of"/>'s; the other parties are one sum, independents another, and the party that came
/// first in a place is named whatever its size. No candidate is ever named.
/// </summary>
/// <param name="type"><see cref="AepCouncilElections.Local"/> or <see cref="AepCouncilElections.County"/>.</param>
public sealed class AepCouncilBuilder(string type) : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    /// <summary>The indicator of all seats, and the end of each party's.</summary>
    public const string SeatsId = "seats";

    /// <summary>The category of a place where two or more parties share the first place.</summary>
    public const string Tie = "no single party (a tie for first place)";

    private const string ShareFormula = "Votes ÷ valid votes × 100, from the sums of the place's polling stations (computed by Clar).";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private bool IsLocal => type == AepCouncilElections.Local;

    public string DatasetId => $"ro-vote-{type}";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators(type, []).Select(i => i.Id)];

    /// <summary>The indicator that names the first party: by seats in a local council, by votes for a county council.</summary>
    public static string FirstId(string type) => type == AepCouncilElections.Local ? "largest_party" : "first_party";

    public DatasetChecks Checks
    {
        get
        {
            var indicators = Indicators(type, []);
            List<string> seats = [.. indicators.Where(i => i.Aggregation == Aggregation.Sum && i.Id.EndsWith(SeatsId, StringComparison.Ordinal)).Select(i => i.Id)];
            List<string> votes = [.. indicators.Where(i => i.Aggregation == Aggregation.Sum).Select(i => i.Id).Except(seats)];
            return new DatasetChecks(DatasetId,
                [
                    new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, IsLocal ? [.. votes, .. seats] : votes, null, IssueSeverity.Error),
                    new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. votes, .. seats], null, IssueSeverity.Error),
                ],
                [new RangeCheck([.. indicators.Where(i => i.Unit == "%").Select(i => i.Id)], 0, 100, null, IssueSeverity.Error)],
                [], [], indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));
        }
    }

    /// <summary>The words of a council ballot in indicators' names.</summary>
    public static string ElectionName(string type) => type == AepCouncilElections.Local ? "local council election" : "county council election";

    /// <summary>
    /// The first party, the valid votes, all seats, then each own line's votes, share and seats, "other" and
    /// "independents" last.
    /// </summary>
    public static IReadOnlyList<IndicatorDefinition> Indicators(string type, IReadOnlyList<ValueCategory> categories)
    {
        var files = AepCouncilElections.Files[type];
        var local = type == AepCouncilElections.Local;
        var what = ElectionName(type);
        var seatsLevels = local ? CountyAndCountry : [GeoLevels.Country];
        var council = local ? "local councils" : "county councils";
        IndicatorDefinition Civic(string id, string name, string description, string unit, string aggregation, int decimals, IReadOnlyList<string> levels, string? formula = null) =>
            new IndicatorDefinition(id, name, description, unit, aggregation, decimals, levels, formula) with { Sensitivity = IndicatorSensitivity.Civic };
        var list = new List<IndicatorDefinition>
        {
            local
                ? Civic(FirstId(type), "Largest party in the local council",
                    "The party or alliance that won the most seats in the local council, by its name as AEP writes it, whatever its size in the country. It is the council as elected, not later changes. Bucharest has six sector councils, so it has no value.",
                    "party", Aggregation.None, 0, []) with
                { Categories = categories }
                : Civic(FirstId(type), "Party with the most votes for the county council",
                    "The party or alliance with the most valid votes for the county council (in Bucharest, for the General Council), by its name as AEP writes it, whatever its size in the country.",
                    "party", Aggregation.None, 0, []) with
                { Categories = categories },
            Civic("valid_votes", $"Valid votes, {what}",
                $"Valid votes at the polling stations in the place ({what}), as AEP's files record them; county and national values are sums of the UATs.",
                "votes", Aggregation.Sum, 0, CountyAndCountry),
            Civic(SeatsId, $"Seats won, {what}",
                local
                    ? "Seats in the local council, as elected. In Bucharest, the seats of the six sector councils together. County and national values are sums of the UATs."
                    : "Seats in the county council, as elected (in Bucharest, the General Council). The seat of the council's president is not counted.",
                "seats", Aggregation.Sum, 0, seatsLevels),
        };
        string Years(Func<AepCouncilFile, bool> on) => string.Join(", ", files.Where(on).Select(f => f.Election.Year));
        void Line(string slug, string votes, string votesText, string share, string shareText, string seats, string seatsText)
        {
            list.Add(Civic(slug + "_votes", votes, votesText, "votes", Aggregation.Sum, 0, CountyAndCountry) with { PartOf = "valid_votes" });
            list.Add(Civic(slug + "_share", share, shareText, "%", Aggregation.None, 2, [], ShareFormula));
            list.Add(Civic($"{slug}_{SeatsId}", seats, seatsText, "seats", Aggregation.Sum, 0, seatsLevels) with { PartOf = SeatsId });
        }

        foreach (var party in AepCompetitors.Of(type))
        {
            var years = Years(f => f.OnBallot.Contains(party.Slug, StringComparer.Ordinal));
            var full = party.Full is { } f ? $"{party.Shown} ({f})" : party.Shown;
            Line(party.Slug,
                $"Votes for {party.Shown}, {what}",
                $"Valid votes for {full} at the polling stations in the place ({what}; on the ballot in {years}); county and national values are sums of the UATs.",
                $"Share of valid votes for {party.Shown}, {what}",
                $"Votes for {full} as a share of all valid votes at the polling stations in the place ({what}; on the ballot in {years}). The result of a place, not of any person or group in it.",
                $"Seats won by {party.Shown}, {what}",
                $"Seats won by {full} in the {council}, as elected (on the ballot in {years}). 0 means it stood and won none.");
        }

        Line(AepCompetitors.Other,
            $"Votes, other parties and local alliances, {what}",
            $"Valid votes for the parties and alliances without a line of their own ({what}): those under 1 % of the country's votes in every election shown here, and those on the ballot of one county only, however strong they are there.",
            $"Share of valid votes, other parties and local alliances, {what}",
            $"Votes for the parties and alliances without a line of their own, as a share of all valid votes in the place ({what}): those under 1 % of the country's votes in every election shown here, and those on the ballot of one county only, however strong they are there.",
            $"Seats won by other parties and local alliances, {what}",
            $"Seats won in the {council} by the parties and alliances without a line of their own, as elected.");
        Line(AepCompetitors.Independents,
            $"Votes, independent candidates, {what}",
            $"Valid votes for all independent candidates together ({what}; on the ballot in {Years(_ => true)}); they are not named.",
            $"Share of valid votes, independent candidates, {what}",
            $"Votes for all independent candidates together as a share of all valid votes in the place ({what}; on the ballot in {Years(_ => true)}); they are not named.",
            $"Seats won by independent candidates, {what}",
            $"Seats won in the {council} by independent candidates, as elected; they are not named.");
        return list;
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var files = AepCouncilElections.Files[type];
        var elections = new List<AepCouncilYear>();
        foreach (var file in files)
        {
            elections.Add(await AepCouncils.ReadAsync(type, file, context, localities, ct));
        }

        AepCouncils.CheckOwnLines(elections.SelectMany(y => y.Shares), context.Issues, DatasetId);
        var (observations, categories) = Observations(type, elections, context);
        var notes = new List<string>
        {
            "These are the results of places, not of persons: they say how all the voters of a place's polling stations voted together, never how a person or a group in it voted. A link between a place's votes and its people's age, schooling or income is a link between places (an ecological comparison).",
            "A party or alliance has a line of its own with at least 1 % of the country's valid votes in one of these elections, on the ballot in at least two counties. An alliance is a competitor of its own, never merged with or split between its members. Independent candidates are added up in one line and not named; a party whose registered name contains a person's name is shown by its abbreviation.",
            "In 2012 and 2020 many places had alliances of their own, whose names exist in one county or one town only: they are in “other parties and local alliances”, so a party's own line can be low where it stood inside such an alliance.",
            "A competitor that was not on a place's ballot in a year has no value there; 0 means it was on the ballot and got no votes.",
            IsLocal
                ? "The seats are those AEP recorded after the count, with the further seat a national minority's organisation may get. Changes after the election (resignations, replacements, by-elections, councils dissolved) are not followed."
                : "The seats are those AEP recorded after the count, given per county because the council is one for the whole county. Changes after the election are not followed.",
            IsLocal
                ? "Bucharest: its six sectors elect a council each; their votes and seats are added up."
                : "Bucharest: the votes are for the General Council, on the same day and with the same kind of ballot. AEP's files of 2024 do not give its seats, so Bucharest and the country have no seats for 2024.",
        };
        notes.AddRange(files.Select(f => $"{f.Election.Year}: {f.Election.Name}."));
        notes.Add($"{string.Join(", ", files.Where(f => f.Election.Package is null).Select(f => f.Election.Year))}: the files come from AEP's site prezenta.roaep.ro, which states no licence (recorded as \"licence not stated\").");
        notes.Add("Civic data: shown in full, in neutral colours, never ranked or called better or worse.");
        var draft = new DatasetDraft(
            DatasetId,
            IsLocal ? "How each municipality voted for its local council, and the seats won (AEP)" : "How each municipality voted for the county council, and the seats won (AEP)",
            IsLocal
                ? "Votes, share of the votes and council seats of each party per municipality, town and commune at the local elections of 2012, 2016, 2020 and 2024, and the largest party in each council, from AEP's results."
                : "Votes and share of the votes of each party for the county council, per municipality, town and commune, and the council's seats per county, at the local elections of 2012, 2016, 2020 and 2024, from AEP's results.",
            Categories.Civic, ["elections", "votes", "results", "council", type, "uat"],
            [.. files.Select(f => f.Election.SourceId).Distinct(StringComparer.Ordinal)], TemporalResolution.Annual, "After each local election",
            Indicators(type, categories), [.. elections.SelectMany(y => y.Urls).Distinct(StringComparer.Ordinal)], elections.Max(y => y.Retrieved), null, notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The values of every election and the first parties' category list. Public for tests.</summary>
    public static (List<Observation> Observations, List<ValueCategory> Categories) Observations(string type, IReadOnlyList<AepCouncilYear> elections, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(elections);
        ArgumentNullException.ThrowIfNull(context);
        var local = type == AepCouncilElections.Local;
        var observations = new List<Observation>();
        var first = new Dictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
        var ties = new List<(string Geo, string Period)>();
        foreach (var election in elections)
        {
            var period = election.File.Election.Year;
            observations.AddRange(AepVoteChoiceBuilder.Observations(election.Result, AepCouncils.Slugs(election.File), "", period, context));
            if (!local)
            {
                observations.AddRange(CountySeats(election, observations, context));
            }

            var parties = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var (geo, place) in election.Places.OrderBy(p => p.Key, StringComparer.Ordinal))
            {
                if ((local && place.Ballots > 1) || place.First(bySeats: local) is not { } top)
                {
                    continue;
                }

                if (top.Party is { } party)
                {
                    parties[geo] = party;
                }
                else
                {
                    ties.Add((geo, period));
                }
            }

            first[period] = parties;
            context.Issues.Info("source.first_party", string.Create(CultureInfo.InvariantCulture,
                $"{election.File.Election.Name}: first {(local ? "by seats" : "by votes")} in {parties.Count:N0} places, a tie in {ties.Count(t => t.Period == period):N0}: {string.Join("; ", parties.Values.GroupBy(NameNormalizer.Key, StringComparer.Ordinal).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Take(8).Select(g => $"{g.First()} {g.Count()}"))}."), period);
        }

        var categories = AepMayorPartyBuilder.CategoryList(first);
        var codes = categories.ToDictionary(c => NameNormalizer.Key(c.Label), c => c.Code, StringComparer.Ordinal);
        observations.AddRange(first.SelectMany(y => y.Value.Select(p => new Observation(FirstId(type), p.Key, y.Key, codes[NameNormalizer.Key(p.Value)]))));
        if (ties.Count > 0)
        {
            var tie = categories.Count + 1;
            categories.Add(new ValueCategory(tie, Tie));
            observations.AddRange(ties.Select(t => new Observation(FirstId(type), t.Geo, t.Period, tie)));
        }

        return (observations, categories);
    }

    /// <summary>
    /// A county council's seats per own line, "other" and "independents": 0 for a line on the county's ballot without a seat.
    /// The country has a value when every county with votes has seats.
    /// </summary>
    private static List<Observation> CountySeats(AepCouncilYear election, IReadOnlyList<Observation> votes, BuildContext context)
    {
        var period = election.File.Election.Year;
        var byName = AepCompetitors.ByName(AepCouncilElections.County);
        var onBallot = votes.Where(o => o.Period == period && o.IndicatorId.EndsWith("_votes", StringComparison.Ordinal) && o.IndicatorId != "valid_votes"
                && context.Geography.Matcher.ById(o.GeoId)?.Level == GeoLevels.Nuts3)
            .GroupBy(o => o.GeoId, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Select(o => o.IndicatorId[..^"_votes".Length]).ToList(), StringComparer.Ordinal);
        var observations = new List<Observation>();
        foreach (var report in election.CountySeats)
        {
            if (AepCouncils.CountyOf(report, context) is not { } county || !onBallot.TryGetValue(county.Id, out var slugs))
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"{election.File.Election.Name}: the seats of '{report.County}' match no county with votes; not shown.", period);
                continue;
            }

            var seats = slugs.ToDictionary(s => s, _ => 0d, StringComparer.Ordinal);
            foreach (var list in report.Lists.Where(l => l.Seats > 0))
            {
                var slug = list.Party is null ? AepCompetitors.Independents : byName.GetValueOrDefault(NameNormalizer.Key(list.Party))?.Slug ?? AepCompetitors.Other;
                seats[slug] = seats.TryGetValue(slug, out var had)
                    ? had + list.Seats
                    : throw new InvalidDataException($"{election.File.Election.Name}: {county.Name} has seats for '{slug}', which has no votes there.");
            }

            observations.AddRange(seats.Select(s => new Observation($"{s.Key}_{SeatsId}", county.Id, period, s.Value)));
            observations.Add(new Observation(SeatsId, county.Id, period, seats.Values.Sum()));
        }

        var missing = onBallot.Keys.Except(observations.Select(o => o.GeoId), StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        if (missing.Count > 0)
        {
            context.Issues.Warning("source.council_seats_missing",
                $"{election.File.Election.Name}: AEP's file gives no seats for {string.Join(", ", missing.Select(m => context.Geography.Matcher.ById(m)!.Name))}; no value there and none for the country.", period);
            return observations;
        }

        return [.. observations, .. observations.GroupBy(o => o.IndicatorId, StringComparer.Ordinal)
            .Select(g => new Observation(g.Key, context.Geography.CountryCode, period, g.Sum(o => o.Value)))];
    }
}
