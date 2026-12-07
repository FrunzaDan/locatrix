using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.Links;

/// <summary>Same-measure families declared by the country pack (ADR-0058): matching, and pairs inside one family left out.</summary>
public class LinkFamilyTests
{
    [Theory]
    [InlineData("ageing_index", "ageing_index", true)]
    [InlineData("ageing_index", "ageing_index_2", false)]
    [InlineData("share_*", "share_65_plus", true)]
    [InlineData("share_*", "women_share", false)]
    [InlineData("*_share", "women_65_plus_share", true)]
    [InlineData("*_share", "share_0_14", false)]
    [InlineData("*", "anything", true)]
    [InlineData("ro-voters-age-sex-*", "ro-voters-age-sex-referendum", true)]
    [InlineData("ro-voters-age-sex-*", "ro-turnout-local", false)]
    public void Patterns_are_exact_or_have_one_wildcard_at_an_end(string pattern, string id, bool matches) =>
        Assert.Equal(matches, LinkFamilyMember.Pattern(pattern, id));

    [Fact]
    public void Romania_puts_age_shares_of_people_and_voters_in_one_family_and_keeps_own_revenue_without_income_tax_out()
    {
        var families = new RomaniaPack(null!, null!, null!).LinkFamilies;

        Assert.Equal(["age-structure"], LinkFamily.Of(families, "ro-voters-age-sex-presidential", "r1_women_25_34_share"));
        Assert.Equal(["age-structure"], LinkFamily.Of(families, "ro-population-structure-nuts3", "share_aged_30_34"));
        Assert.Equal(["age-structure"], LinkFamily.Of(families, "ro-population-structure-nuts3", "young_age_dependency_ratio_2"));
        Assert.Equal(["age-structure"], LinkFamily.Of(families, "ro-census-2021-activity-rates", "pensioners_share"));
        Assert.Equal(["farmland"], LinkFamily.Of(families, "ro-apia-agricultural-share", "apia_blocks_share"));
        Assert.Equal(["farmland"], LinkFamily.Of(families, "ro-land-use-shares", "forest_land_share"));
        Assert.Equal(["jobs-and-revenue"], LinkFamily.Of(families, "ro-local-budget-county-council-per-capita", "council_own_revenue_per_domicile"));
        Assert.Empty(LinkFamily.Of(families, "ro-local-budget-per-capita", "own_revenue_excl_income_tax_per_capita"));
        Assert.Empty(LinkFamily.Of(families, "ro-population-structure-nuts3", "women_per_100_men"));
        Assert.Empty(LinkFamily.Of(families, "ro-census-2021-activity-rates", "employed_share"));
    }

    [Fact]
    public void A_pair_inside_one_family_is_left_out_and_counted()
    {
        double[] Series(Func<int, double> f) => [.. Enumerable.Range(0, 40).Select(f)];
        IReadOnlySet<string> age = new HashSet<string> { "age-structure" };
        var people = new LinkCandidate(new LinkSide("people", "share_65_plus", "2025"), "demographics", null, RatioInputs.None, Series(p => p), age);
        var voters = new LinkCandidate(new LinkSide("voters", "men_65_plus_share", "2025"), "civic", "civic", RatioInputs.None, Series(p => p * 0.8 + (p % 7)), age);
        var turnout = new LinkCandidate(new LinkSide("turnout", "turnout", "2025"), "civic-2", null, RatioInputs.None, Series(p => p + (p % 5) * 3));

        Assert.Equal(PairVerdict.SameFamily, IndicatorPairs.Verdict(people, voters));
        var result = LinkFinder.Scan("XF", "lau", 40, [people, voters, turnout], [], null, null, new LinkScanOptions(), TestContext.Current.CancellationToken);

        Assert.Equal(1, result.SameFamily);
        Assert.Equal(2, result.Level.PairsTested);
        Assert.DoesNotContain(result.Level.Links, l => (l.X.DatasetId, l.Y.DatasetId) == ("people", "voters"));
    }
}
