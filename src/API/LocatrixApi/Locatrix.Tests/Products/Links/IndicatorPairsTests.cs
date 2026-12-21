using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Products.Links;

/// <summary>Which indicators the links step tests and which pairs it may set side by side (ADR-0058, ADR-0048).</summary>
public class IndicatorPairsTests
{
    [Theory]
    [InlineData("justice", "civic", true)]
    [InlineData("civic", "justice", true)]
    [InlineData("justice", "identity", true)]
    [InlineData("identity", "justice", true)]
    [InlineData("justice", "justice", false)]
    [InlineData("justice", null, false)]
    [InlineData("civic", "identity", false)]
    [InlineData("identity", "civic", false)]
    [InlineData(null, null, false)]
    public void Justice_is_never_paired_with_civic_or_identity(string? a, string? b, bool forbidden) =>
        Assert.Equal(forbidden, IndicatorPairs.IsForbidden(a, b));

    [Fact]
    public void Totals_modelled_categorical_values_and_band_bounds_are_not_tested()
    {
        var rate = Indicator("rate");
        var total = Indicator("total") with { Aggregation = Aggregation.Sum };
        var modelled = Indicator("modelled") with { Kind = IndicatorKind.Modelled };
        var observed = Indicator("observed") with { Kind = IndicatorKind.Observed };
        var party = Indicator("party") with { Categories = [new ValueCategory(1, "A", null)] };
        var median = Indicator("median") with { Band = new IndicatorBand("p10", "p90", "10th–90th percentile") };
        var low = Indicator("p10");
        IndicatorDefinition[] all = [rate, total, modelled, observed, party, median, low];

        Assert.Equal(
            [null, "sum", "modelled", null, "categorical", null, "band-bound"],
            all.Select(i => IndicatorPairs.NotTested(i, all)));
    }

    [Fact]
    public void Pairs_of_one_dataset_forbidden_pairs_and_shared_ratio_inputs_are_left_out()
    {
        var crimes = Candidate("crimes", "rate", "justice");
        var turnout = Candidate("votes", "turnout", "civic");
        var doctors = Candidate("doctors-per-capita", "per_1000", inputs: Inputs(["doctors"], ["population"], exempt: true));
        var doctorsArea = Candidate("doctors-per-km2", "per_km2", inputs: Inputs(["doctors"], ["area"], exempt: true));
        var beds = Candidate("beds-per-capita", "beds_per_1000", inputs: Inputs(["beds"], ["population"], exempt: true));
        var population = Candidate("population", "density");
        var share = Candidate("budget-shares", "own_share", inputs: Inputs(["budget"], ["budget-total"], exempt: false));
        var share2 = Candidate("budget-shares-2", "capital_share", inputs: Inputs(["capital"], ["budget-total"], exempt: false));

        Assert.Equal(PairVerdict.SameDataset, IndicatorPairs.Verdict(crimes, crimes with { Side = crimes.Side with { IndicatorId = "count" } }));
        Assert.Equal(PairVerdict.Forbidden, IndicatorPairs.Verdict(crimes, turnout));
        Assert.Equal(PairVerdict.SharedRatioInput, IndicatorPairs.Verdict(doctors, doctorsArea)); // one numerator
        Assert.Equal(PairVerdict.SharedRatioInput, IndicatorPairs.Verdict(share, share2)); // a denominator that is not a population
        Assert.Equal(PairVerdict.SharedRatioInput, IndicatorPairs.Verdict(population, doctors)); // a ratio against its own denominator
        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(doctors, beds)); // two values per inhabitant
        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(crimes, beds));
    }

    [Fact]
    public void Pairs_of_one_category_or_one_indicator_id_are_left_out()
    {
        var european = Candidate("voters-european", "women_65_plus_share", category: "civic");
        var local = Candidate("voters-local", "women_65_plus_share", category: "civic");
        var census = Candidate("census-ages", "women_65_plus_share", category: "demographics");
        var turnout = Candidate("turnout", "turnout", category: "civic");
        var ageing = Candidate("ageing", "ageing_index", category: "demographics");

        Assert.Equal(PairVerdict.SameCategory, IndicatorPairs.Verdict(european, local));
        Assert.Equal(PairVerdict.SameCategory, IndicatorPairs.Verdict(european, turnout));
        Assert.Equal(PairVerdict.SameIndicatorId, IndicatorPairs.Verdict(european, census));
        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(turnout, ageing));
    }

    /// <summary>ADR-0096: a restricted side meets only a partner of its pairing at the same period, inside one category too.</summary>
    [Fact]
    public void A_restricted_indicator_meets_only_its_partners_at_the_same_period()
    {
        LinkPairing r1 = new("r1", [], [], SamePeriod: true), r2 = new("r2", [], [], SamePeriod: true), education = new("vote-education", [], []);
        var profile = Candidate("voters", "r1_young_share", "civic", category: "civic") with { OnlyWith = [r1] };
        var vote = Candidate("vote", "r1_a_share", "civic", category: "civic") with { PartnerIn = [r1], OnlyWith = [education] };
        var otherRound = Candidate("vote", "r2_a_share", "civic", category: "civic") with { PartnerIn = [r2], OnlyWith = [education] };
        var graduates = Candidate("education", "higher_share") with { PartnerIn = [education], Side = new LinkSide("education", "higher_share", "2011") };
        var earlier = vote with { Side = vote.Side with { Period = "2024" } };
        var jobs = Candidate("jobs", "rate");
        var crimes = Candidate("crimes", "rate", "justice");

        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(profile, vote));
        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(vote, profile));
        Assert.Equal(PairVerdict.NotPartners, IndicatorPairs.Verdict(profile, otherRound));
        Assert.Equal(PairVerdict.NotPartners, IndicatorPairs.Verdict(profile, earlier));
        Assert.Equal(PairVerdict.NotPartners, IndicatorPairs.Verdict(jobs, profile));
        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(vote, graduates)); // another period: only the voters' pairing asks for one
        Assert.Equal(PairVerdict.Allowed, IndicatorPairs.Verdict(jobs, graduates)); // a partner stays free
        Assert.Equal(PairVerdict.NotPartners, IndicatorPairs.Verdict(profile, graduates));
        Assert.Equal(PairVerdict.NotPartners, IndicatorPairs.Verdict(jobs, vote));
        Assert.Equal(PairVerdict.Forbidden, IndicatorPairs.Verdict(crimes with { PartnerIn = [education] }, vote));
        Assert.Equal(("r1@2025", "vote-education", null), (IndicatorPairs.PairingOf(vote, profile), IndicatorPairs.PairingOf(graduates, vote), IndicatorPairs.PairingOf(jobs, graduates)));
    }

    [Theory]
    [InlineData("2005", "2021", 12, PairVerdict.YearsApart)]
    [InlineData("2014", "2026", 12, PairVerdict.Allowed)]
    [InlineData("2013", "2026-Q2", 12, PairVerdict.YearsApart)]
    [InlineData("2005", "2021", null, PairVerdict.Allowed)]
    public void Periods_too_far_apart_are_left_out(string a, string b, int? max, PairVerdict expected)
    {
        var x = Candidate("a", "x") with { Side = new LinkSide("a", "x", a) };
        var y = Candidate("b", "y") with { Side = new LinkSide("b", "y", b) };

        Assert.Equal(expected, IndicatorPairs.Verdict(x, y, max));
    }

    [Fact]
    public void Ratio_inputs_come_from_the_specs_and_a_population_denominator_is_not_shared()
    {
        IndicatorDefinition Def(string id) => Indicator(id);
        RatioDefinition Ratio(string id, string numerator, string denominator, string denominatorIndicator) =>
            new(Def(id), new RatioOperand(new InputIndicator(numerator, "n")), new RatioOperand(new InputIndicator(denominator, denominatorIndicator)),
                1000, p => p, "same period");
        var spec = new RatioDatasetSpec("ratios", "Ratios", "", "health", [], TemporalResolution.Annual, "yearly",
            [Ratio("per_capita", "doctors", "population", "people"), Ratio("share", "budget", "budget-total", "total")]);
        DatasetInfo[] catalog = [Dataset("population", Indicator("people") with { Aggregation = Aggregation.Sum, Concept = IndicatorConcept.PopulationResident })];

        var map = RatioInputMap.From([spec], catalog);

        Assert.Equal(["doctors"], map[("ratios", "per_capita")].Shared);
        Assert.Equal(["doctors", "population"], map[("ratios", "per_capita")].Every.Order(StringComparer.Ordinal));
        Assert.Equal(["budget", "budget-total"], map[("ratios", "share")].Shared.Order(StringComparer.Ordinal));
    }

    internal static IndicatorDefinition Indicator(string id) => new(id, id, "", "unit", Aggregation.None, 1, []);

    internal static DatasetInfo Dataset(string id, params IndicatorDefinition[] indicators) =>
        new(id, id, "", "health", [], ["eurostat"], "XF", ["nuts3"], TemporalResolution.Annual, "yearly", ["2025"], indicators, 0, 0,
            DatasetStatus.Published, "v1", $"datasets/{id}/observations.json", new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []));

    private static RatioInputs Inputs(string[] numerators, string[] denominators, bool exempt) =>
        new(numerators.Concat(exempt ? [] : denominators).ToHashSet(), numerators.Concat(denominators).ToHashSet());

    private static LinkCandidate Candidate(string dataset, string indicator, string? sensitivity = null, RatioInputs? inputs = null, string? category = null) =>
        new(new LinkSide(dataset, indicator, "2025"), category ?? dataset, sensitivity, inputs ?? RatioInputs.None, []);
}
