using System.Text.Json;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Derived;

public class DerivedDatasetTests
{
    private static RatioDefinition PerThousand => DerivedDatasets.EducationPerCapita.Ratios[0];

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
        Assert.Equal(expected, DerivedDatasets.SchoolYearPopulationPeriod(schoolYear));

    [Theory]
    [InlineData("2024", "2024")]
    [InlineData("2025-2026", null)]
    [InlineData("2024-06", null)]
    public void Pairs_a_yearly_flow_with_the_population_on_1_january_of_the_same_year(string period, string? expected) =>
        Assert.Equal(expected, DerivedDatasets.SameYear(period));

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
        var builder = new RatioDatasetBuilder(DerivedDatasets.EducationPerCapita);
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
    public void Fails_when_an_input_dataset_is_not_published()
    {
        var builder = new RatioDatasetBuilder(DerivedDatasets.EducationPerCapita);
        var error = Assert.Throws<InvalidDataException>(() => builder.Build(new Dictionary<string, PublishedDataset>
        {
            ["ro-school-network"] = Dataset("ro-school-network", DatasetStatus.Published, [],
                new Observation("education_units", "RO", "2025-2026", 1)),
        }, new IssueLog()));
        Assert.Contains("ro-population-uat", error.Message);
    }

    [Fact]
    public void Reads_published_observations_and_rejects_another_column_layout()
    {
        using var doc = JsonDocument.Parse("""{"columns":["indicator","geo","period","value"],"rows":[["population","RO","2024",19.5]]}""");
        Assert.Equal(new Observation("population", "RO", "2024", 19.5), Assert.Single(ArtifactPublisher.ParseObservations(doc.RootElement)));

        using var other = JsonDocument.Parse("""{"columns":["geo","indicator","period","value"],"rows":[]}""");
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ParseObservations(other.RootElement));
    }
}
