using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

public class DerivedDatasetTests
{
    private static RatioDefinition PerThousand => DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-education-per-capita").Ratios[0];

    private static PublishedDataset Dataset(string id, string status, string[] sources, params Observation[] observations) => new(
        new DatasetInfo(id, id, "", Categories.Education, [], sources, "RO", [], TemporalResolution.Annual, "", [],
            [new IndicatorDefinition(observations[0].IndicatorId, observations[0].IndicatorId, "", "", Aggregation.Sum, 0, [])],
            0, observations.Length, status, $"v-{id}", $"datasets/{id}/observations.json",
            new Provenance([$"https://example.org/{id}"], new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), "2026-11-01", "test", [])),
        observations);

    [Theory]
    [InlineData("2025-2026", "2026")]
    [InlineData("2019-2020", "2020")]
    [InlineData("2025-2027", null)]
    [InlineData("2026", null)]
    public void Pairs_a_school_year_with_the_population_on_1_january_inside_it(string schoolYear, string? expected) =>
        Assert.Equal(expected, RatioPeriods.SchoolYearPopulationPeriod(schoolYear));

    [Theory]
    [InlineData("2024", "2024")]
    [InlineData("2025-2026", null)]
    [InlineData("2024-06", null)]
    public void Pairs_a_yearly_flow_with_the_population_on_1_january_of_the_same_year(string period, string? expected) =>
        Assert.Equal(expected, RatioPeriods.SameYear(period));

    [Theory]
    [InlineData("2015", "2015")]
    [InlineData("1992", "1992")]
    [InlineData("1991", null)]
    [InlineData("1990", null)]
    public void Pairs_a_year_with_the_population_only_where_ro_population_uat_has_it(string period, string? expected) =>
        Assert.Equal(expected, RatioPeriods.Resolve("same-year", TempoUatPopulationBuilder.FirstYear)(period));

    [Theory]
    [InlineData("2024", "2025")]
    [InlineData("2025", "2026")]
    [InlineData("2025-2026", null)]
    [InlineData("2024-06", null)]
    public void Pairs_a_year_end_stock_with_the_population_on_the_next_1_january(string period, string? expected) =>
        Assert.Equal(expected, RatioPeriods.NextYear(period));

    [Fact]
    public void Every_derived_dataset_has_unique_ids_and_no_direction_on_its_new_wave_2_ratios()
    {
        var ids = DatasetSpecs.Embedded.Of<RatioDatasetSpec>().Select(b => b.Id).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());

        // Where staff work, births, stock and occupancy have no clear-cut better side (ADR-0015): no colour verdict.
        foreach (var spec in new[] { DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-dwelling-stock-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-vital-rates-uat"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-medical-staff-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-census-housing-ratios") })
        {
            // Deaths are bad in themselves (ADR-0097): the one direction here.
            Assert.All(spec.Ratios, r => Assert.Equal(r.Indicator.Id == "deaths_per_1000" ? IndicatorDirection.LowerIsBetter : null, r.Indicator.Direction));
            Assert.All(spec.Ratios, r => Assert.False(string.IsNullOrWhiteSpace(r.Indicator.Formula)));
        }
    }

    [Fact]
    public void Wave_3_health_and_network_ratios_have_formulas_no_direction_and_published_inputs()
    {
        // Beds and units are counted where they are, and a longer sewer network relative to the water network is not
        // by itself better service (ADR-0015): no colour verdict.
        foreach (var spec in new[] { DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-hospital-beds-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-health-units-per-capita"), DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-water-sewer-network-ratios") })
        {
            Assert.All(spec.Ratios, r => Assert.Null(r.Indicator.Direction));
            Assert.All(spec.Ratios, r => Assert.False(string.IsNullOrWhiteSpace(r.Indicator.Formula)));
            Assert.Contains(DatasetSpecs.Embedded.Files, f => f.DatasetId == spec.Id && f.Kind == RatioKind.Name);
        }

        Assert.Equal(["ro-water-network-uat", "ro-population-uat", "ro-sewer-network-uat"], new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-water-sewer-network-ratios")).InputDatasetIds);
        Assert.Equal(2, DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-hospital-beds-per-capita").Ratios.Count);
    }

    [Theory]
    [InlineData("2024", "2024-2025")]
    [InlineData("2020", "2020-2021")]
    [InlineData("2024-2025", null)]
    [InlineData("2024-Q1", null)]
    public void Pairs_an_ins_school_year_label_with_the_school_year_it_names(string period, string? expected) =>
        Assert.Equal(expected, RatioPeriods.InsSchoolYearLabel(period));

    [Fact]
    public void Divides_county_pupils_by_the_ministrys_teachers_of_the_school_year_and_skips_the_uats()
    {
        // SCL103D (kindergarten + pre-university, summed) and ro-teachers-by-grade as published on 2026-12-04.
        var ratio = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-pupils-per-teacher-county").Ratios.Single();
        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Compute(ratio,
        [
            new("pupils_preuniversity", "RO113", "2024", 85_170 + 21_537),
            new("pupils_preuniversity", "RO", "2024", 2_368_057 + 513_653),
            new("pupils_preuniversity", "RO321", "2025", 248_411 + 47_698),
            new("pupils_preuniversity", "RO_1017", "2024", 11_195 + 2_251), // a UAT: no teachers, neither computed nor reported
            new("pupils_preuniversity", "RO113", "2019", 100_000), // before fromYear
        ],
        [
            new("teachers", "RO113", "2024-2025", 8_037),
            new("teachers", "RO", "2024-2025", 209_540),
            new("teachers", "RO321", "2025-2026", 17_619),
        ], issues);

        Assert.Equal([("RO113", "2024", 13.277), ("RO", "2024", 13.7526), ("RO321", "2025", 16.8062)], result.Select(o => (o.GeoId, o.Period, o.Value)));
        Assert.DoesNotContain(issues.Issues, i => i.Code == "derived.missing-denominator");
        Assert.Null(ratio.Indicator.Direction);
    }

    [Fact]
    public void Divides_per_place_and_reports_missing_and_zero_denominators_instead_of_filling_them()
    {
        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Compute(PerThousand,
        [
            new("education_units", "RO_1017", "2025-2026", 30),
            new("education_units", "RO_1213", "2025-2026", 5),
            new("education_units", "RO_1222", "2025-2026", 2),
            new("education_units", "RO_9999", "2025-2026", 1),
        ],
        [
            new("population_domicile", "RO_1017", "2026", 75_000),
            new("population_domicile", "RO_1017", "2025", 1), // other years are ignored
            new("population_domicile", "RO_1213", "2026", 3_000),
            new("population_domicile", "RO_1222", "2026", 0),
        ], issues);

        Assert.Equal(
            [("RO_1017", 0.4), ("RO_1213", 1.6667)],
            result.Select(o => (o.GeoId, o.Value)));
        Assert.All(result, o => Assert.Equal("2025-2026", o.Period));
        Assert.Contains(issues.Issues, i => i.Code == "derived.missing-denominator" && i.Message.Contains("RO_9999 (2026)"));
        Assert.Contains(issues.Issues, i => i.Code == "derived.zero-denominator" && i.Message.Contains("RO_1222"));
    }

    [Fact]
    public void Publishes_formula_inputs_and_sources_and_warns_about_a_stale_input()
    {
        var builder = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-education-per-capita"));
        var issues = new IssueLog();
        var output = builder.Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-school-network"] = Dataset("ro-school-network", DatasetStatus.Published, ["edu-school-network", "ins-siruta"],
                new Observation("education_units", "RO", "2025-2026", 17_000)),
            ["ro-population-uat"] = Dataset("ro-population-uat", DatasetStatus.Stale, ["ins-tempo", "ins-siruta"],
                new Observation("population_domicile", "RO", "2026", 20_000_000)),
        }, issues);

        Assert.Equal(0.85, Assert.Single(output.Observations).Value);
        Assert.Equal(["edu-school-network", "ins-siruta", "ins-tempo"], output.Dataset.SourceIds);
        var indicator = Assert.Single(output.Dataset.Indicators);
        Assert.Equal(Aggregation.None, indicator.Aggregation);
        Assert.False(string.IsNullOrEmpty(indicator.Formula));
        Assert.Contains(output.Dataset.Notes, n => n.Contains("ro-population-uat (version v-ro-population-uat)"));
        Assert.Contains(issues.Issues, i => i.Severity == IssueSeverity.Warning && i.Code == "derived.input-stale");
    }

    [Fact]
    public void Carries_only_the_flags_a_ratio_names_and_reports_the_others()
    {
        // A ratio without CarriedFlags (education per 1,000) keeps no input flag, but says so in the build report.
        var issues = new IssueLog();
        var schools = Dataset("ro-school-network", DatasetStatus.Published, [], new Observation("education_units", "RO", "2025-2026", 17_000, "p"));
        var output = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-education-per-capita")).Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-school-network"] = schools with { Info = schools.Info with { Flags = [new ObservationFlag("p", "provisional", 1)] } },
            ["ro-population-uat"] = Dataset("ro-population-uat", DatasetStatus.Published, [], new Observation("population_domicile", "RO", "2026", 20_000_000)),
        }, issues);

        Assert.Null(Assert.Single(output.Observations).Flag);
        Assert.Empty(output.Dataset.FlagLabels!);
        var issue = Assert.Single(issues.Issues, i => i.Code == "derived.flags-not-carried");
        Assert.Equal(IssueSeverity.Info, issue.Severity);
        Assert.Contains("'p' (1)", issue.Message, StringComparison.Ordinal);

        // A ratio that names a code carries it per value, and only where the numerator has it.
        var carrying = PerThousand with { CarriedFlags = ["unmapped"] };
        var result = RatioDatasetBuilder.Compute(carrying,
            [new("education_units", "RO_1017", "2025-2026", 0, "unmapped"), new("education_units", "RO_1213", "2025-2026", 5, "p")],
            [new("population_domicile", "RO_1017", "2026", 74_137), new("population_domicile", "RO_1213", "2026", 3_000)], new IssueLog());
        Assert.Equal([("RO_1017", 0.0, "unmapped"), ("RO_1213", 1.6667, null)], result.Select(o => (o.GeoId, o.Value, o.Flag)));
    }

    [Fact]
    public void Fails_when_an_input_dataset_is_not_published()
    {
        var builder = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-education-per-capita"));
        var error = Assert.Throws<InvalidDataException>(() => builder.Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-school-network"] = Dataset("ro-school-network", DatasetStatus.Published, [],
                new Observation("education_units", "RO", "2025-2026", 1)),
        }, new IssueLog()));
        Assert.Contains("ro-population-uat", error.Message);
    }

    [Fact]
    public void Reads_published_observations_and_rejects_the_layout_of_rows()
    {
        var read = new List<Observation>();
        ObservationDecoder.ReadObservations("""{"schemaVersion":5,"indicators":["population"],"places":["RO"],"periods":["2024"],"series":[{"indicator":0,"period":0,"values":[19.5]}]}"""u8.ToArray(), "x.json", read);
        Assert.Equal(new Observation("population", "RO", "2024", 19.5), Assert.Single(read));

        Assert.Throws<InvalidDataException>(() => ObservationDecoder.ReadObservations(
            """{"schemaVersion":5,"columns":["indicator","geo","period","value"],"rows":[]}"""u8.ToArray(), "x.json", read));
    }
}
