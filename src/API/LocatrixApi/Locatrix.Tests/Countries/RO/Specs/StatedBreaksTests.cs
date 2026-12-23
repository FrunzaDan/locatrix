using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Countries.RO.Specs;

/// <summary>
/// The breaks INS states in the notes of its matrices, declared with the one indicator each touches: the counts beside a
/// rate, and the categories INS did not redefine, keep their comparisons (ADR-0106).
/// </summary>
public class StatedBreaksTests
{
    private static readonly DatasetSpecs Specs = DatasetSpecs.Embedded;

    private static IEnumerable<(string, int)> Breaks(IEnumerable<TempoIndicator> indicators) =>
        indicators.SelectMany(i => (i.SeriesBreaks ?? []).Select(b => (i.Definition.Id, b.Year)));

    [Fact]
    public void Health_units_and_beds_break_where_ins_redefined_the_category()
    {
        Assert.Equal([("hospitals", 2022), ("health_centres", 2022), ("spa_sanatoriums", 2007), ("medical_laboratories", 2006), ("dental_laboratories", 2006)],
            Breaks(Specs.Of<TempoLocalitySpec>().Single(s => s.DatasetId == "ro-health-units-uat").Indicators));
        Assert.Equal([("dialysis_centre_day_beds", 2022), ("dialysis_branch_day_beds", 2022), ("spa_sanatorium_beds", 2007)],
            Breaks(Specs.Of<TempoLocalitySpec>().Single(s => s.DatasetId == "ro-hospital-beds-uat").Indicators).OrderByDescending(b => b.Item2));
    }

    [Theory]
    [InlineData("ro-offences-solved-police-county", "offences_solved_police_rate")]
    [InlineData("ro-persons-convicted-county", "persons_convicted_rate")]
    public void Rates_over_another_population_from_2012_break_and_their_counts_do_not(string dataset, string rate)
    {
        var spec = Specs.Of<TempoCountySpec>().Single(s => s.DatasetId == dataset);
        Assert.Equal([(rate, 2012)], Breaks(spec.Indicators));
        Assert.Null(spec.SeriesBreaks);
    }

    [Fact]
    public void A_break_of_one_indicator_flags_its_year_only_and_no_other_indicator()
    {
        TempoIndicator Indicator(string id, params SeriesBreak[] breaks) =>
            new("SAN101B", id, new IndicatorDefinition(id, id, "", "", Aggregation.Sum, 0, []), null, breaks);
        var issues = new IssueLog();

        var (observations, labels) = TempoLocalityBuilder.FlagSeriesBreaks(
            [new("hospitals", "RO", "2021", 535), new("hospitals", "RO", "2022", 544), new("pharmacies", "RO", "2022", 8135)],
            null, [Indicator("hospitals", new SeriesBreak(2022, "moved", "x")), Indicator("pharmacies")], issues);

        Assert.Equal([null, "moved", null], observations.Select(o => o.Flag));
        Assert.Equal([535, 544, 8135], observations.Select(o => o.Value));
        Assert.Equal("x", Assert.Single(labels).Value);
        Assert.Contains("1 values of 2022 of hospitals carry the flag 'moved' (x).", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);

        // Health centres as published: 17 in 2021, no value in 2022 and 2023, 7 in 2024. The flag goes to 2024.
        (observations, _) = TempoLocalityBuilder.FlagSeriesBreaks(
            [new("health_centres", "RO", "2021", 17), new("health_centres", "RO", "2024", 7), new("health_centres", "RO", "2025", 7)],
            null, [Indicator("health_centres", new SeriesBreak(2022, "moved", "x"))], issues);
        Assert.Equal([null, "moved", null], observations.Select(o => o.Flag));
        Assert.Contains(issues.Issues, i => i.Code == "value.series_break_moved" && i.Message.Contains("the values of 2024", StringComparison.Ordinal));
    }
}
