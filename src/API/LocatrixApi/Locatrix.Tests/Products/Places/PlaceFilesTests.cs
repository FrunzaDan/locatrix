using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;
using NetTopologySuite.Geometries;
using static Locatrix.Tests.Products.Places.PlaceWorld;
namespace Locatrix.Tests.Products.Places;

/// <summary>
/// The place files (ADR-0037): ranks as the web app ranks, bands, neighbours, unchanged files and removals; an incremental
/// run equals a full one byte for byte (ADR-0037, incremental amendment).
/// </summary>
public class PlaceFilesTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);


    [Fact]
    public void Rank_one_is_the_best_with_a_direction_and_the_highest_without()
    {
        double[] values = [3, 1, 2];

        Assert.Equal([1, 3, 2], values.Select(v => new RankTable(values, null).RankOf(v)));
        Assert.Equal([1, 3, 2], values.Select(v => new RankTable(values, IndicatorDirection.HigherIsBetter).RankOf(v)));
        Assert.Equal([3, 1, 2], values.Select(v => new RankTable(values, IndicatorDirection.LowerIsBetter).RankOf(v)));
        Assert.Equal(2, new RankTable(values, null).Mean);
    }

    [Fact]
    public void Tied_values_share_the_better_rank()
    {
        var table = new RankTable([5, 7, 7, 1, 7], null);

        Assert.Equal([1, 1, 4, 5], new double[] { 7, 7, 5, 1 }.Select(table.RankOf));
        Assert.Equal([2, 2, 0, 0, 0], new double[] { 7, 7, 5, 1, 3 }.Select(table.TiedWith));
        Assert.Equal(5, table.Count);
    }

    [Fact]
    public void Tied_values_count_as_neither_above_nor_below_in_the_percentile()
    {
        // 41 counties hold 0, one holds 3: the zeros are not "higher than 100 %" nor "better than" anyone.
        double[] values = [.. Enumerable.Repeat(0.0, 41), 3];
        var higher = new RankTable(values, null);
        var lower = new RankTable(values, IndicatorDirection.LowerIsBetter);

        Assert.Equal((2, 40, 0.0), (higher.RankOf(0), higher.TiedWith(0), RankTable.Percentile(higher.RankOf(0), 42, higher.TiedWith(0))));
        Assert.Equal((1, 40, 2.4), (lower.RankOf(0), lower.TiedWith(0), RankTable.Percentile(lower.RankOf(0), 42, lower.TiedWith(0))));
        Assert.Equal(100.0, RankTable.Percentile(higher.RankOf(3), 42, higher.TiedWith(3)));
    }

    [Theory]
    [InlineData(1, 5, 100.0)]
    [InlineData(2, 5, 75.0)]
    [InlineData(5, 5, 0.0)]
    [InlineData(3, 7, 66.7)]
    [InlineData(2, 3, 50.0)]
    [InlineData(1, 1, null)]
    public void Percentile_is_the_share_of_peers_ranked_below_with_one_decimal(int rank, int of, double? expected) =>
        Assert.Equal(expected, RankTable.Percentile(rank, of));

    [Fact]
    public void No_rank_has_no_percentile() => Assert.Null(RankTable.Percentile(null, 10));

    [Fact]
    public void Bands_are_quintiles_and_ties_stay_in_one_band()
    {
        var places = Enumerable.Range(1, 10).Select(i => ($"P{i}", (double)i * 100)).ToList();
        places[2] = ("P3", 200); // tied with P2: both in band 1

        var bands = PopulationBands.Cut(places);

        Assert.Equal([1, 1, 1, 2, 3, 3, 4, 4, 5, 5], places.Select(p => bands[p.Item1].Index));
        Assert.Equal(new PopulationBands.BandOf(1, 100, 200, 3), bands["P1"]);
        Assert.Equal(new PopulationBands.BandOf(5, 900, 1000, 2), bands["P10"]);
    }

    [Fact]
    public void Neighbours_share_a_line_not_a_point()
    {
        var factory = new GeometryFactory();
        Geometry Square(double x, double y) => factory.ToGeometry(new Envelope(x, x + 1, y, y + 1));
        var neighbours = PlaceNeighbours.Of([("A", Square(0, 0)), ("B", Square(1, 0)), ("C", Square(1, 1)), ("D", Square(5, 5))]);

        Assert.Equal(["B"], neighbours["A"]); // C touches A at a corner only
        Assert.Equal(["A", "C"], neighbours["B"]);
        Assert.Equal(["B"], neighbours["C"]);
        Assert.Empty(neighbours["D"]);
    }

    [Fact]
    public void Latest_values_are_ranked_among_the_level_with_gaps_left_out()
    {
        var world = PlaceWorld.Create();
        var result = world.Build(Day1);

        Assert.NotNull(result);
        Assert.Equal(1 + 2 + 60, result.Written);
        var u1 = world.Place("lau", "XX_1");

        // Population: U1 is the smallest; no direction, so rank 1 is the highest.
        var population = u1.Datasets.Single(d => d.Id == "xx-population");
        Assert.Equal(["2023", "2024"], population.Periods);
        var people = Assert.Single(population.Indicators);
        Assert.Equal([1000, 1010], people.Values);
        Assert.Null(people.Flags);
        Assert.Equal(("2024", 1010, 60, 60, 0.0), (people.Latest!.Period, people.Latest.Value, people.Latest.Rank, people.Latest.Of, people.Latest.Percentile));
        Assert.Equal(100_000, people.Latest.CountryValue);
        Assert.Equal(Math.Round(Enumerable.Range(1, 60).Average(i => 1000 + (i * 10.0)), 2), people.Latest.Average);

        // The band: 60 places in five bands of 12; U1 is in band 1, ranked last of 12.
        Assert.Equal(new PopulationBand("xx-population", "people", "2024", 1, 5, 1010, 1120, 12), u1.Peers.Band);
        Assert.Equal((12, 12), (people.Latest.BandRank, people.Latest.BandOf));
        Assert.Equal(60, u1.Peers.Count);

        // Pharmacies per 10k: higher is better; U2–U4 are coverage gaps (no rank, not counted), U1 has no value in 2024.
        var pharmacies = u1.Datasets.Single(d => d.Id == "xx-pharmacies").Indicators.Single();
        Assert.Equal(("2023", 5.0, 1, 2, 100.0), (pharmacies.Latest!.Period, pharmacies.Latest.Value, pharmacies.Latest.Rank, pharmacies.Latest.Of, pharmacies.Latest.Percentile));
        var u2 = world.Place("lau", "XX_2").Datasets.Single(d => d.Id == "xx-pharmacies");
        Assert.Equal(["2023", "2024"], u2.Periods);
        var gap = u2.Indicators.Single();
        Assert.Equal([null, "unmapped"], gap.Flags);
        Assert.Equal((0, (int?)null, 56, (double?)null, (int?)null, 8), (gap.Latest!.Value, gap.Latest.Rank, gap.Latest.Of, gap.Latest.Percentile, gap.Latest.BandRank, gap.Latest.BandOf));
        Assert.Equal("unmapped", gap.Latest.Flag);
        var u60 = world.Place("lau", "XX_60").Datasets.Single(d => d.Id == "xx-pharmacies").Indicators.Single().Latest!;
        Assert.Equal((1, 100.0), (u60.Rank, u60.Percentile));

        // Lower is better: the smallest value ranks first; ties share it.
        var waits = world.Place("lau", "XX_5").Datasets.Single(d => d.Id == "xx-waits").Indicators.Single().Latest!;
        Assert.Equal((1, 59), (waits.Rank, waits.Of));
        Assert.Equal(1, world.Place("lau", "XX_6").Datasets.Single(d => d.Id == "xx-waits").Indicators.Single().Latest!.Rank);
        Assert.Equal(3, world.Place("lau", "XX_1").Datasets.Single(d => d.Id == "xx-waits").Indicators.Single().Latest!.Rank);

        // Datasets at the level without a value; counties: no band (fewer than 50), their own peers.
        Assert.Empty(u1.Missing);
        Assert.Equal(["xx-waits"], world.Place("lau", "XX_60").Missing);
        var county = world.Place("nuts3", "XX1");
        Assert.Empty(county.Missing); // the other datasets have no county values: not published at the level
        Assert.Null(county.Peers.Band);
        Assert.Equal((2, 2), (county.Datasets.Single().Indicators.Single().Latest!.Rank, county.Datasets.Single().Indicators.Single().Latest!.Of));
        Assert.Equal("XX", county.ParentId);
        Assert.Equal("XX1", u1.ParentId);
    }

    [Theory]
    [InlineData(new[] { "1971-2000", "2021-2050", "2071-2100" }, 2026, 1)]
    [InlineData(new[] { "1971-2000", "2071-2100" }, 2026, 1)] // none contains 2026: the nearest later one
    [InlineData(new[] { "1971-2000", "2001-2020" }, 2026, 1)] // all before: the last
    [InlineData(new[] { "2025", "2026", "2030" }, 2026, 1)]
    [InlineData(new[] { "2024", "2027", "2030" }, 2026, 1)]
    [InlineData(new string[0], 2026, -1)]
    public void A_modelled_indicators_default_period_contains_the_build_year_else_the_nearest_later(string[] periods, int year, int expected) =>
        Assert.Equal(expected, ModelledPeriods.DefaultIndex(periods, year));

    [Fact]
    public void A_modelled_indicator_is_ranked_within_its_scenario_and_period_and_its_latest_value_is_the_build_years_period()
    {
        var world = PlaceWorld.Create();
        world.Publish(PlaceWorld.Projections());
        world.Build(Day1);

        var u10 = world.Place("lau", "XX_10").Datasets.Single(d => d.Id == "xx-projections");
        Assert.Equal(["1971-2000", "2021-2050", "2071-2100"], u10.Periods);
        var rcp45 = u10.Indicators.Single(i => i.Id == "tmax_rcp45");
        var rcp85 = u10.Indicators.Single(i => i.Id == "tmax_rcp85");

        // The period containing 2026, not 2071-2100; ranks only among the same indicator (scenario) and period: U10's
        // RCP4.5 value 30.10 ranks 51st of 60 (higher first, no direction), whatever the RCP8.5 values are.
        Assert.Equal(("2021-2050", 30.1, 51, 60), (rcp45.Latest!.Period, rcp45.Latest.Value, rcp45.Latest.Rank, rcp45.Latest.Of));
        Assert.Equal(("2021-2050", 31.1, 51, 60), (rcp85.Latest!.Period, rcp85.Latest.Value, rcp85.Latest.Rank, rcp85.Latest.Of));
        Assert.Equal(31.0, rcp45.Latest.CountryValue);
        // Observed datasets keep their latest period.
        Assert.Equal("2024", world.Place("lau", "XX_10").Datasets.Single(d => d.Id == "xx-population").Indicators.Single().Latest!.Period);

        // The build year is part of a modelled dataset's key (it picks the period); an observed dataset's key is unchanged.
        var projections = world.Datasets.Single(d => d.Id == "xx-projections");
        Assert.NotEqual(PlaceFilesState.KeyOf(projections, 2026), PlaceFilesState.KeyOf(projections, 2051));
        var population = world.Datasets.Single(d => d.Id == "xx-population");
        Assert.Equal(PlaceFilesState.KeyOf(population), PlaceFilesState.KeyOf(population, 2026));
    }

    [Fact]
    public void A_small_group_keeps_its_value_and_flag_but_no_rank_and_is_not_counted()
    {
        var world = PlaceWorld.Create();
        world.Publish(PassRates());
        world.Build(Day1);

        var flag = Assert.Single(world.Datasets.Single(d => d.Id == "xx-pass").Flags!);
        Assert.Equal((SmallGroups.Flag, SmallGroups.Label, 3, true), (flag.Code, flag.Label, flag.Count, flag.SmallGroup));
        PlaceLatest Latest(int i) => world.Place("lau", $"XX_{i}").Datasets.Single(d => d.Id == "xx-pass").Indicators.Single().Latest!;
        var small = Latest(60);
        Assert.Equal((60, SmallGroups.Flag, (int?)null, (double?)null, (int?)null), (small.Value, small.Flag, small.Rank, small.Percentile, small.BandRank));
        // U57 is the best of the 57 ranked ones, and the average is theirs.
        var best = Latest(57);
        Assert.Equal((1, 57, 100.0, 29.0), (best.Rank, best.Of, best.Percentile, best.Average));
    }

    [Fact]
    public void Sensitive_and_categorical_indicators_get_no_rank_percentile_or_band_rank()
    {
        var world = PlaceWorld.Create();
        world.Publish(PlaceWorld.Elections());
        world.Build(Day1);

        var u10 = world.Place("lau", "XX_10").Datasets.Single(d => d.Id == "xx-elections");
        var turnout = u10.Indicators.Single(i => i.Id == "turnout").Latest!;
        var party = u10.Indicators.Single(i => i.Id == "party").Latest!;
        var plain = u10.Indicators.Single(i => i.Id == "voters").Latest!;

        // Turnout (civic): the value, its peers' count, the country value and the average, but no rank of any kind.
        Assert.Equal((41.0, (int?)null, 60, (double?)null, (int?)null, (int?)null), (turnout.Value, turnout.Rank, turnout.Of, turnout.Percentile, turnout.BandRank, turnout.BandOf));
        Assert.Equal(45.0, turnout.CountryValue);
        Assert.NotNull(turnout.Average);
        // The party (categorical): its code, no rank and no average (a mean of codes means nothing).
        Assert.Equal((1.0, (int?)null, (double?)null, (int?)null, (double?)null), (party.Value, party.Rank, party.Percentile, party.BandRank, party.Average));
        // A plain indicator of the same dataset is still ranked (UAT i has 100 i voters: U10 is 51st of 60).
        Assert.Equal((51, (int?)60), (plain.Rank!.Value, (int?)plain.Of));
        Assert.NotNull(plain.BandRank);

        // Marking an indicator sensitive changes the dataset's key, so its entries are recomputed.
        var elections = world.Datasets.Single(d => d.Id == "xx-elections");
        var unmarked = elections with { Indicators = [.. elections.Indicators.Select(i => i with { Sensitivity = null, Categories = null })] };
        Assert.NotEqual(PlaceFilesState.KeyOf(elections), PlaceFilesState.KeyOf(unmarked));
    }

    [Fact]
    public void The_edges_of_a_band_get_no_rank_and_the_central_value_keeps_its_own()
    {
        var world = PlaceWorld.Create();
        world.Publish(PlaceWorld.Banded());
        world.Build(Day1);

        var u10 = world.Place("lau", "XX_10").Datasets.Single(d => d.Id == "xx-banded");
        var mid = u10.Indicators.Single(i => i.Id == "mid").Latest!;
        var low = u10.Indicators.Single(i => i.Id == "low").Latest!;
        var high = u10.Indicators.Single(i => i.Id == "high").Latest!;

        // The central value is ranked like any indicator (UAT i has value i: U10 is 51st of 60 by "highest first").
        Assert.Equal((51, (int?)60), (mid.Rank!.Value, (int?)mid.Of));
        // Its band's edges keep their values but get no rank, percentile or band rank (ADR-0041 amendment).
        Assert.Equal((9.0, (int?)null, (double?)null, (int?)null), (low.Value, low.Rank, low.Percentile, low.BandRank));
        Assert.Equal((11.0, (int?)null, (double?)null, (int?)null), (high.Value, high.Rank, high.Percentile, high.BandRank));

        // Removing the band changes the dataset's key, so its entries are recomputed.
        var banded = world.Datasets.Single(d => d.Id == "xx-banded");
        var plain = banded with { Indicators = [.. banded.Indicators.Select(i => i with { Band = null })] };
        Assert.NotEqual(PlaceFilesState.KeyOf(banded), PlaceFilesState.KeyOf(plain));
    }

    [Fact]
    public void A_modelled_dataset_in_a_later_build_year_is_recomputed()
    {
        var world = PlaceWorld.Create();
        world.Publish(PlaceWorld.Projections());
        world.Build(Day1);
        var copy = world.Copy();
        var (result, _) = copy.Run(new DateTimeOffset(2051, 1, 1, 0, 0, 0, TimeSpan.Zero), new HashSet<string>(StringComparer.Ordinal));

        Assert.Equal(["xx-projections"], result.Mode.Recomputed);
        Assert.Equal("2071-2100", copy.Place("lau", "XX_10").Datasets.Single(d => d.Id == "xx-projections").Indicators[0].Latest!.Period);
    }

    [Fact]
    public void Files_carry_credits_neighbours_and_nulls_only_in_value_lists()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);

        var text = System.Text.Encoding.UTF8.GetString(world.Store.Files["places/XX/lau/XX_2.json"]);
        using var document = JsonDocument.Parse(text);
        var root = document.RootElement;
        Assert.Equal(["schemaVersion", "id", "name", "level", "countryCode", "parentId", "version", "attribution", "licence", "sources", "contentsPath", "disclaimer", "peers", "neighbours", "datasets", "missing"],
            root.EnumerateObject().Select(p => p.Name));
        // Catalog order (category, then id), whatever order the run lists the datasets in.
        Assert.Equal(["xx-pharmacies", "xx-population", "xx-waits"], world.Place("lau", "XX_2").Contents.Select(c => c.Id));
        Assert.Equal("places/XX/contents.json", root.GetProperty("contentsPath").GetString());
        Assert.Equal("ODbL-1.0", root.GetProperty("licence").GetProperty("id").GetString()); // the one own licence of its datasets
        Assert.Equal(PublishedCredits.Disclaimer, root.GetProperty("disclaimer").GetString());
        Assert.DoesNotContain("\"rank\":null", text, StringComparison.Ordinal);
        Assert.Contains("\"flags\":[null,\"unmapped\"]", text, StringComparison.Ordinal);

        var county = world.Place("nuts3", "XX1");
        Assert.Equal(["XX2"], county.Neighbours);
        Assert.Empty(world.Place("lau", "XX_1").Neighbours); // no UAT boundaries published
        Assert.Contains("People: County values computed by Clar as sums of smaller areas", county.Contents.Single().Computed!);
        Assert.Null(world.Place("lau", "XX_1").Contents.Single(c => c.Id == "xx-population").Computed);
    }

    [Fact]
    public void Unchanged_files_keep_their_version_and_bytes_and_gone_places_are_removed()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        var before = world.Store.Files["places/XX/lau/XX_1.json"];
        world.Store.Files["places/XX/lau/XX_999.json"] = [1];
        world.Store.Writes.Clear();

        var again = world.Build(Day2)!;

        Assert.Equal((0, 63, 1), (again.Written, again.Unchanged, again.Removed));
        Assert.Empty(world.Store.Writes);
        Assert.Same(before, world.Store.Files["places/XX/lau/XX_1.json"]);
        Assert.False(world.Store.Exists("places/XX/lau/XX_999.json"));
        Assert.StartsWith("20261204-", world.Place("lau", "XX_1").Version, StringComparison.Ordinal);

        // A changed value changes the files that hold it (all UATs: ranks and averages) with the new date.
        world.Publish(PlaceWorld.Population(bump: 1));
        var changed = world.Build(Day2)!;
        Assert.True(changed.Written >= 61);
        Assert.StartsWith("20261205-", world.Place("lau", "XX_1").Version, StringComparison.Ordinal);
    }

    [Fact]
    public void A_missing_observations_file_fails_and_writes_nothing()
    {
        var world = PlaceWorld.Create();
        world.Store.Files.Remove("datasets/xx-waits/observations.json");
        var issues = new IssueLog();

        var result = new PlaceFilesBuilder(world.Store).Build(world.Input(Day1), issues, TestContext.Current.CancellationToken);

        Assert.Null(result);
        Assert.Contains(issues.Issues, i => i.Code == "places.read_failed");
        Assert.DoesNotContain(world.Store.Files.Keys, k => k.StartsWith("places/", StringComparison.Ordinal));
    }

    [Fact]
    public void Version_is_read_from_a_published_file() =>
        Assert.Equal("20261204-abcdef12", PlaceFileJson.VersionOf("""{"id":"X","peers":{"count":1,"version":"no"},"version":"20261204-abcdef12"}"""u8.ToArray()));

}
