using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Publishing;

public class IndicatorDirectionTests
{
    private static DatasetDraft Draft(IndicatorDefinition indicator) => new(
        "test", "Test", "", Categories.Labour, [], [], TemporalResolution.Annual, "Annual", [indicator], [],
        DateTimeOffset.UnixEpoch, null, []);

    [Fact]
    public void Accepts_a_direction_on_a_rate()
    {
        var rate = new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 2, [], Direction: IndicatorDirection.LowerIsBetter);
        ArtifactPublisher.ValidateIndicators(Draft(rate));
    }

    [Fact]
    public void Rejects_a_direction_on_a_count_because_it_would_compare_a_place_with_the_national_total()
    {
        var count = new IndicatorDefinition("count", "Count", "", "persons", Aggregation.Sum, 0, [], Direction: IndicatorDirection.HigherIsBetter);
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateIndicators(Draft(count)));
    }

    [Fact]
    public void Rejects_an_unknown_direction()
    {
        var rate = new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 2, [], Direction: "up");
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateIndicators(Draft(rate)));
    }

    [Fact]
    public void Every_derived_ratio_with_a_direction_is_valid()
    {
        foreach (var spec in new[] { DerivedDatasets.EducationPerCapita, DerivedDatasets.DwellingsPerCapita, DerivedDatasets.TourismIntensity })
        {
            ArtifactPublisher.ValidateIndicators(Draft(spec.Ratios[0].Indicator));
        }

        Assert.Equal(IndicatorDirection.HigherIsBetter, DerivedDatasets.DwellingsPerCapita.Ratios[0].Indicator.Direction);
        Assert.Null(DerivedDatasets.TourismIntensity.Ratios[0].Indicator.Direction);
    }
}
