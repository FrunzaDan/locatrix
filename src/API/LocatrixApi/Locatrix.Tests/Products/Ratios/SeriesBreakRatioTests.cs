using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

/// <summary>
/// A break in the series of an input passes to the computed values by itself (ADR-0106), from the numerator and the
/// denominator, and shares the value's one flag with a small group or a carried flag without hiding it.
/// </summary>
public class SeriesBreakRatioTests
{
    private const string AccidentsLabel = "break in series: INS counts light accidents from 2005 (serious ones only before)";

    private static readonly HashSet<string> Breaks = ["b", "definition_changed"];

    private static RatioDefinition Accidents => DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-safety-rates").Ratios.Single(r => r.Indicator.Id == "road_accidents_injury_per_100k");

    private static PublishedDataset Input(string id, IReadOnlyList<ObservationFlag> flags, params Observation[] observations) => new(
        new DatasetInfo(id, id, "", Categories.Safety, [], ["ins-tempo"], "RO", [], TemporalResolution.Annual, "", [],
            [.. observations.Select(o => o.IndicatorId).Distinct().Select(i => new IndicatorDefinition(i, i, "", "", Aggregation.Sum, 0, []))],
            0, observations.Length, DatasetStatus.Published, "v1", $"datasets/{id}/observations.json",
            new Provenance(["https://example.org"], new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), null, "test", []), flags),
        observations);

    [Fact]
    public void Road_accidents_per_resident_carry_the_break_of_the_count_and_the_break_of_the_population()
    {
        // The country's and Cluj's counts and populations as published on 2026-12-21; IGSU's interventions have no break.
        PublishedDataset[] inputs =
        [
            Input("ro-road-accidents-county", [new("definition_changed", AccidentsLabel, 51, SeriesBreak: true)],
                new("road_accidents_injury", "RO", "2004", 7337), new("road_accidents_injury", "RO", "2005", 19820, "definition_changed"), new("road_accidents_injury", "RO", "2025", 28240),
                new("road_accidents_injury", "RO113", "2011", 800), new("road_accidents_injury", "RO113", "2012", 820)),
            Input("ro-population-change-nuts3", [new("b", "break in time series", 51, SeriesBreak: true), new("e", "estimated", 257)],
                new("population", "RO", "2004", 21_521_142), new("population", "RO", "2005", 21_382_354), new("population", "RO", "2025", 19_043_151, "e"),
                new("population", "RO113", "2011", 690_000), new("population", "RO113", "2012", 689_500, "b")),
            Input("ro-emergency-interventions-county", [], new("igsu_interventions", "RO113", "2012", 9000), new("igsu_fire_interventions", "RO113", "2012", 900), new("igsu_smurd_interventions", "RO113", "2012", 7000)),
        ];
        var issues = new IssueLog();

        var output = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-safety-rates")).Build(inputs.ToDictionary(i => i.Info.Id), issues);

        var accidents = output.Observations.Where(o => o.IndicatorId == "road_accidents_injury_per_100k").ToList();
        Assert.Equal([("RO", "2004", null), ("RO", "2005", "definition_changed"), ("RO", "2025", null), ("RO113", "2011", null), ("RO113", "2012", "b")],
            accidents.Select(o => (o.GeoId, o.Period, o.Flag)));
        Assert.Equal((34.0921, 92.6933), (accidents[0].Value, accidents[1].Value));
        Assert.All(output.Observations.Where(o => o.IndicatorId != "road_accidents_injury_per_100k"), o => Assert.Equal("b", o.Flag));

        var described = ObservationFlags.Describe(output.Observations, output.Dataset.FlagLabels, issues, output.Dataset.SeriesBreakFlags, output.Dataset.CoverageGapFlags, output.Dataset.SmallGroupFlags);
        Assert.Equal([new("b", "break in time series", 4, SeriesBreak: true), new ObservationFlag("definition_changed", AccidentsLabel, 1, SeriesBreak: true)], described);
        Assert.Contains($"When the method changes in a series used in the calculation, the computed values are marked too: 'definition_changed' ({AccidentsLabel}).", output.Dataset.Notes);

        // The estimate stays behind, and the report says so; the breaks are not in that list.
        var left = Assert.Single(issues.Issues, i => i.Code == "derived.flags-not-carried" && i.Message.StartsWith("Road accidents", StringComparison.Ordinal));
        Assert.Contains("the flags 'e' (257) of input ro-population-change-nuts3", left.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_break_and_a_small_group_on_one_value_are_both_said()
    {
        var ratio = Accidents with { SmallGroup = new RatioSmallGroup([]) };
        var result = RatioDatasetBuilder.Compute(ratio,
            [new("road_accidents_injury", "A", "2005", 5, "definition_changed"), new("road_accidents_injury", "B", "2005", 5, "definition_changed"), new("road_accidents_injury", "C", "2005", 5, "definition_changed")],
            [new("population", "A", "2005", 12), new("population", "B", "2005", 40), new("population", "C", "2005", 40, "b")], new IssueLog(), null, Breaks);

        Assert.Equal(["definition_changed+small_group", "definition_changed", "definition_changed+b"], result.Select(o => o.Flag));

        var inputs = new[] { Input("counts", [new("definition_changed", "break in series: x", 1, SeriesBreak: true)]).Info, Input("people", [new("b", "break in time series", 1, SeriesBreak: true)]).Info };
        Assert.Equal(new ObservationFlag(result[0].Flag!, "break in series: x, " + SmallGroups.Label, 0, SeriesBreak: true, SmallGroup: true),
            RatioFlags.Describe(result[0].Flag!, inputs, SmallGroups.Label));
        Assert.Equal("break in series: x, break in time series", RatioFlags.Describe(result[2].Flag!, inputs, SmallGroups.Label).Label);
    }

    [Fact]
    public void A_break_keeps_a_carried_flag_and_a_coverage_gap_visible()
    {
        var ratio = Accidents with { CarriedFlags = ["unmapped"] };
        var result = RatioDatasetBuilder.Compute(ratio,
            [new("road_accidents_injury", "A", "2012", 0, "unmapped"), new("road_accidents_injury", "B", "2012", 3, "p")],
            [new("population", "A", "2012", 1000, "b"), new("population", "B", "2012", 1000, "e")], new IssueLog(), null, Breaks);

        Assert.Equal(["b+unmapped", null], result.Select(o => o.Flag));
        var info = Input("x", [new("b", "break in time series", 1, SeriesBreak: true), new("unmapped", "none mapped", 1, CoverageGap: true)]).Info;
        var flag = RatioFlags.Describe("b+unmapped", [info], SmallGroups.Label);
        Assert.Equal((true, true, null, "break in time series, none mapped"), (flag.SeriesBreak, flag.CoverageGap, flag.SmallGroup, flag.Label));
    }

    [Fact]
    public void A_denominators_break_falls_on_the_first_value_divided_by_it_and_a_snapshots_nowhere()
    {
        var quarterly = Accidents with { DenominatorPeriod = p => p[..4] };
        Observation[] quarters = [new("n", "A", "2011-Q4", 10), new("n", "A", "2012-Q2", 10), new("n", "A", "2012-Q1", 10), new("n", "A", "2012-Q3", 10)];
        var result = RatioDatasetBuilder.Compute(quarterly, quarters, [new("population", "A", "2011", 1000), new("population", "A", "2012", 900, "b")], new IssueLog(), null, Breaks);
        Assert.Equal([("2011-Q4", null), ("2012-Q2", null), ("2012-Q1", "b"), ("2012-Q3", null)], result.Select(o => (o.Period, o.Flag)));

        var snapshot = Accidents with { SnapshotDenominator = true };
        result = RatioDatasetBuilder.Compute(snapshot, [new("n", "A", "2011", 10), new("n", "A", "2012", 10)], [new("area", "A", "2026", 5, "b")], new IssueLog(), null, Breaks);
        Assert.All(result, o => Assert.Null(o.Flag));

        // A stock at the end of 2011 over the population of 1 January 2012: the new population starts in the value of 2011.
        var nextYear = Accidents with { DenominatorPeriod = RatioPeriods.NextYear };
        result = RatioDatasetBuilder.Compute(nextYear, [new("n", "A", "2010", 10), new("n", "A", "2011", 10)], [new("population", "A", "2011", 1000), new("population", "A", "2012", 900, "b")], new IssueLog(), null, Breaks);
        Assert.Equal([null, "b"], result.Select(o => o.Flag));
    }

    [Fact]
    public void Sums_of_lines_and_signed_sums_carry_the_breaks_of_their_parts()
    {
        var input = new InputIndicator("d", "a", ["c"]);
        var sum = RatioDatasetBuilder.Sum(input, [new("a", "A", "2012", 1), new("c", "A", "2012", 2, "b"), new("a", "B", "2012", 1, "p"), new("c", "B", "2012", 2)], "R", new IssueLog(), Breaks);
        Assert.Equal([("A", 3.0, "b"), ("B", 3.0, null)], sum.Select(o => (o.GeoId, o.Value, o.Flag)));

        var operand = new RatioOperand([new RatioTerm(new InputIndicator("d", "a")), new RatioTerm(new InputIndicator("d", "c"), -1)]);
        var combined = RatioDatasetBuilder.Combine(operand, [[new("a", "A", "2012", 5, "p")], [new("c", "A", "2012", 2, "b")]], ["p"], "R", new IssueLog(), null, Breaks);
        Assert.Equal((3.0, "b+p"), (combined.Single().Value, combined.Single().Flag));
    }

    [Fact]
    public void A_break_in_a_year_without_a_value_is_a_warning_and_a_code_with_two_meanings_an_error()
    {
        var issues = new IssueLog();
        RatioDatasetBuilder.Compute(Accidents,
            [new("n", "A", "2004", 10), new("n", "A", "2005", 30, "definition_changed"), new("n", "A", "2006", 30)],
            [new("population", "A", "2004", 1000), new("population", "A", "2006", 1000)], issues, null, Breaks);
        var lost = Assert.Single(issues.Issues, i => i.Code == "derived.break-without-value");
        Assert.Equal(IssueSeverity.Warning, lost.Severity);
        Assert.Contains("breaks in 2005", lost.Message, StringComparison.Ordinal);

        var inputs = new[] { Input("one", [new("definition_changed", "x", 1, SeriesBreak: true)]).Info, Input("two", [new("definition_changed", "y", 1, SeriesBreak: true)]).Info };
        Assert.Contains("one and two", Assert.Throws<InvalidDataException>(() => RatioFlags.Describe("definition_changed", inputs, "")).Message, StringComparison.Ordinal);
    }
}
