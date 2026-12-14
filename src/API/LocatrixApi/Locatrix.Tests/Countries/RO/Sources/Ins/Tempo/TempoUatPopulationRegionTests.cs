using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// Development-region values of the population by domicile (wave F3, agent R): the sum of the region's counties, only for
/// years in which every county has a value, so per-1,000 ratios have region values. The counties are the real SIRUTA
/// 2026-S1 rows of <see cref="MatcherGeography"/> (Bucharest RO321 and Ilfov RO322 make region RO32); the values are
/// made up.
/// </summary>
public class TempoUatPopulationRegionTests
{
    private static GeographyReference Geography()
    {
        var records = MatcherGeography.Records();
        var entities = SirutaRegister.ToEntities(records).ToList();
        entities.Add(new GeoEntity("RO32", SirutaRegister.CountryCode, GeoLevels.Nuts2, "București-Ilfov", SirutaRegister.CountryCode, RomanianCodes.Of(nuts: "RO32")));
        return new GeographyReference("RO", "TEST", "test://siruta", entities, SirutaRegister.LocalityParents(records), RomanianGeoAliases.Create(),
            codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    [Fact]
    public void A_region_is_the_sum_of_its_counties_in_the_years_every_county_has_a_value()
    {
        var geography = Geography();
        var issues = new IssueLog();
        var counties = geography.AtLevel(GeoLevels.Nuts3).ToDictionary(c => c.Codes.Code(GeoCodeSchemes.Nuts)!, c => c.Id);

        var result = TempoUatPopulationBuilder.RegionSums(
        [
            new("population_domicile", counties["RO321"], "2026", 2_000_000),
            new("population_domicile", counties["RO322"], "2026", 600_000),
            new("population_domicile", counties["RO321"], "2025", 1_900_000), // Ilfov has none for 2025: no region value
            new("population_domicile", "RO", "2026", 21_646_220),             // not a county: ignored
        ], geography, issues);

        var region = Assert.Single(result);
        Assert.Equal(("population_domicile", "RO32", "2026", 2_600_000d), (region.IndicatorId, region.GeoId, region.Period, region.Value));
        Assert.Contains(issues.Issues, i => i.Code == "value.region_incomplete" && i.Message.Contains("RO32 2025", StringComparison.Ordinal));
    }
}
