using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

public class AepMayorContinuityTests
{
    // Party names as AEP writes them in ro-mayor-party (codes follow the 2024 number of mayors); Alba Iulia (1017),
    // Aiud (1213), Blaj (1239 is not used) are real SIRUTA codes of the published UATs.
    private static readonly Dictionary<int, string> Parties = new()
    {
        [1] = "PARTIDUL SOCIAL DEMOCRAT",
        [2] = "PARTIDUL NAȚIONAL LIBERAL",
        [3] = "independent",
        [4] = "ALIANȚA ELECTORALĂ PSD PNL",
    };

    private static Observation Party(string uat, string period, int code) => new("mayor_party", uat, period, code);

    [Theory]
    [InlineData("PARTIDUL SOCIAL DEMOCRAT", "PARTIDUL SOCIAL DEMOCRAT", AepMayorContinuityBuilder.SameParty)]
    [InlineData("PARTIDUL SOCIAL DEMOCRAT", "PARTIDUL NAȚIONAL LIBERAL", AepMayorContinuityBuilder.OtherParty)]
    [InlineData("independent", "independent", AepMayorContinuityBuilder.IndependentBoth)]
    [InlineData("independent", "PARTIDUL NAȚIONAL LIBERAL", AepMayorContinuityBuilder.IndependentToParty)]
    [InlineData("PARTIDUL NAȚIONAL LIBERAL", "independent", AepMayorContinuityBuilder.PartyToIndependent)]
    [InlineData("PARTIDUL NATIONAL LIBERAL", "PARTIDUL NAȚIONAL LIBERAL", AepMayorContinuityBuilder.SameParty)]
    public void Classifies_a_pair_of_parties(string previous, string current, int expected) =>
        Assert.Equal(expected, AepMayorContinuityBuilder.Classify(previous, current));

    [Fact]
    public void Compares_each_election_with_the_previous_one_and_reports_the_gaps()
    {
        var issues = new IssueLog();
        var parties = new List<Observation>
        {
            Party("RO_1017", "2012", 1), Party("RO_1017", "2016", 1), Party("RO_1017", "2020", 2), Party("RO_1017", "2024", 3),
            Party("RO_1213", "2012", 3), Party("RO_1213", "2016", 2), Party("RO_1213", "2020", 3), Party("RO_1213", "2024", 3),
            Party("RO_9999", "2020", 2), Party("RO_9999", "2024", 2),
        };

        var result = AepMayorContinuityBuilder.Compute(parties, Parties, issues);

        double Of(string uat, string period) => result.Single(o => o.GeoId == uat && o.Period == period).Value;
        Assert.Equal(AepMayorContinuityBuilder.SameParty, Of("RO_1017", "2016"));
        Assert.Equal(AepMayorContinuityBuilder.OtherParty, Of("RO_1017", "2020"));
        Assert.Equal(AepMayorContinuityBuilder.PartyToIndependent, Of("RO_1017", "2024"));
        Assert.Equal(AepMayorContinuityBuilder.IndependentToParty, Of("RO_1213", "2016"));
        Assert.Equal(AepMayorContinuityBuilder.PartyToIndependent, Of("RO_1213", "2020"));
        Assert.Equal(AepMayorContinuityBuilder.IndependentBoth, Of("RO_1213", "2024"));
        Assert.DoesNotContain(result, o => o.GeoId == "RO_9999" && o.Period == "2020");
        Assert.Equal(AepMayorContinuityBuilder.SameParty, Of("RO_9999", "2024"));
        Assert.Equal(["2016", "2020", "2024"], result.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "derived.mayor-continuity-gap" && i.Message.Contains("2020: 1 UATs", StringComparison.Ordinal));
    }

    [Fact]
    public void Is_a_civic_categorical_indicator_with_neutral_colours_and_no_direction()
    {
        var indicator = AepMayorContinuityBuilder.Indicator();

        Assert.Equal(IndicatorSensitivity.Civic, indicator.Sensitivity);
        Assert.Null(indicator.Direction);
        Assert.All(indicator.Categories!, c => Assert.Null(c.Color));
        Assert.Equal(5, indicator.Categories!.Count);
    }
}
