using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Sources.Ckan;

public class CountySeriesDerivedTests
{
    [Fact]
    public void Electric_car_share_is_higher_is_better_and_the_hybrid_share_has_no_direction()
    {
        var ratios = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-registered-vehicles-ratios").Ratios.ToDictionary(r => r.Indicator.Id);

        Assert.Equal(IndicatorDirection.HigherIsBetter, ratios["electric_car_share"].Indicator.Direction);
        Assert.Contains("2023/851", ratios["electric_car_share"].PeriodRule, StringComparison.Ordinal);
        Assert.Null(ratios["hybrid_car_share"].Indicator.Direction);
        Assert.Null(ratios["passenger_cars_per_1000"].Indicator.Direction);
    }

    [Fact]
    public void Each_per_capita_indicator_exists_per_resident_and_per_inhabitant_by_domicile()
    {
        foreach (var (spec, resident) in new[]
                 {
                     (DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-registered-vehicles-ratios"), "passenger_cars_per_1000"),
                     (DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-ms-hospital-beds-per-1000"), "hospital_beds_per_1000"),
                     (DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-cnas-outpatient-doctors-per-10k"), "outpatient_doctors_per_10000"),
                     (DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-cnas-family-doctors-per-10k"), "family_doctors_per_10000"),
                 })
        {
            var byId = spec.Ratios.ToDictionary(r => r.Indicator.Id);
            Assert.Equal("population", byId[resident].Denominator.Terms.Single().Input.IndicatorId);
            Assert.Equal("population_domicile", byId[resident + "_domicile"].Denominator.Terms.Single().Input.IndicatorId);
            Assert.Contains("by domicile", byId[resident + "_domicile"].Indicator.Name, StringComparison.Ordinal);
            Assert.Contains("residents", byId[resident].Indicator.Name, StringComparison.Ordinal);
        }

        // A 2026 quarter gets the domicile population of 2026; a stock on 31 December 2025 that of 1 January 2026.
        Assert.Equal("2026", RatioPeriods.YearOfQuarter("2026-Q2"));
        Assert.Equal("2026", RatioPeriods.NextYear("2025"));
    }
}
