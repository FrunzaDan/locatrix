using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Whether the party the mayor stood for also came first in the election of the county council (ADR-0145, sensitivity civic):
/// AEP's mayors (<see cref="AepMayorPartyBuilder.WinnersAsync"/>) against the first list of the county's votes
/// (<see cref="AepCouncils"/>), both of the same day. Like <see cref="AepMayorMajorityBuilder"/> it uses the files' reading and
/// compares by <see cref="AepCompetitors.CouncilParty"/>. Parties are compared, never persons, and none is named.
/// </summary>
public sealed class AepMayorCountyCouncilBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string IndicatorId = "mayor_and_county_council";

    public const int SameParty = 1;
    public const int AnotherParty = 2;
    public const int IndependentMayor = 3;

    public string DatasetId => "ro-mayor-county-council";

    public IReadOnlyCollection<string> IndicatorIds => [IndicatorId];

    /// <summary>The categories, in neutral colours like the mayor's continuity.</summary>
    public static IReadOnlyList<ValueCategory> Categories { get; } =
    [
        new(SameParty, "the mayor's party came first in the county council election"),
        new(AnotherParty, "another party or alliance came first in the county council election"),
        new(IndependentMayor, "the mayor stood as an independent"),
    ];

    public static IndicatorDefinition Indicator { get; } =
        new IndicatorDefinition(IndicatorId, "Mayor's party in the county council election",
            "Whether the party or alliance the elected mayor stood for also got the most votes for the county council in the whole county, on the same election day. It compares parties, not persons. First in votes does not always mean leading the council: parties often govern together, which AEP's files do not say.",
            "category", Aggregation.None, 0, [])
        with
        { Sensitivity = IndicatorSensitivity.Civic, Categories = Categories };

    /// <summary>The category of a mayor's party against the county's first list. Public for tests.</summary>
    public static int Classify(string mayor, string first)
    {
        ArgumentNullException.ThrowIfNull(mayor);
        ArgumentNullException.ThrowIfNull(first);
        return Key(mayor) == NameNormalizer.Key(AepMayorPartyBuilder.Independent) ? IndependentMayor
            : Key(mayor) == Key(first) ? SameParty
            : AnotherParty;
    }

    private static string Key(string party) => NameNormalizer.Key(AepCompetitors.CouncilParty(party));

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
        foreach (var file in AepCouncilElections.Files[AepCouncilElections.County])
        {
            var councils = await AepCouncils.ReadAsync(AepCouncilElections.County, file, quiet, localities, ct);
            urls.AddRange(councils.Urls);
            retrieved = councils.Retrieved > retrieved ? councils.Retrieved : retrieved;
            observations.AddRange(Compute(file.Election.Year, mayors.ByYear[file.Election.Year], councils.Places, context.Geography, context.Issues));
        }

        context.RowsRead = quiet.RowsRead;
        var draft = new DatasetDraft(
            DatasetId,
            "Did the mayor's party come first in the county council election? (AEP)",
            "For each municipality, town and commune, whether the party of the mayor elected in 2012, 2016, 2020 and 2024 also got the most votes for the county council of its county, computed from AEP's results.",
            Domain.Catalog.Categories.Civic, ["elections", "mayor", "county council", "party", "uat"],
            [SourceRegistry.AepOgl.Id, SourceRegistry.AepCcBy.Id, SourceRegistry.AepPrezenta.Id], TemporalResolution.Annual, "After each local election",
            [Indicator], [.. urls.Distinct(StringComparer.Ordinal)], retrieved, null,
            [
                "Both sides are of the same election day: the party or alliance the elected mayor stood for, and the party or alliance with the most valid votes for the county council in the whole county. Parties a mayor moved to later, by-elections and agreements between parties after the election are not followed.",
                "The same party means the same competitor by its name as AEP writes it (case and spelling variants aside). An alliance is a competitor of its own: a mayor who stood for one party counts under “another party or alliance” where an alliance with that party in it came first. That was so in most counties in 2012, when the Social Liberal Union came first almost everywhere, and in Ilfov, Prahova and Timiș in 2024.",
                "First in votes is not always the party that leads the county council: parties can govern together after the election.",
                "A place with no mayor's party in “Party of the elected mayor per municipality (AEP)” (a tie, a round run again), and a county where two parties share the first place, have no value. Bucharest has none either: it has no county council.",
                "Civic data: shown in full, in neutral colours, never ranked or called better or worse.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>One election's values, for the places with an elected mayor's party in a county with one first list. Public for tests.</summary>
    /// <param name="councils">The county council's votes by place, with one entry per county (<see cref="AepCouncilYear.Places"/>).</param>
    public static List<Observation> Compute(
        string period, IReadOnlyDictionary<string, string> mayors, IReadOnlyDictionary<string, AepCouncilPlace> councils, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(mayors);
        ArgumentNullException.ThrowIfNull(councils);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var observations = new List<Observation>();
        var counts = new int[Categories.Count + 1];
        var withoutMayor = 0;
        var withoutFirst = new List<string>();
        foreach (var county in geography.AtLevel(GeoLevels.Lau).GroupBy(u => u.ParentId!, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            // A county that is one UAT is Bucharest: its ballot is the General Council's.
            if (county.Count() == 1)
            {
                continue;
            }

            if (councils.GetValueOrDefault(county.Key)?.First(bySeats: false)?.Party is not { } first)
            {
                withoutFirst.Add(geography.Matcher.ById(county.Key)?.Name ?? county.Key);
                continue;
            }

            foreach (var uat in county.Select(u => u.Id).Order(StringComparer.Ordinal))
            {
                if (!mayors.TryGetValue(uat, out var mayor))
                {
                    withoutMayor++;
                    continue;
                }

                var category = Classify(mayor, first);
                counts[category]++;
                observations.Add(new Observation(IndicatorId, uat, period, category));
            }
        }

        if (withoutFirst.Count > 0)
        {
            issues.Warning("derived.mayor-county-no-first", $"{period}: no single party came first in the county council votes read for {string.Join(", ", withoutFirst)}; its places have no value.", period);
        }

        issues.Info("derived.mayor-county-summary", string.Create(CultureInfo.InvariantCulture,
            $"{period}: {string.Join("; ", Categories.Select(c => $"{c.Label} {counts[c.Code]:N0}"))}; {withoutMayor:N0} places have no mayor's party to compare (a tie, a round run again, a new UAT)."), period);
        return observations;
    }
}
