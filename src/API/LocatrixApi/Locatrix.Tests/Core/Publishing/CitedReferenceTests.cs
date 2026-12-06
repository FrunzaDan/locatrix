using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>Cited targets and limits (ADR-0057): the publisher's rules and the references the spec files set.</summary>
public class CitedReferenceTests
{
    private const string Url = "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021DC0102";

    private static DatasetDraft Draft(IndicatorDefinition indicator) => new(
        "test", "Test", "", Categories.Labour, [], [], TemporalResolution.Annual, "Annual", [indicator], [],
        DateTimeOffset.UnixEpoch, null, []);

    private static IndicatorDefinition Rate(CitedReference reference, string unit = "%", string? direction = IndicatorDirection.HigherIsBetter, string aggregation = Aggregation.None) =>
        new("rate", "Rate", "", unit, aggregation, 1, [], Direction: direction) { Reference = reference };

    private static CitedReference Target(double value = 78, string url = Url, int? inForceFrom = 2030) =>
        new(value, "EU-wide 2030 target", "COM(2021) 102", url, inForceFrom);

    [Fact]
    public void Accepts_a_target_in_the_indicators_unit_with_a_year_in_force()
    {
        IndicatorChecks.Validate(Draft(Rate(Target())));
        IndicatorChecks.Validate(Draft(Rate(Target(3, inForceFrom: null), unit: "% of GDP")));
        IndicatorChecks.Validate(Draft(Rate(Target(250), unit: "EUR per inhabitant")));
    }

    [Theory]
    [InlineData(null, Aggregation.None)]
    [InlineData(IndicatorDirection.HigherIsBetter, Aggregation.Sum)]
    public void Refuses_a_target_without_a_direction_or_on_a_total(string? direction, string aggregation)
    {
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.Validate(Draft(Rate(Target(), direction: direction, aggregation: aggregation))));
    }

    [Theory]
    [InlineData("http://eur-lex.europa.eu/eli/reco/2021/2122/oj")]
    [InlineData("https://")]
    [InlineData("eur-lex.europa.eu/eli/reco/2021/2122/oj")]
    public void Refuses_a_url_that_is_not_absolute_https(string url)
    {
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.Validate(Draft(Rate(Target(url: url)))));
    }

    [Theory]
    [InlineData(780, "%")]
    [InlineData(-1, "percent")]
    [InlineData(300, "% of GDP")]
    public void Refuses_a_percentage_target_outside_0_to_100(double value, string unit)
    {
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.Validate(Draft(Rate(Target(value), unit: unit))));
    }

    [Theory]
    [InlineData(30)]
    [InlineData(20300)]
    public void Refuses_a_year_in_force_that_is_not_a_calendar_year(int year)
    {
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.Validate(Draft(Rate(Target(inForceFrom: year)))));
    }

    [Theory]
    [InlineData("ro-employment-rate-nuts2", "employment_rate_y20_64", 78, 2030)]
    [InlineData("ro-neet-nuts2", "neet_rate_y15_29", 9, 2030)]
    [InlineData("ro-early-leavers-nuts2", "early_leavers", 9, 2030)]
    [InlineData("ro-educational-attainment-nuts2", "attainment_ed5_8_y25_34", 45, 2030)]
    [InlineData("ro-rd-expenditure-nuts2", "rd_total_share_of_gdp", 3, null)]
    public void The_spec_files_set_the_cited_targets_whose_definition_matches(string datasetId, string indicatorId, double value, int? inForceFrom)
    {
        var spec = DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>(datasetId);
        var indicator = spec.Indicators.Single(i => i.Definition.Id == indicatorId).Definition;
        var reference = Assert.IsType<CitedReference>(indicator.Reference);
        Assert.Equal(value, reference.Value);
        Assert.Equal(inForceFrom, reference.InForceFrom);
        Assert.StartsWith("EU-wide", reference.Label, StringComparison.Ordinal);
        IndicatorChecks.ValidateReference(datasetId, indicator);
    }

    [Fact]
    public void Only_the_matching_breakdown_carries_a_target()
    {
        // A target for everyone aged 20–64 (or 25–34, or 15–29) is not one for men, women or other ages (ADR-0057).
        var withReference = DatasetSpecs.Embedded.Of<EurostatDatasetSpec>()
            .SelectMany(s => s.Indicators.Where(i => i.Definition.Reference is not null).Select(i => $"{s.DatasetId}/{i.Definition.Id}"))
            .Order(StringComparer.Ordinal);
        Assert.Equal(
            [
                "ro-early-leavers-nuts2/early_leavers",
                "ro-educational-attainment-nuts2/attainment_ed5_8_y25_34",
                "ro-employment-rate-nuts2/employment_rate_y20_64",
                "ro-neet-nuts2/neet_rate_y15_29",
                "ro-rd-expenditure-nuts2/rd_total_share_of_gdp",
            ],
            withReference);
        Assert.DoesNotContain(DatasetSpecs.Embedded.Of<TempoLocalitySpec>().SelectMany(s => s.Indicators), i => i.Definition.Reference is not null);
        Assert.DoesNotContain(DatasetSpecs.Embedded.Of<RatioDatasetSpec>().SelectMany(s => s.Ratios), r => r.Indicator.Reference is not null);
    }
}
