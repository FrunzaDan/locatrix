using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

public class MaxValueRatioTests
{
    private static readonly RatioDefinition Share = new(
        new IndicatorDefinition("share", "Share", "Share of residents.", "%", Aggregation.None, 1, []),
        new RatioOperand(new InputIndicator("people", "connected")),
        new RatioOperand(new InputIndicator("population", "residents")),
        100,
        period => period,
        "Same year.",
        MaxValue: 100);

    [Fact]
    public void A_value_above_the_maximum_is_left_out_and_named()
    {
        var issues = new IssueLog();

        var result = RatioDatasetBuilder.Compute(
            Share,
            [new Observation("connected", "RO111", "2020", 101), new Observation("connected", "RO112", "2020", 100)],
            [new Observation("residents", "RO111", "2020", 100), new Observation("residents", "RO112", "2020", 100)],
            issues);

        var only = Assert.Single(result);
        Assert.Equal("RO112", only.GeoId);
        Assert.Equal(100, only.Value);
        var warning = Assert.Single(issues.Issues, i => i.Code == "derived.above-maximum");
        Assert.Contains("RO111 (2020: 101)", warning.Message, StringComparison.Ordinal);
    }
}
