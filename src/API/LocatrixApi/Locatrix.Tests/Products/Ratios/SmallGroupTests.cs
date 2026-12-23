using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

/// <summary>
/// Small groups (ADR-0103): a ratio over fewer than 20 people or firms keeps its value and gets a flag, a rare event is
/// flagged at every size at the levels its spec names, and a spec that names counts names two plain ones of the same year.
/// </summary>
public class SmallGroupTests
{
    private static RatioDefinition Real(string dataset, string indicator) =>
        DatasetSpecs.Embedded.Spec<RatioDatasetSpec>(dataset).Ratios.Single(r => r.Indicator.Id == indicator);

    [Fact]
    public void A_ratio_over_fewer_than_twenty_firms_keeps_its_value_and_is_flagged()
    {
        var ratio = Real("ro-onrc-sole-trader-share", "sole_trader_share");
        var (count, of) = (ratio.Numerator.Terms[0].Input.IndicatorId, ratio.Denominator.Terms[0].Input.IndicatorId);
        var issues = new IssueLog();

        var result = RatioDatasetBuilder.Compute(ratio,
            [new(count, "RO_1", "2025", 10), new(count, "RO_2", "2025", 10)],
            [new(of, "RO_1", "2025", 19), new(of, "RO_2", "2025", 20)], issues);

        Assert.Equal([("RO_1", SmallGroups.Flag), ("RO_2", null)], result.Select(o => (o.GeoId, o.Flag)));
        Assert.Equal(50, result[1].Value);
        var issue = Assert.Single(issues.Issues, i => i.Code == "derived.small-group");
        Assert.Equal(IssueSeverity.Info, issue.Severity);
        Assert.Contains("1 values rest on fewer than 20", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Infant_deaths_are_never_ranked_among_localities_but_are_among_counties()
    {
        var ratio = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-infant-mortality-uat").Ratios[0];
        var (count, of) = (ratio.Numerator.Terms[0].Input.IndicatorId, ratio.Denominator.Terms[0].Input.IndicatorId);

        var result = RatioDatasetBuilder.Compute(ratio,
            [new(count, "RO_1", "2025", 2), new(count, "RO121", "2025", 20)],
            [new(of, "RO_1", "2025", 400), new(of, "RO121", "2025", 4000)], new IssueLog(),
            id => id == "RO121" ? GeoLevels.Nuts3 : GeoLevels.Lau);

        Assert.Equal([("RO_1", SmallGroups.Flag), ("RO121", null)], result.Select(o => (o.GeoId, o.Flag)));
        Assert.Equal(["lau"], ratio.SmallGroup!.UnrankedAt);
        Assert.Equal("live births", ratio.Indicator.Counts!.Unit);
        Assert.Equal(1000, ratio.Indicator.Counts.Scale);
    }

    [Fact]
    public void Counts_name_two_published_indicators_and_the_scale_of_the_share()
    {
        // Every committed "3 of 11": the exam shares, and the ratios whose spec says so.
        var exams = ExamResultsBuilder.NationalEvaluationSpec.Indicators
            .Single(i => i.Definition.Id == "en_share_average_5").Definition.Counts!;
        Assert.Equal(new CountRef(exams.Of.Dataset, "en_candidates_present"), exams.Of);
        Assert.Equal(new CountRef(exams.Of.Dataset, "en_candidates_average_5"), exams.Count);
        Assert.Equal(100, exams.Scale);

        var ratios = DatasetSpecs.Embedded.Of<RatioDatasetSpec>().SelectMany(s => s.Ratios).Where(r => r.Indicator.Counts is not null).ToList();
        Assert.NotEmpty(ratios);
        Assert.All(ratios, r => Assert.Equal(r.Scale, r.Indicator.Counts!.Scale));
        Assert.All(ratios, r => Assert.Equal(r.Numerator.Terms[0].Input.DatasetId, r.Indicator.Counts!.Count.Dataset));
    }

    [Theory]
    [InlineData("""{ "counts": true }""", "next-year", null, "needs one numerator, one denominator and the period rule 'same-year'")]
    [InlineData("""{}""", "same-year", """["p"]""", "give 'smallGroup' or 'carriedFlags', not both")]
    [InlineData("""{ "unrankedAt": ["lau"] }""", "same-year", null, "needs a 'label' that says why")]
    public void A_spec_that_cannot_be_written_as_counts_or_carries_two_flags_fails(string small, string period, string? carried, string problem)
    {
        var node = JsonNode.Parse(RatioInputCheckTests.Ratio)!.AsObject();
        var ratio = node["ratios"]![0]!;
        ratio["smallGroup"] = JsonNode.Parse(small);
        ratio["period"] = period;
        if (carried is not null)
        {
            ratio["carriedFlags"] = JsonNode.Parse(carried);
        }

        var error = Assert.ThrowsAny<Exception>(() => DatasetSpecLoader.Load([(RatioInputCheckTests.RatioPath, node.ToJsonString())], ["ro"]));
        Assert.Contains(problem, error.Message, StringComparison.Ordinal);
    }
}
