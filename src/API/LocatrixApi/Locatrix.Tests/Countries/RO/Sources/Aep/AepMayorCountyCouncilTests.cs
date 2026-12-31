using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

/// <summary>The mayor's party against the first list of the county council's votes (ADR-0145). Counts made up; party names as AEP writes them.</summary>
public class AepMayorCountyCouncilTests
{
    private const string Psd = "PARTIDUL SOCIAL DEMOCRAT";
    private const string Pnl = "PARTIDUL NAȚIONAL LIBERAL";
    private const string PsdPnl = "ALIANȚA ELECTORALĂ PSD PNL";

    private static AepCouncilPlace Votes(params (string? Party, double Votes)[] lists)
    {
        var place = new AepCouncilPlace();
        place.Add(new AepCouncilBallot("X", "", "", "1", 0, [.. lists.Select((l, i) => new AepCouncilList(l.Party, l.Party is null ? i + 1 : 0, l.Votes, 0))]));
        return place;
    }

    [Theory]
    [InlineData(Psd, Psd, AepMayorCountyCouncilBuilder.SameParty)]
    [InlineData("PARTIDUL NATIONAL LIBERAL", Pnl, AepMayorCountyCouncilBuilder.SameParty)]
    [InlineData("PARTIDUL ALIANŢA LIBERALILOR ŞI DEMOCRAŢILOR – ALDE", "PARTIDUL ALIANȚA LIBERALILOR ȘI DEMOCRAȚILOR", AepMayorCountyCouncilBuilder.SameParty)]
    [InlineData(Psd, Pnl, AepMayorCountyCouncilBuilder.AnotherParty)]
    [InlineData(Psd, PsdPnl, AepMayorCountyCouncilBuilder.AnotherParty)]
    [InlineData(PsdPnl, PsdPnl, AepMayorCountyCouncilBuilder.SameParty)]
    [InlineData(AepMayorPartyBuilder.Independent, Psd, AepMayorCountyCouncilBuilder.IndependentMayor)]
    [InlineData(AepMayorPartyBuilder.Independent, AepMayorPartyBuilder.Independent, AepMayorCountyCouncilBuilder.IndependentMayor)]
    public void An_alliance_is_a_competitor_of_its_own_and_spelling_does_not_count(string mayor, string first, int expected) =>
        Assert.Equal(expected, AepMayorCountyCouncilBuilder.Classify(mayor, first));

    [Fact]
    public void A_mayor_is_compared_with_the_votes_of_the_whole_county_and_Bucharest_has_no_value()
    {
        var issues = new IssueLog();
        var councils = new Dictionary<string, AepCouncilPlace>
        {
            ["RO121"] = Votes((Psd, 60), (Pnl, 50)),
            ["RO_1017"] = Votes((Psd, 10), (Pnl, 40)),
            ["RO321"] = Votes((Psd, 60), (Pnl, 50)),
        };

        var values = AepMayorCountyCouncilBuilder.Compute("2024",
            new Dictionary<string, string> { ["RO_1017"] = Pnl, ["RO_1213"] = Psd, ["RO_179132"] = Psd }, councils, TestGeography.Create(), issues);

        Assert.Equal([("RO_1017", 2d), ("RO_1213", 1d)], values.Select(o => (o.GeoId, o.Value)));
        Assert.All(values, o => Assert.Equal(("mayor_and_county_council", "2024"), (o.IndicatorId, o.Period)));
        Assert.Equal("derived.mayor-county-summary", Assert.Single(issues.Issues).Code);
    }

    [Fact]
    public void A_place_without_a_mayors_party_and_a_county_with_a_tie_have_no_value()
    {
        var issues = new IssueLog();
        var mayors = new Dictionary<string, string> { ["RO_1017"] = Pnl };

        var one = AepMayorCountyCouncilBuilder.Compute("2024", mayors, new Dictionary<string, AepCouncilPlace> { ["RO121"] = Votes((Psd, 60), (Pnl, 50)) }, TestGeography.Create(), issues);
        Assert.Equal("RO_1017", Assert.Single(one).GeoId);
        Assert.Contains("1 places have no mayor's party", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);

        Assert.Empty(AepMayorCountyCouncilBuilder.Compute("2024", mayors, new Dictionary<string, AepCouncilPlace> { ["RO121"] = Votes((Psd, 60), (Pnl, 60)) }, TestGeography.Create(), issues));
        Assert.Contains(issues.Issues, i => i.Code == "derived.mayor-county-no-first" && i.Message.Contains("Alba", StringComparison.Ordinal));
    }

    [Fact]
    public void It_is_civic_and_categorical_with_neutral_colours_and_no_direction()
    {
        var indicator = AepMayorCountyCouncilBuilder.Indicator;

        Assert.Equal(IndicatorSensitivity.Civic, indicator.Sensitivity);
        Assert.Null(indicator.Direction);
        Assert.Equal([1, 2, 3], indicator.Categories!.Select(c => c.Code));
        Assert.All(indicator.Categories!, c => Assert.Null(c.Color));
    }
}
