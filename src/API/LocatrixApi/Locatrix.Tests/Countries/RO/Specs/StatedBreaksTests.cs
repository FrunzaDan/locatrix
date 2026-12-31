using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Build;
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

    [Fact]
    public void Pensions_break_in_2011_and_entrepreneurs_in_2008_for_every_indicator_of_the_file()
    {
        int[] Years(string dataset) => [.. Specs.Of<TempoCountySpec>().Single(s => s.DatasetId == dataset).SeriesBreaks!.Select(b => b.Year)];
        Assert.Equal([2011], Years("ro-average-pension-county"));
        Assert.Equal([2008], Years("ro-ins-int101y-entrepreneurs-county"));
    }

    [Fact]
    public void Bucharests_public_transport_vehicles_say_they_include_ilfov_in_the_years_ins_names()
    {
        // INS, GOS112B: "Municipiului Bucuresti cuprinde si datele judetului Ilfov pentru anii 1990 - 1996 si 2000 - 2016".
        var flags = Specs.Of<TempoLocalitySpec>().Single(s => s.DatasetId == "ro-public-transport-vehicles-uat").PlaceFlags;
        var issues = new IssueLog();
        Observation Buses(string place, string year, string? flag = null) => new("pt_buses", place, year, 1) { Flag = flag };

        List<Observation> Flag(params Observation[] values) => PlaceFlags.Apply(values, flags, new Dictionary<string, string>(), [], _ => null, issues).Observations;
        var flagged = Flag(
            Buses("RO_179132", "1996"), Buses("RO_179132", "1997"), Buses("RO_179132", "2000"), Buses("RO321", "2016"),
            Buses("RO321", "2017"), Buses("RO", "2010"), Buses("RO_1017", "2010"), Buses("RO321", "2005", "other"));

        const string Code = "includes_ilfov";
        Assert.Equal([Code, null, Code, Code, null, null, null, "other+" + Code], flagged.Select(o => o.Flag));
        Assert.All(flagged, o => Assert.Equal(1, o.Value));
        var issue = Assert.Single(issues.Issues);
        Assert.Equal(IssueSeverity.Info, issue.Severity);
        Assert.Equal($"4 values of RO321, RO_179132 in 1990–1996, 2000–2016 carry the flag '{Code}' (includes the vehicles of Ilfov county). 1 of them keep the flag they already have beside it.", issue.Message);

        Flag(Buses("RO", "2010"));
        Assert.Equal(IssueSeverity.Warning, issues.Issues[^1].Severity);
    }

    [Fact]
    public void Valceas_deaths_say_too_few_seem_recorded_in_2011_to_2024_wherever_they_are_published()
    {
        var files = new[]
        {
            Specs.Of<TempoLocalitySpec>().Single(s => s.DatasetId == "ro-vital-events-uat").PlaceFlags,
            Specs.Of<TempoCountySpec>().Single(s => s.DatasetId == "ro-deaths-by-cause-county").PlaceFlags,
            Specs.Of<EurostatDatasetSpec>().Single(s => s.DatasetId == "ro-population-change-nuts3").PlaceFlags,
        };
        var flags = files.Select(f => Assert.Single(f!, p => p.Code == "few_deaths_valcea")).ToList();
        Assert.All(flags, f => Assert.Equal(("few_deaths_valcea", flags[0].Label, "RO415", new YearSpan(2011, 2024)), (f.Code, f.Label, Assert.Single(f.Places), Assert.Single(f.Years))));
        Assert.Equal(["deaths"], flags[0].Indicators);
        Assert.True(flags[0].PlacesWithin);
        Assert.Null(flags[1].Indicators);
        Assert.Equal(["deaths", "natural_change", "crude_death_rate", "natural_change_rate"], flags[2].Indicators);

        // Every rate over these deaths names the flag, and no other does.
        string[] rates = ["ro-vital-rates-uat", "ro-population-change-rates", "ro-deaths-by-cause-per-100k"];
        foreach (var ratio in Specs.Of<RatioDatasetSpec>().SelectMany(s => s.Ratios.Select(r => (DatasetId: s.Id, Ratio: r))))
        {
            var deaths = ratio.Ratio.Numerator.Terms.Any(t => (t.Input.DatasetId, t.Input.IndicatorId) == ("ro-vital-events-uat", "deaths") || t.Input.DatasetId == "ro-deaths-by-cause-county");
            Assert.Equal(deaths, ratio.Ratio.CarriedFlags?.Contains("few_deaths_valcea") == true);
            Assert.True(!deaths || rates.Contains(ratio.DatasetId), ratio.DatasetId);
        }
    }

    [Theory]
    [InlineData("ro-employees-uat", "employees_split_2020", "RO215", 2020, 2024, "ro-employees-per-capita", "ro-jobs-per-employed-resident")]
    [InlineData("ro-employees-uat", "employees_split_2023", "RO415", 2023, 2024, "ro-employees-per-capita")]
    [InlineData("ro-marriages-divorces-uat", "marriages_high_bucharest", "RO321,RO_179132", 2017, 2018, "ro-marriage-divorce-rates")]
    [InlineData("ro-deaths-by-cause-county", "neoplasms_low_2025", "RO213", 2025, 2025, "ro-deaths-by-cause-per-100k")]
    [InlineData("ro-deaths-by-cause-county", "other_causes_high_2025", "RO122,RO114,RO124,RO212,RO213,RO311,RO313,RO415", 2025, 2025, "ro-deaths-by-cause-per-100k")]
    [InlineData("ro-persons-convicted-county", "convictions_ilfov_2024", "RO321,RO322", 2024, 2024)]
    public void What_is_known_about_some_places_stands_on_their_values_and_on_the_ratios_over_them(
        string dataset, string code, string places, int from, int to, params string[] ratios)
    {
        var flags = Specs.Of<TempoLocalitySpec>().Where(s => s.DatasetId == dataset).SelectMany(s => s.PlaceFlags ?? [])
            .Concat(Specs.Of<TempoCountySpec>().Where(s => s.DatasetId == dataset).SelectMany(s => s.PlaceFlags ?? []));
        var flag = Assert.Single(flags, f => f.Code == code);
        Assert.Equal((places, new YearSpan(from, to)), (string.Join(",", flag.Places), Assert.Single(flag.Years)));
        Assert.Equal(ratios, Specs.Of<RatioDatasetSpec>().Where(s => s.Ratios.Any(r => r.CarriedFlags?.Contains(code) == true)).Select(s => s.Id).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Only_accommodation_types_and_public_dwellings_can_end_while_their_total_stays() =>
        Assert.Equal(["ro-accommodation-uat", "ro-dwelling-stock"], Specs.Of<TempoLocalitySpec>().Where(s => s.PartsCanEnd).Select(s => s.DatasetId).Order(StringComparer.Ordinal));

    [Fact]
    public void Tourists_and_nights_break_in_2021_when_rentals_are_counted_with_the_words_of_the_places_open()
    {
        SeriesBreak Of(string dataset) => Assert.Single(Specs.Spec<TempoLocalitySpec>(dataset).SeriesBreaks!);
        Assert.Equal(Of("ro-tourist-bed-days-uat"), Of("ro-tourism-uat"));
    }

    [Fact]
    public void Ratios_over_the_resident_population_say_that_it_was_rebased_in_2022()
    {
        // A note, no break in the series (owner's decision, ADR-0145). The lists of 2024 on do not cross 2022; the county councils' budgets have their own notes.
        string[] without = ["ro-cnas-contracted-providers-per-100k", "ro-local-budget-county-council-per-capita", "ro-local-budget-county-council-ratios"];
        var ratios = Specs.Of<RatioDatasetSpec>().Where(s => s.Ratios.Any(r => r.Denominator.Terms.Any(t => t.Input is { IndicatorId: "population", DatasetId: "ro-population-nuts3" or "ro-population-change-nuts3" }))).ToList();
        Assert.Equal(12, ratios.Count);
        Assert.All(ratios, s => Assert.Equal(!without.Contains(s.Id), s.Notes?.Any(n => n.Contains("follows the 2021 census from 2022 on", StringComparison.Ordinal)) == true));
        Assert.All(Specs.Of<EurostatDatasetSpec>().Where(s => s.DatasetId is "ro-population-nuts3" or "ro-population-change-nuts3" or "ro-population-structure-nuts3"),
            s => Assert.Contains(s.Notes!, n => n.StartsWith("The resident population follows the 2021 census", StringComparison.Ordinal)));
    }

    [Fact]
    public void A_place_flag_concerns_its_indicators_and_places_within_and_joins_the_sources_own_flag()
    {
        PlaceFlag flag = new(["C1"], [new YearSpan(2011, 2024)], "few", "too few", ["deaths"], PlacesWithin: true);
        var result = PlaceFlags.Apply(
            [
                new("deaths", "C1", "2010", 1), new("deaths", "C1", "2011", 1), new("births", "C1", "2011", 1), new("deaths", "U1", "2024", 1), new("deaths", "U2", "2024", 1),
                new("deaths", "C1", "2013", 1, "e"), new("deaths", "C1", "2012", 1, "b"), new("deaths", "C2", "2013", 1, "e"),
            ],
            [flag], new Dictionary<string, string> { ["e"] = "estimated", ["b"] = "break" }, ["b"], id => id == "U1" ? "C1" : null, new IssueLog());

        Assert.Equal([null, "few", null, "few", null, "e+few", "b+few", "e"], result.Observations.Select(o => o.Flag));
        Assert.Equal(("too few", "estimated, too few", "break, too few"), (result.Labels["few"], result.Labels["e+few"], result.Labels["b+few"]));
        Assert.Equal(["b", "b+few"], result.SeriesBreaks.Order(StringComparer.Ordinal));
    }
}
