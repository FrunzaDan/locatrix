using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

/// <summary>Wave 7 ratios: local-budget spending per pupil and per inhabitant, spending shares, transfers, density.</summary>
public class BudgetAndDensityRatioTests
{
    private static readonly RatioDatasetSpec[] Wave7 =
    [
        DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-education-per-pupil"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-health-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-transfers-per-capita"),
        DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-spending-shares"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-county-council-ratios"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-population-density"),
    ];

    /// <summary>The lines of chapter 11.02 "Sume defalcate din TVA" the transfer ratios add up (their spec files).</summary>
    private static readonly string[] VatLines =
        ["vat_county_decentralised", "vat_heating_subsidy_2006", "vat_heating_systems_2006_2008", "vat_roads", "vat_equalisation", "vat_rural_infrastructure", "vat_private_education"];

    private static PublishedDataset Dataset(string id, IReadOnlyList<string> indicators, IReadOnlyList<ObservationFlag>? flags, params Observation[] observations) => new(
        new DatasetInfo(id, id, "", Categories.Economy, [], ["src-" + id], "RO", [], TemporalResolution.Annual, "", [],
            [.. indicators.Select(i => new IndicatorDefinition(i, i, "", "", Aggregation.Sum, 0, []))],
            0, observations.Length, DatasetStatus.Published, $"v-{id}", $"datasets/{id}/observations.json",
            new Provenance([$"https://example.org/{id}"], new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), "2026-11-01", "test", []),
            flags),
        observations);

    [Theory]
    [InlineData("2024", "2023")]
    [InlineData("2000", "1999")]
    [InlineData("2023-2024", null)]
    public void Pairs_a_budget_year_with_the_school_year_that_runs_until_its_august(string budgetYear, string? schoolYearLabel) =>
        Assert.Equal(schoolYearLabel, RatioPeriods.SchoolYearEndingIn(budgetYear));

    [Theory]
    [InlineData("2026", "2026")]
    [InlineData("2011", "2011")]
    [InlineData("2010", null)]
    [InlineData("1992", null)]
    public void Divides_by_todays_area_only_from_the_first_year_every_uat_has_a_population(string period, string? expected) =>
        Assert.Equal(expected, DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-population-density").Ratios[0].DenominatorPeriod(period));

    [Fact]
    public void New_ratios_have_formulas_no_direction_unique_ids_and_are_registered()
    {
        Assert.All(Wave7, spec =>
        {
            Assert.Contains(DatasetSpecs.Embedded.Files, f => f.DatasetId == spec.Id && f.Kind == RatioKind.Name);
            Assert.All(spec.Ratios, r => Assert.Null(r.Indicator.Direction));
            Assert.All(spec.Ratios, r => Assert.False(string.IsNullOrWhiteSpace(r.Indicator.Formula)));
            Assert.All(spec.Ratios, r => Assert.Equal(Aggregation.None, r.Indicator.Aggregation));
        });
        var ids = Wave7.SelectMany(s => s.Ratios).Select(r => r.Indicator.Id).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());

        // Kindergarten children and pre-university pupils together: INS's pre-university count leaves kindergartens out.
        var perPupil = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-education-per-pupil").Ratios[0];
        Assert.Equal(["pupils_preuniversity", "children_kindergarten"], perPupil.Denominator.Terms.Single().Input.Parts);
        Assert.Equal(["ro-local-budget-uat-expenditure-chapter", "ro-school-population", "ro-local-budget-uat-1999-2005"],
            new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-education-per-pupil")).InputDatasetIds);
    }

    [Fact]
    public void Sums_the_parts_a_year_lists_and_reports_a_place_that_lacks_one()
    {
        var input = new InputIndicator("ro-local-budget-uat-revenue", "state_subsidies", ["other_administration_subsidies"]);
        var issues = new IssueLog();
        var sums = RatioDatasetBuilder.Sum(input,
        [
            // 2006: no subsidies column at all, so no sum (not a sum of nothing).
            new("vat_roads", "RO_1017", "2006", 5),
            // 2012: one column ("Subvenții"); 43.02 is not listed that year, so the sum is the one column.
            new("state_subsidies", "RO_1017", "2012", 100),
            new("state_subsidies", "RO_1213", "2012", 7),
            // 2024: both lines listed; Aiud lacks 43.02, so it gets no sum.
            new("state_subsidies", "RO_1017", "2024", 1_000),
            new("other_administration_subsidies", "RO_1017", "2024", 250.5),
            new("state_subsidies", "RO_1213", "2024", 70),
        ], "Subsidies received per inhabitant", issues);

        Assert.Equal([("RO_1017", "2012", 100.0), ("RO_1213", "2012", 7.0), ("RO_1017", "2024", 1_250.5)], sums.Select(o => (o.GeoId, o.Period, o.Value)));
        var issue = Assert.Single(issues.Issues, i => i.Code == "derived.missing-part");
        Assert.Contains("RO_1213 (2024: no other_administration_subsidies)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Divides_spending_by_kindergarten_children_plus_pupils_of_the_school_year_ending_in_the_budget_year()
    {
        var output = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-education-per-pupil")).Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-local-budget-uat-expenditure-chapter"] = Dataset("ro-local-budget-uat-expenditure-chapter", ["education"], null,
                new Observation("education", "RO_1017", "2024", 60_000_000)),
            ["ro-local-budget-uat-1999-2005"] = Dataset("ro-local-budget-uat-1999-2005", ["education_2000_2005"], null,
                new Observation("education_2000_2005", "RO_1017", "2005", 9_000_000)),
            ["ro-school-population"] = Dataset("ro-school-population", ["pupils_preuniversity", "children_kindergarten"], null,
                new Observation("pupils_preuniversity", "RO_1017", "2023", 10_000),
                new Observation("children_kindergarten", "RO_1017", "2023", 2_000),
                new Observation("pupils_preuniversity", "RO_1017", "2024", 1),
                new Observation("children_kindergarten", "RO_1017", "2024", 1),
                new Observation("pupils_preuniversity", "RO_1017", "2004", 11_000),
                new Observation("children_kindergarten", "RO_1017", "2004", 1_000)),
        }, new IssueLog());

        Assert.Equal(
            [("education_spend_per_pupil", "2024", 5_000.0), ("education_spend_per_pupil_2000_2005", "2005", 750.0)],
            output.Observations.Select(o => (o.IndicatorId, o.Period, o.Value)));
    }

    [Fact]
    public void Divides_every_population_year_from_2011_by_the_one_area_snapshot()
    {
        var ratio = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-population-density").Ratios[0];
        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Compute(ratio,
        [
            new("population_domicile", "RO_1017", "2010", 70_000),
            new("population_domicile", "RO_1017", "2011", 74_000),
            new("population_domicile", "RO_1017", "2026", 75_000),
        ],
        [new("area_km2", "RO_1017", "2026", 103.5)], issues);

        Assert.Equal([("2011", 714.9758), ("2026", 724.6377)], result.Select(o => (o.Period, o.Value)));
        Assert.Contains(issues.Issues, i => i.Code == "derived.no-period" && i.Message.Contains("2010", StringComparison.Ordinal));

        Assert.Throws<InvalidDataException>(() => RatioDatasetBuilder.Compute(ratio,
            [new("population_domicile", "RO_1017", "2026", 75_000)],
            [new("area_km2", "RO_1017", "2025", 103.5), new("area_km2", "RO_1017", "2026", 103.5)], new IssueLog()));
    }

    [Fact]
    public void Shares_keep_the_national_value_and_council_per_inhabitant_ratios_leave_it_out()
    {
        var output = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-local-budget-county-council-ratios")).Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-local-budget-county-council"] = Dataset("ro-local-budget-county-council",
                ["local_budget_expenditure", "local_budget_capital_expenditure", "local_budget_eu_projects_expenditure", "local_budget_pnrr_projects_expenditure"], null,
                new Observation("local_budget_expenditure", "RO121", "2024", 400),
                new Observation("local_budget_capital_expenditure", "RO121", "2024", 100),
                new Observation("local_budget_expenditure", "RO", "2024", 1_000),
                new Observation("local_budget_capital_expenditure", "RO", "2024", 150)),
            ["ro-local-budget-county-council-expenditure-chapter"] = Dataset("ro-local-budget-county-council-expenditure-chapter", ["health"], null,
                new Observation("health", "RO121", "2024", 3_000_000),
                new Observation("health", "RO", "2024", 9_000_000)),
            ["ro-local-budget-county-council-revenue"] = Dataset("ro-local-budget-county-council-revenue",
                ["state_subsidies", "other_administration_subsidies", "vat_local_decentralised", .. VatLines], null),
            ["ro-population-nuts3"] = Dataset("ro-population-nuts3", ["population"], null,
                new Observation("population", "RO121", "2024", 300_000), new Observation("population", "RO", "2024", 19_000_000)),
            ["ro-population-uat"] = Dataset("ro-population-uat", ["population_domicile"], null,
                new Observation("population_domicile", "RO121", "2024", 320_000), new Observation("population_domicile", "RO", "2024", 21_000_000)),
        }, new IssueLog());

        Assert.Equal(
            [
                ("council_capital_expenditure_share", "RO121", 25.0), ("council_capital_expenditure_share", "RO", 15.0),
                ("council_health_spend_per_resident", "RO121", 10.0), ("council_health_spend_per_domicile", "RO121", 9.375),
            ],
            output.Observations.Select(o => (o.IndicatorId, o.GeoId, o.Value)));
    }

    [Fact]
    public void The_dwelling_stock_ratio_carries_the_census_break_with_its_series_break_property()
    {
        var code = DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-dwelling-stock").SeriesBreaks![^1].Code;
        var output = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-dwelling-stock-per-capita")).Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-dwelling-stock"] = Dataset("ro-dwelling-stock", ["dwellings_stock"],
                [new ObservationFlag(code, DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-dwelling-stock").SeriesBreaks![^1].Label, 1, SeriesBreak: true)],
                new Observation("dwellings_stock", "RO", "2020", 9_156_311),
                new Observation("dwellings_stock", "RO", "2021", 9_930_134, code)),
            ["ro-population-uat"] = Dataset("ro-population-uat", ["population_domicile"], null,
                new Observation("population_domicile", "RO", "2021", 19_201_662),
                new Observation("population_domicile", "RO", "2022", 19_053_815)),
        }, new IssueLog());

        Assert.Equal([("2020", (string?)null), ("2021", code)], output.Observations.Select(o => (o.Period, o.Flag)));
        Assert.Equal([code], output.Dataset.SeriesBreakFlags);
        Assert.Equal(DatasetSpecs.Embedded.Spec<TempoLocalitySpec>("ro-dwelling-stock").SeriesBreaks![^1].Label, output.Dataset.FlagLabels![code]);
    }
}
