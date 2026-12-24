using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// Whether the party of the elected mayor is the one of the previous local election (ADR-0089, sensitivity civic, a
/// categorical indicator), computed from the published <c>ro-mayor-party</c>: per UAT and election 2016, 2020, 2024, the
/// party (or independent status) of that election against the one four years before (2012, 2016, 2020). It compares
/// parties, never persons: AEP's files name the party, and no candidate's name is kept (ADR-0048). A UAT with no
/// mayor's party in either election has no value (reported with its count, never filled).
/// </summary>
public sealed class AepMayorContinuityBuilder : IDerivedDatasetBuilder
{
    public const string InputId = "ro-mayor-party";

    /// <summary>Same party as at the previous election (a named party or alliance both times).</summary>
    public const int SameParty = 1;

    /// <summary>Another party than at the previous election.</summary>
    public const int OtherParty = 2;

    /// <summary>Independent at both elections.</summary>
    public const int IndependentBoth = 3;

    /// <summary>Independent at the previous election, a party now.</summary>
    public const int IndependentToParty = 4;

    /// <summary>A party at the previous election, independent now.</summary>
    public const int PartyToIndependent = 5;

    /// <summary>The election periods and the previous election each is compared with.</summary>
    public static readonly IReadOnlyDictionary<string, string> Previous = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["2016"] = "2012",
        ["2020"] = "2016",
        ["2024"] = "2020",
    };

    public string DatasetId => "ro-mayor-continuity";

    public IReadOnlyCollection<string> IndicatorIds => ["mayor_continuity"];

    public IReadOnlyList<string> InputDatasetIds => [InputId];

    /// <summary>The categories, with neutral colours (the web app picks them; a party's colour would say who).</summary>
    public static IReadOnlyList<ValueCategory> Categories { get; } =
    [
        new(SameParty, "same party as at the previous election"),
        new(OtherParty, "another party than at the previous election"),
        new(IndependentBoth, "independent at both elections"),
        new(IndependentToParty, "independent before, a party now"),
        new(PartyToIndependent, "a party before, independent now"),
    ];

    public static IndicatorDefinition Indicator() =>
        new IndicatorDefinition("mayor_continuity", "Mayor's party against the previous election",
            "Whether the party (or independent status) of the elected mayor is the one of the election four years earlier, as AEP writes the parties. It compares parties, not persons: a mayor who changed party between elections, or an alliance whose name changed, reads as another party.",
            "category", Aggregation.None, 0, [])
        with
        { Sensitivity = IndicatorSensitivity.Civic, Categories = Categories };

    /// <summary>
    /// The category of one UAT at one election, given the party's label at the previous election and at this one (AEP's
    /// spelling; the comparison ignores case, cedilla and comma letters through <see cref="NameNormalizer.Key"/>).
    /// </summary>
    public static int Classify(string previous, string current)
    {
        ArgumentNullException.ThrowIfNull(previous);
        ArgumentNullException.ThrowIfNull(current);
        var wasIndependent = IsIndependent(previous);
        var isIndependent = IsIndependent(current);
        return (wasIndependent, isIndependent) switch
        {
            (true, true) => IndependentBoth,
            (true, false) => IndependentToParty,
            (false, true) => PartyToIndependent,
            _ => NameNormalizer.Key(previous) == NameNormalizer.Key(current) ? SameParty : OtherParty,
        };
    }

    private static bool IsIndependent(string party) =>
        NameNormalizer.Key(party) == NameNormalizer.Key(AepMayorPartyBuilder.Independent);

    /// <summary>
    /// The continuity of every UAT with a party at both elections of a pair; places with one only are counted per
    /// election in <paramref name="issues"/>. Public for tests.
    /// </summary>
    public static List<Observation> Compute(
        IReadOnlyList<Observation> mayorParty, IReadOnlyDictionary<int, string> partyOfCode, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(mayorParty);
        ArgumentNullException.ThrowIfNull(partyOfCode);
        ArgumentNullException.ThrowIfNull(issues);
        var party = mayorParty.ToDictionary(o => (o.GeoId, o.Period), o => (int)o.Value);
        var result = new List<Observation>();
        foreach (var (period, previousPeriod) in Previous)
        {
            var current = mayorParty.Where(o => o.Period == period).Select(o => o.GeoId).Order(StringComparer.Ordinal).ToList();
            var before = mayorParty.Where(o => o.Period == previousPeriod).Select(o => o.GeoId).ToHashSet(StringComparer.Ordinal);
            var counts = new int[Categories.Count + 1];
            var noPrevious = new List<string>();
            foreach (var uat in current)
            {
                if (!party.TryGetValue((uat, previousPeriod), out var previousCode))
                {
                    noPrevious.Add(uat);
                    continue;
                }

                var category = Classify(partyOfCode[previousCode], partyOfCode[party[(uat, period)]]);
                counts[category]++;
                result.Add(new Observation("mayor_continuity", uat, period, category));
            }

            var noCurrent = before.Count(uat => !party.ContainsKey((uat, period)));
            if (noPrevious.Count > 0 || noCurrent > 0)
            {
                issues.Warning("derived.mayor-continuity-gap", string.Create(CultureInfo.InvariantCulture,
                    $"{period}: {noPrevious.Count:N0} UATs with a mayor's party have none in {previousPeriod} and {noCurrent:N0} UATs with one in {previousPeriod} have none in {period} (a tie, a re-run, a merged or new UAT, Bucharest 2024); no value for them."), period);
            }

            issues.Info("derived.mayor-continuity-summary", string.Create(CultureInfo.InvariantCulture,
                $"{period} against {previousPeriod}: {string.Join("; ", Categories.Select(c => $"{c.Label} {counts[c.Code]:N0}"))}."), period);
        }

        return result;
    }

    public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(inputs);
        ArgumentNullException.ThrowIfNull(issues);
        var input = inputs.TryGetValue(InputId, out var found)
            ? found
            : throw new InvalidDataException($"Input dataset {InputId} is not published; nothing to compute from.");
        if (input.Info.Status == DatasetStatus.Stale)
        {
            issues.Warning("derived.input-stale", $"Input {InputId} failed to build this time; its previous version {input.Info.Version} is used.", InputId);
        }

        var categories = input.Info.Indicators.FirstOrDefault(i => i.Id == "mayor_party")?.Categories
            ?? throw new InvalidDataException($"{InputId} has no mayor_party categories.");
        var partyOfCode = categories.ToDictionary(c => c.Code, c => c.Label);
        var observations = Compute(input.Observations, partyOfCode, issues);
        var info = input.Info;
        var draft = new DatasetDraft(
            DatasetId,
            "Mayor's party against the previous election (AEP)",
            "For each municipality, town and commune, whether the party (or independent status) of the mayor elected in 2016, 2020 and 2024 is the one of the previous local election, computed from AEP's results.",
            Locatrix.Domain.Catalog.Categories.Civic,
            ["elections", "mayor", "party", "uat"],
            info.SourceIds, TemporalResolution.Annual, "After each local election",
            [Indicator()], info.Provenance.SourceUrls, info.Provenance.RetrievedAt, info.Provenance.SourceUpdatedAt,
            [
                "Each election of 2016, 2020 and 2024 is compared with the previous one (2012, 2016, 2020) in the same UAT, from the published “Party of the elected mayor per municipality (AEP)” (see it for the sources, licences and gaps of each election).",
                "Parties are compared by their name as AEP writes it (case, cedilla and comma letters ignored): an alliance that changed its name, or a party that merged into another, counts as another party, and an alliance that stood at one election only (the Social Liberal Union in 2012, for instance) cannot be the same party at the next. A party's name is not followed through mergers.",
                "It compares parties, not persons: AEP's files give the party of the winning candidate, no person is named, and a mayor who changed party between elections is not followed.",
                "A UAT with no mayor's party in either election of a pair (a tie, a re-run, a UAT that did not exist, Bucharest's general mayor in 2024) has no value for that election; the update report counts them.",
                "Computed by Clar from: " + $"{InputId} (version {info.Version}).",
            ],
            Licence: info.Licence);
        return new DatasetBuildOutput(draft, observations);
    }
}
