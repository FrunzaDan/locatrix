using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

public class TempoCountyWithheldTests
{
    [Fact]
    public void Withheld_places_lose_their_values_of_that_year_only_and_are_named()
    {
        var issues = new IssueLog();

        var result = TempoCountyBuilder.Withhold(
            [new Observation("families", "RO221", "2025", 1874), new Observation("families", "RO221", "2024", 3987), new Observation("families", "RO224", "2025", 8868)],
            [new TempoWithheld(["RO221"], 2025, "Looks swapped.")], issues);

        Assert.Equal([("RO221", "2024"), ("RO224", "2025")], result.Select(o => (o.GeoId, o.Period)));
        Assert.Contains("families RO221 2025 1874", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_span_of_years_is_withheld_from_its_first_to_its_last()
    {
        var issues = new IssueLog();

        var result = TempoCountyBuilder.Withhold(
            [new("life", "RO415", "2010", 75), new("life", "RO415", "2011", 76), new("life", "RO415", "2025", 82), new("life", "RO415", "2026", 77)], [new TempoWithheld(["RO415"], 2011, "Too few deaths.", 2025)], issues);

        Assert.Equal([75, 77], result.Select(o => o.Value));
        Assert.StartsWith("2 values left out", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Only_the_indicators_named_are_withheld()
    {
        var result = TempoCountyBuilder.Withhold(
            [new("gas_supplied", "RO225", "2022", 29310), new("gas_supplied_household", "RO225", "2022", 2842)],
            [new TempoWithheld(["RO225"], 2022, "The town is missing.", Indicators: ["gas_supplied_household"])], new IssueLog());

        Assert.Equal("gas_supplied", Assert.Single(result).IndicatorId);
    }

    [Fact]
    public void A_yield_has_no_value_where_nothing_was_sown()
    {
        // AGR108A and AGR110A, 2024: soybeans in Bucharest (0 ha) and Ilfov (6 ha, 0 kg/ha), as INS gives them.
        TempoIndicator Indicator(string id, string? perUnitOf = null) =>
            new("AGR110A", id, new IndicatorDefinition(id, id, "", "", perUnitOf is null ? Aggregation.Sum : Aggregation.None, 0, []), PerUnitOf: perUnitOf);
        var issues = new IssueLog();

        var result = TempoCountyBuilder.WithoutUnits(
            [new("area", "RO321", "2024", 0), new("yield", "RO321", "2024", 0), new("area", "RO322", "2024", 6), new("yield", "RO322", "2024", 0)],
            [Indicator("area"), Indicator("yield", "area")], issues);

        Assert.Equal([("area", "RO321"), ("area", "RO322"), ("yield", "RO322")], result.Select(o => (o.IndicatorId, o.GeoId)));
        Assert.Contains("yield RO321 2024", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_figures_known_to_be_wrong_are_declared_with_the_sums_they_enter()
    {
        static IEnumerable<string> Of(IReadOnlyList<TempoWithheld>? withheld) => (withheld ?? []).Select(w => $"{string.Join("+", w.Places)} {w.Year}-{w.ToYear ?? w.Year} {string.Join("+", w.Indicators ?? [])}".Trim());
        var specs = DatasetSpecs.Embedded;

        Assert.Equal(["RO11 2025-2025"], Of(specs.Spec<TempoCountySpec>("ro-domestic-violence-victims-county").Withheld));
        Assert.Equal(["RO122+RO221+RO12+RO22 2024-2024", "RO422+RO312+RO42+RO31 2021-2022"], Of(specs.Spec<TempoCountySpec>("ro-emergency-interventions-county").Withheld));
        Assert.Equal(["RO225 2022-2025 gas_supplied_household"], Of(specs.Spec<TempoLocalitySpec>("ro-natural-gas-uat").Withheld));
        Assert.All(specs.Spec<TempoCountySpec>("ro-crops-county").Indicators.Where(i => i.Definition.Id.StartsWith("crop_yield_", StringComparison.Ordinal)),
            i => Assert.Equal(i.Definition.Id.Replace("yield", "area", StringComparison.Ordinal), i.PerUnitOf));
    }
}
