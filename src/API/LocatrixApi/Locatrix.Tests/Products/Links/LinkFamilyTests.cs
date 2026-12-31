using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;
using Locatrix.Tests.Schema;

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

    /// <summary>
    /// wave 24 W: counts and densities of firms from the registers and the business statistics are one family; ratios that
    /// measure something else about the firms (productivity, losses, age, make-up, Eurostat's rates) stay testable; the
    /// three sources of employees per 1,000 join jobs and revenue.
    /// </summary>
    [Theory]
    [InlineData("ro-onrc-registrations", "onrc_registrations_companies", "firms")]
    [InlineData("ro-onrc-registrations-per-1000", "registrations_per_1000", "firms")]
    [InlineData("ro-onrc-firms-per-1000", "firms_operating_per_1000", "firms")]
    [InlineData("ro-onrc-firm-age", "onrc_age_20_plus", "firms")]
    [InlineData("ro-onrc-foreign-parent", "onrc_operating_foreign_parent", "firms")]
    [InlineData("ro-onrc-closures", "onrc_closures", "firms")]
    [InlineData("ro-onrc-closures-per-1000", "closures_per_1000", "firms")]
    [InlineData("ro-onrc-register-stock", "onrc_not_removed", "firms")]
    [InlineData("ro-mf-statements", "mf_filers", "firms")]
    [InlineData("ro-mf-statements-caen", "mf_caen_c_turnover", "firms")]
    [InlineData("ro-ins-int101o-enterprises-county", "enterprises_total", "firms")]
    [InlineData("ro-ins-int105e-net-investment-county", "net_investment_total", "firms")]
    [InlineData("ro-ins-business-per-1000", "enterprises_per_1000", "firms")]
    [InlineData("ro-eurostat-bd-nuts3", "enterprises_births", "firms")]
    [InlineData("ro-eurostat-bd-size-active-nuts3", "active_total", "firms")]
    [InlineData("ro-ins-business-per-1000", "staff_per_1000", "firms jobs-and-revenue")]
    [InlineData("ro-mf-statements-ratios", "mf_employees_per_1000", "firms jobs-and-revenue")]
    [InlineData("ro-employees-per-capita", "employees_per_1000", "jobs-and-revenue")]
    [InlineData("ro-mf-statements-ratios", "mf_turnover_per_employee", "")]
    [InlineData("ro-mf-statements-ratios", "mf_loss_making_share", "")]
    [InlineData("ro-onrc-firm-age", "onrc_median_age", "")]
    [InlineData("ro-onrc-sole-trader-share", "sole_trader_share", "")]
    [InlineData("ro-eurostat-bd-nuts3", "enterprise_birth_rate", "")]
    [InlineData("ro-onrc-closures-per-100-firms", "closures_per_100_firms", "")]
    public void Romania_keeps_counts_of_firms_in_one_family_and_other_firm_measures_out(string dataset, string indicator, string families)
    {
        var all = new RomaniaPack(null!, null!, null!).LinkFamilies;

        Assert.Equal(families.Split(' ', StringSplitOptions.RemoveEmptyEntries).Order(StringComparer.Ordinal), LinkFamily.Of(all, dataset, indicator).Order(StringComparer.Ordinal));
    }

    /// <summary>ADR-0096: Romania's rules by the ids the vote, turnout and voters datasets publish.</summary>
    [Theory]
    [InlineData("ro-turnout-presidential", "r1_turnout", "never", "")]
    [InlineData("ro-voters-age-sex-local", "men_18_24_share", "never", "")]
    [InlineData("ro-voters-age-sex-referendum", "men_18_24_share", "never", "")]
    [InlineData("ro-vote-presidential", "r1_other_share", "never", "only:vote-education only:vote-identity only:vote-income-and-jobs partner:voters-presidential-first-round")]
    [InlineData("ro-vote-european", "independents_share", "never", "only:vote-education only:vote-identity only:vote-income-and-jobs partner:voters-european")]
    [InlineData("ro-vote-presidential", "r2_dan_share", "3", "only:vote-education only:vote-identity only:vote-income-and-jobs partner:voters-presidential-second-round")]
    [InlineData("ro-vote-senate", "psd_share", "never", "only:vote-education only:vote-identity only:vote-income-and-jobs")]
    [InlineData("ro-vote-local-council", "psd_share", "never", "only:vote-education only:vote-identity only:vote-income-and-jobs")]
    [InlineData("ro-mayor-council-majority", "mayor_party_seats_percent", "never", "")]
    [InlineData("ro-voters-age-sex-presidential", "r2_men_18_24_share", "", "only:voters-presidential-second-round")]
    [InlineData("ro-voters-age-sex-parliamentary", "women_65_plus_share", "", "only:voters-parliamentary")]
    [InlineData("ro-census-2021-identity-shares", "mother_tongue_yiddish_share", "1", "partner:vote-identity")]
    [InlineData("ro-census-2021-activity-rates", "employed_share", "", "partner:vote-income-and-jobs")]
    [InlineData("ro-census-education-shares", "higher_education_share", "", "partner:vote-education")]
    [InlineData("ro-public-money-per-inhabitant", "saligny_allocated_per_inhabitant", "", "")]
    public void Romanias_link_rules_by_indicator(string dataset, string indicator, string bound, string pairing)
    {
        var rules = new RomaniaPack(null!, null!, null!).LinkPairRules;

        var never = rules.NotTested.Any(m => m.Matches(dataset, indicator));
        var atLeast = rules.MinimumShares.FirstOrDefault(m => m.Members.Any(x => x.Matches(dataset, indicator)))?.AtLeast;
        Assert.Equal(bound, never ? "never" : atLeast?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "");
        Assert.Equal(pairing, string.Join(" ", rules.Pairings.SelectMany(p => new[]
        {
            p.Restricted.Any(m => m.Matches(dataset, indicator)) ? $"only:{p.Id}" : null,
            p.Partners.Any(m => m.Matches(dataset, indicator)) ? $"partner:{p.Id}" : null,
        }).OfType<string>().Order(StringComparer.Ordinal)));
    }

    /// <summary>
    /// ADR-0144: what Romania never tests, never sets together and counts as near-copies names indicators of the catalog,
    /// and identity has its four topics.
    /// </summary>
    [Fact]
    public void Romanias_rules_against_odd_and_repeated_links_name_published_indicators()
    {
        var rules = new RomaniaPack(null!, null!, null!).LinkPairRules;
        var published = RepoPaths.Catalog.Datasets.SelectMany(d => d.Indicators.Select(i => (Dataset: d.Id, Indicator: i.Id))).ToList();
        string? NearCopyOf(string dataset, string indicator) => rules.NearCopies.FirstOrDefault(f => f.Members.Any(m => m.Matches(dataset, indicator)))?.Id;

        Assert.All(rules.NearCopies.Concat(rules.NotTogether).SelectMany(f => f.Members).Concat(rules.NotTested),
            m => Assert.True(published.Any(p => m.Matches(p.Dataset, p.Indicator)), $"{m.DatasetId}/{m.IndicatorId}"));
        Assert.All(rules.NearCopies, f => Assert.True(published.Count(p => NearCopyOf(p.Dataset, p.Indicator) == f.Id) >= 2, f.Id));
        Assert.Equal(NearCopyOf("ro-net-earnings-county", "net_earnings_men"), NearCopyOf("ro-net-earnings-county", "net_earnings_women"));
        Assert.Null(NearCopyOf("ro-voters-age-sex-presidential", "r1_men_18_24_share"));
        Assert.Contains(rules.NotTested, m => m.Matches("ro-crops-county", "crop_yield_maize"));
        Assert.Equal(["education", "health", "infrastructure", "public-money"], Assert.Single(rules.Topics, t => t.Sensitivity == "identity").Categories);
    }

    /// <summary>ADR-0145: volunteers' counts, density and narrow age bands are never tested; wide bands and the distance to a hospital are.</summary>
    [Theory]
    [InlineData("ro-osm-supermarkets-per-10k", "supermarkets_per_10000", true)]
    [InlineData("ro-osm-fuel-charging-per-10k", "ev_charging_stations_per_10000", true)]
    [InlineData("ro-osm-health-distance", "hospital_distance_km", false)]
    [InlineData("ro-population-density", "population_density", true)]
    [InlineData("ro-population-structure-nuts3", "share_aged_0_4", true)]
    [InlineData("ro-population-structure-nuts3", "share_aged_80_84", true)]
    [InlineData("ro-population-structure-nuts3", "share_aged_15_24", true)]
    [InlineData("ro-population-structure-nuts3", "share_aged_0_14", false)]
    [InlineData("ro-population-structure-nuts3", "share_aged_65_plus", false)]
    public void Romania_never_tests_volunteers_counts_density_and_narrow_age_bands(string dataset, string indicator, bool never) =>
        Assert.Equal(never, new RomaniaPack(null!, null!, null!).LinkPairRules.NotTested.Any(m => m.Matches(dataset, indicator)));

    /// <summary>ADR-0145: one thing measured twice, or true by definition, in the links step only; the Relations tab still offers the pair.</summary>
    [Theory]
    [InlineData("ro-census-2021-heating-shares/heating_gas_boiler_share", "ro-natural-gas-per-capita/gas_supplied_household_m3_per_inhabitant", true)]
    [InlineData("ro-census-2021-heating-shares/heating_district_share", "ro-heat-distributed-per-capita/heat_distributed_gcal_per_inhabitant", true)]
    [InlineData("ro-census-2021-heating-shares/heating_wood_stove_share", "ro-natural-gas-per-capita/gas_supplied_m3_per_inhabitant", false)]
    [InlineData("ro-agriculture-shares-nuts3/agriculture_employment_share", "ro-census-2021-activity-rates/works_in_farming_share", true)]
    [InlineData("ro-life-expectancy-county/life_expectancy_birth", "ro-deaths-by-cause-per-100k/deaths_circulatory_per_100k", true)]
    [InlineData("ro-infant-mortality-uat/infant_deaths_per_1000_live_births", "ro-deaths-by-cause-per-100k/deaths_perinatal_per_100k", true)]
    [InlineData("ro-vital-rates-uat/deaths_per_1000", "ro-census-2021-activity-rates/pensioners_share", true)]
    [InlineData("ro-population-change-nuts3/crude_birth_rate", "ro-census-2021-activity-rates/pensioners_share", true)]
    [InlineData("ro-population-change-nuts3/crude_birth_rate", "ro-deaths-by-cause-per-100k/deaths_all_causes_per_100k", false)]
    [InlineData("ro-life-expectancy-county/life_expectancy_birth", "ro-census-2021-activity-rates/pensioners_share", false)]
    public void Romania_never_sets_one_thing_measured_twice_against_itself(string x, string y, bool together)
    {
        var pack = new RomaniaPack(null!, null!, null!);
        IReadOnlySet<string> Of(IEnumerable<LinkFamily> families, string key) => LinkFamily.Of(families, key.Split('/')[0], key.Split('/')[1]);

        Assert.Equal(together, Of(pack.LinkPairRules.NotTogether, x).Overlaps(Of(pack.LinkPairRules.NotTogether, y)));
        Assert.False(Of(pack.LinkFamilies, x).Overlaps(Of(pack.LinkFamilies, y)));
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
