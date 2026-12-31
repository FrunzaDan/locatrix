using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Whether the party the mayor stood for also won the local council (ADR-0131, sensitivity civic): AEP's mayors
/// (<see cref="AepMayorPartyBuilder.WinnersAsync"/>) against the council's seats (<see cref="AepCouncils"/>), both as elected on
/// the same day. It uses the files' reading (shared in a run) instead of the two published datasets, because those add the small parties up:
/// here a mayor of any local alliance is compared with that alliance's own seats. Parties are compared, never persons.
/// </summary>
public sealed class AepMayorMajorityBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string ShareId = "mayor_party_seats_percent";

    public const int Majority = 1;
    public const int LargestOnly = 2;
    public const int NobodysMajority = 3;
    public const int OthersMajority = 4;
    public const int IndependentMayor = 5;
    public const int NoList = 6;

    public string DatasetId => "ro-mayor-council-majority";

    public IReadOnlyCollection<string> IndicatorIds => ["mayor_council_majority", ShareId];

    public DatasetChecks Checks => new(DatasetId, [], [new RangeCheck([ShareId], 0, 100, null, IssueSeverity.Error)], [], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    /// <summary>The categories, in neutral colours like the mayor's continuity.</summary>
    public static IReadOnlyList<ValueCategory> Categories { get; } =
    [
        new(Majority, "the mayor's party has the majority of the seats"),
        new(LargestOnly, "the mayor's party has the most seats, not the majority"),
        new(NobodysMajority, "no party has the majority, another has as many seats or more"),
        new(OthersMajority, "another party has the majority of the seats"),
        new(IndependentMayor, "the mayor stood as an independent"),
        new(NoList, "the mayor's party had no list for the council under that name"),
    ];

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        new IndicatorDefinition("mayor_council_majority", "Mayor's party in the local council",
            "Whether the party or alliance the elected mayor stood for also won the majority of the seats in the local council, on the same election day. It compares parties, not persons, and says nothing of agreements made between parties after the election.",
            "category", Aggregation.None, 0, []) with
        { Sensitivity = IndicatorSensitivity.Civic, Categories = Categories },
        new IndicatorDefinition(ShareId, "Council seats held by the mayor's party",
            "Seats won in the local council by the party or alliance the elected mayor stood for, as a share of all its seats, as elected. No value where the mayor stood as an independent or the mayor's party had no list for the council under that name.",
            "%", Aggregation.None, 1, [], "Seats of the mayor's party ÷ all council seats × 100 (computed by Clar).") with
        { Sensitivity = IndicatorSensitivity.Civic },
    ];

    /// <summary>The category and the share of seats of one place; the share is null where there is none to give. Public for tests.</summary>
    public static (int Category, double? Percent) Classify(string mayor, AepCouncilPlace council)
    {
        ArgumentNullException.ThrowIfNull(mayor);
        ArgumentNullException.ThrowIfNull(council);
        if (NameNormalizer.Key(mayor) == NameNormalizer.Key(AepMayorPartyBuilder.Independent))
        {
            return (IndependentMayor, null);
        }

        if (council.SeatsOf(mayor) is not { } seats)
        {
            return (NoList, null);
        }

        var first = council.First(bySeats: true)!.Value;
        var category = seats * 2 > council.Seats ? Majority
            : first.Count * 2 > council.Seats ? OthersMajority
            : first.Party is not null && first.Count == seats ? LargestOnly
            : NobodysMajority;
        return (category, Math.Round(seats / council.Seats * 100, 1));
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);

        // What is wrong with the files is in the reports of the two datasets that publish them; here only what is compared.
        var quiet = new BuildContext(context.Raw, context.Geography, new IssueLog());
        var mayors = await AepMayorPartyBuilder.WinnersAsync(quiet, localities, ct);
        var observations = new List<Observation>();
        var urls = new List<string>(mayors.Urls);
        var retrieved = mayors.Retrieved;
        foreach (var file in AepCouncilElections.Files[AepCouncilElections.Local])
        {
            var councils = await AepCouncils.ReadAsync(AepCouncilElections.Local, file, quiet, localities, ct);
            urls.AddRange(councils.Urls);
            retrieved = councils.Retrieved > retrieved ? councils.Retrieved : retrieved;
            observations.AddRange(Compute(file.Election.Year, mayors.ByYear[file.Election.Year], councils.Places, context.Issues));
        }

        context.RowsRead = quiet.RowsRead;
        var draft = new DatasetDraft(
            DatasetId,
            "Does the mayor's party have the majority in the local council? (AEP)",
            "For each municipality, town and commune, whether the party of the mayor elected in 2012, 2016, 2020 and 2024 also won the local council, and its share of the council's seats, computed from AEP's results.",
            Domain.Catalog.Categories.Civic, ["elections", "mayor", "council", "majority", "uat"],
            [SourceRegistry.AepOgl.Id, SourceRegistry.AepCcBy.Id, SourceRegistry.AepPrezenta.Id], TemporalResolution.Annual, "After each local election",
            Indicators, [.. urls.Distinct(StringComparer.Ordinal)], retrieved, null,
            [
                "Both sides are as elected on the same day, before any change: parties a mayor or councillors moved to later, councillors replaced and by-elections are not followed.",
                "A majority is more than half of the seats. Parties often govern together: a mayor whose party has no majority may still have one with partners, which AEP's files do not say.",
                "The mayor's party is compared with the list of the same name. Where parties backed one mayor as an alliance and stood apart for the council, the alliance has no list there and the place is in the last category.",
                "A place with no mayor's party in “Party of the elected mayor per municipality (AEP)” (a tie, a round run again) has no value. Bucharest has none either: its mayor works with the General Council, and its six sectors have councils of their own.",
                "Civic data: shown in full, in neutral colours, never ranked or called better or worse.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>One election's values, for the places with an elected mayor's party and one local council. Public for tests.</summary>
    public static List<Observation> Compute(string period, IReadOnlyDictionary<string, string> mayors, IReadOnlyDictionary<string, AepCouncilPlace> councils, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(mayors);
        ArgumentNullException.ThrowIfNull(councils);
        ArgumentNullException.ThrowIfNull(issues);
        var observations = new List<Observation>();
        var counts = new int[Categories.Count + 1];
        var without = 0;
        foreach (var (uat, council) in councils.OrderBy(c => c.Key, StringComparer.Ordinal))
        {
            if (council.Ballots != 1 || council.Seats <= 0 || !mayors.TryGetValue(uat, out var mayor))
            {
                without++;
                continue;
            }

            var (category, percent) = Classify(mayor, council);
            counts[category]++;
            observations.Add(new Observation("mayor_council_majority", uat, period, category));
            if (percent is { } p)
            {
                observations.Add(new Observation(ShareId, uat, period, p));
            }
        }

        issues.Info("derived.mayor-majority-summary", string.Create(CultureInfo.InvariantCulture,
            $"{period}: {string.Join("; ", Categories.Select(c => $"{c.Label} {counts[c.Code]:N0}"))}; {without:N0} places with a council have no mayor's party to compare (a tie, a round run again, Bucharest)."), period);
        return observations;
    }
}
