using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

public class IndicatorDirectionTests
{
    private static DatasetDraft Draft(IndicatorDefinition indicator) => new(
        "test", "Test", "", Categories.Labour, [], [], TemporalResolution.Annual, "Annual", [indicator], [],
        DateTimeOffset.UnixEpoch, null, []);

    [Fact]
    public void Accepts_a_direction_on_a_rate()
    {
        var rate = new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 2, [], Direction: IndicatorDirection.LowerIsBetter);
        IndicatorChecks.Validate(Draft(rate));
    }

    [Fact]
    public void Rejects_higher_is_better_on_a_total_because_a_bigger_place_has_more()
    {
        var count = new IndicatorDefinition("count", "Count", "", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.HigherIsBetter);
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.Validate(Draft(count)));
    }

    [Fact]
    public void Accepts_lower_is_better_on_a_total_of_something_bad()
    {
        var deaths = new IndicatorDefinition("deaths", "Deaths", "", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.LowerIsBetter);
        IndicatorChecks.Validate(Draft(deaths));
    }

    [Fact]
    public void Rejects_an_unknown_direction()
    {
        var rate = new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 2, [], Direction: "up");
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.Validate(Draft(rate)));
    }

    [Fact]
    public void Every_derived_ratio_with_a_direction_is_valid()
    {
        foreach (var spec in new[] { DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-education-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-dwellings-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-tourism-intensity") })
        {
            IndicatorChecks.Validate(Draft(spec.Ratios[0].Indicator));
        }

        Assert.Equal(IndicatorDirection.HigherIsBetter, DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-dwellings-per-capita").Ratios[0].Indicator.Direction);
        Assert.Null(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-tourism-intensity").Ratios[0].Indicator.Direction);
    }
}
