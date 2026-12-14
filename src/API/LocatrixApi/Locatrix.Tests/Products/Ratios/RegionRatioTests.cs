using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

/// <summary>
/// Per-1,000 ratios and development regions (wave F3, agent R): a region gets a ratio when the numerator and the denominator
/// both have a value for it in the matching period; the values are made up, the spec is the real ONRC one.
/// </summary>
public class RegionRatioTests
{
    private static RatioDefinition FirmsPer1000 => DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-onrc-firms-per-1000").Ratios[0];

    [Fact]
    public void A_region_with_both_values_gets_a_ratio_and_one_without_a_denominator_is_reported()
    {
        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Compute(FirmsPer1000,
        [
            new("onrc_firms_operating", "RO32", "2026", 260_000),
            new("onrc_firms_operating", "RO11", "2026", 50_000),
        ],
        [
            new("population_domicile", "RO32", "2026", 2_600_000),
        ], issues);

        Assert.Equal([("RO32", 100d)], result.Select(o => (o.GeoId, o.Value)));
        Assert.Contains(issues.Issues, i => i.Code == "derived.missing-denominator" && i.Message.Contains("RO11 (2026)", StringComparison.Ordinal));
    }
}
