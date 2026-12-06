using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// Indicator concepts (ADR-0057): the web app finds the population and area it divides by from them, so the publisher
/// allows only known concepts, one per dataset, on a count of persons or an area in km², summed and observed.
/// </summary>
public class IndicatorConceptTests
{
    private static DatasetDraft Draft(params IndicatorDefinition[] indicators) => new(
        "test", "Test", "", Categories.Demographics, [], [], TemporalResolution.Annual, "Annual", indicators, [],
        DateTimeOffset.UnixEpoch, null, []);

    private static IndicatorDefinition Count(string id, string? concept, string unit = "persons", string aggregation = Aggregation.Sum) =>
        new IndicatorDefinition(id, id, "", unit, aggregation, 0, []) with { Concept = concept };

    [Fact]
    public void Accepts_a_resident_and_a_domicile_population_and_an_area_in_one_dataset()
    {
        IndicatorChecks.ValidateConcepts(Draft(
            Count("residents", IndicatorConcept.PopulationResident),
            Count("domicile", IndicatorConcept.PopulationDomicile),
            Count("area", IndicatorConcept.AreaKm2, "km²"),
            Count("other", null)));
    }

    [Theory]
    [InlineData("population.total", "persons", Aggregation.Sum)] // unknown concept
    [InlineData(IndicatorConcept.PopulationResident, "people", Aggregation.Sum)] // not persons
    [InlineData(IndicatorConcept.PopulationResident, "persons", Aggregation.None)] // not summed
    [InlineData(IndicatorConcept.AreaKm2, "hectares", Aggregation.Sum)] // not km²
    public void Rejects_an_unknown_concept_or_one_whose_unit_or_aggregation_cannot_divide(string concept, string unit, string aggregation)
    {
        var ex = Assert.Throws<InvalidDataException>(() => IndicatorChecks.ValidateConcepts(Draft(Count("x", concept, unit, aggregation))));
        Assert.StartsWith("test/x:", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Rejects_a_modelled_population()
    {
        var modelled = Count("x", IndicatorConcept.PopulationResident) with { Kind = IndicatorKind.Modelled };
        Assert.Throws<InvalidDataException>(() => IndicatorChecks.ValidateConcepts(Draft(modelled)));
    }

    [Fact]
    public void Rejects_two_indicators_of_one_concept_in_a_dataset()
    {
        var ex = Assert.Throws<InvalidDataException>(() => IndicatorChecks.ValidateConcepts(Draft(
            Count("a", IndicatorConcept.PopulationResident), Count("b", IndicatorConcept.PopulationResident))));
        Assert.Contains("a, b", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Romania_tags_its_population_and_area_indicators()
    {
        Assert.Equal(IndicatorConcept.PopulationResident, Definition("ro-population-nuts3", "population").Concept);
        Assert.Equal(IndicatorConcept.PopulationResident, Definition("ro-population-change-nuts3", "population").Concept);
        Assert.Equal(IndicatorConcept.PopulationResident, CensusAgeBuilder.Resident.Concept);
        Assert.Equal(IndicatorConcept.AreaKm2, UatAreaBuilder.Area.Concept);
        // The census tables that repeat the resident count as their total carry no concept (one choice per count).
        Assert.All(new[] { KindSpecs.Census("ro-census-2021-activity"), KindSpecs.Census("ro-census-2021-birthplace") }, t =>
            Assert.Null(t.Indicators.Single(i => i.Id == "resident_population").Concept));
        // Every other Eurostat indicator stays without a concept.
        Assert.Equal(2, DatasetSpecs.Embedded.Of<EurostatDatasetSpec>().SelectMany(s => s.Indicators).Count(i => i.Definition.Concept is not null));
    }

    [Fact]
    public void The_pack_population_order_names_only_tagged_indicators_it_can_find_here()
    {
        // The Eurostat ones are checked here; the builders' (INS by domicile, census) above and by the place files' warning.
        var eurostat = new RomaniaPack(null!, null!, null!).PopulationIndicators.Where(r => DatasetSpecs.Embedded.Of<EurostatDatasetSpec>().Any(s => s.DatasetId == r.DatasetId));
        Assert.All(eurostat, r => Assert.StartsWith("population.", Definition(r.DatasetId, r.IndicatorId).Concept, StringComparison.Ordinal));
    }

    private static IndicatorDefinition Definition(string datasetId, string indicatorId) =>
        DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>(datasetId).Indicators.Single(i => i.Definition.Id == indicatorId).Definition;
}
