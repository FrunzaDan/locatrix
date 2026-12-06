using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Places;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Domain.Places;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Places;

/// <summary>
/// The place files (ADR-0037): ranks as the web app ranks, bands, neighbours, unchanged files and removals; an incremental
/// run equals a full one byte for byte (ADR-0037, incremental amendment).
/// </summary>
public class PlaceFilesTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset Day1 = new(2026, 12, 4, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Day2 = new(2026, 12, 5, 0, 0, 0, TimeSpan.Zero);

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
        Assert.Equal(5, table.Count);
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
        var world = World.Create();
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
        var world = World.Create();
        world.Publish(World.Projections());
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
    public void Sensitive_and_categorical_indicators_get_no_rank_percentile_or_band_rank()
    {
        var world = World.Create();
        world.Publish(World.Elections());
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
        var world = World.Create();
        world.Publish(World.Banded());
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
        var world = World.Create();
        world.Publish(World.Projections());
        world.Build(Day1);
        var copy = world.Copy();
        var (result, _) = copy.Run(new DateTimeOffset(2051, 1, 1, 0, 0, 0, TimeSpan.Zero), new HashSet<string>(StringComparer.Ordinal));

        Assert.Equal(["xx-projections"], result.Mode.Recomputed);
        Assert.Equal("2071-2100", copy.Place("lau", "XX_10").Datasets.Single(d => d.Id == "xx-projections").Indicators[0].Latest!.Period);
    }

    [Fact]
    public void Files_carry_credits_neighbours_and_nulls_only_in_value_lists()
    {
        var world = World.Create();
        world.Build(Day1);

        var text = System.Text.Encoding.UTF8.GetString(world.Store.Files["places/XX/lau/XX_2.json"]);
        using var document = JsonDocument.Parse(text);
        var root = document.RootElement;
        Assert.Equal(["id", "name", "level", "countryCode", "parentId", "version", "attribution", "licence", "sources", "contents", "disclaimer", "peers", "neighbours", "datasets", "missing"],
            root.EnumerateObject().Select(p => p.Name));
        // Catalog order (category, then id), whatever order the run lists the datasets in.
        Assert.Equal(["xx-pharmacies", "xx-population", "xx-waits"], root.GetProperty("contents").EnumerateArray().Select(c => c.GetProperty("id").GetString()));
        Assert.Equal("ODbL-1.0", root.GetProperty("licence").GetProperty("id").GetString()); // the one own licence of its datasets
        Assert.Equal(PublishedCredits.Disclaimer, root.GetProperty("disclaimer").GetString());
        Assert.DoesNotContain("\"rank\":null", text, StringComparison.Ordinal);
        Assert.Contains("\"flags\":[null,\"unmapped\"]", text, StringComparison.Ordinal);

        var county = world.Place("nuts3", "XX1");
        Assert.Equal(["XX2"], county.Neighbours);
        Assert.Empty(world.Place("lau", "XX_1").Neighbours); // no UAT boundaries published
        Assert.Contains("People: County values computed by Locatrix as sums of smaller areas", county.Contents.Single().Computed!);
        Assert.Null(world.Place("lau", "XX_1").Contents.Single(c => c.Id == "xx-population").Computed);
    }

    [Fact]
    public void Unchanged_files_keep_their_version_and_bytes_and_gone_places_are_removed()
    {
        var world = World.Create();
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
        world.Publish(World.Population(bump: 1));
        var changed = world.Build(Day2)!;
        Assert.True(changed.Written >= 61);
        Assert.StartsWith("20261205-", world.Place("lau", "XX_1").Version, StringComparison.Ordinal);
    }

    [Fact]
    public void A_missing_observations_file_fails_and_writes_nothing()
    {
        var world = World.Create();
        world.Store.Files.Remove("datasets/xx-waits/observations.json");
        var issues = new IssueLog();

        var result = new PlaceFilesBuilder(world.Store).Build(world.Input(Day1), issues, TestContext.Current.CancellationToken);

        Assert.Null(result);
        Assert.Contains(issues.Issues, i => i.Code == "places.read_failed");
        Assert.DoesNotContain(world.Store.Files.Keys, k => k.StartsWith("places/", StringComparison.Ordinal));
    }

    [Fact]
    public void Unchanged_inputs_copy_every_entry_and_write_nothing()
    {
        var world = World.Create();
        world.Build(Day1);

        var mode = IncrementalEqualsFull(world);

        Assert.True(mode.Incremental, mode.Reason);
        Assert.Empty(mode.Recomputed);
        Assert.Equal(3, mode.Copied);
        var again = world.Copy();
        again.Store.Writes.Clear();
        Assert.Equal(0, again.Run(Day2, new HashSet<string>()).Result.Written);
        Assert.Empty(again.Store.Writes); // not even the state
    }

    [Fact]
    public void A_changed_dataset_is_recomputed_and_the_others_copied()
    {
        var world = World.Create();
        world.Build(Day1);
        world.Publish(World.Waits(bump: 10));

        var mode = IncrementalEqualsFull(world, "xx-waits");

        Assert.True(mode.Incremental, mode.Reason);
        Assert.Equal(["xx-waits"], mode.Recomputed);
        Assert.Equal(2, mode.Copied);
    }

    [Fact]
    public void A_dataset_whose_version_changed_outside_the_run_is_recomputed()
    {
        // --no-dependents rebuilt xx-waits earlier; this run rebuilds nothing, the files still hold the old version.
        var world = World.Create();
        world.Build(Day1);
        world.Publish(World.Waits(bump: 10));

        var mode = IncrementalEqualsFull(world);

        Assert.Equal(["xx-waits"], mode.Recomputed);
    }

    [Fact]
    public void A_changed_direction_with_the_same_version_is_recomputed()
    {
        var world = World.Create();
        world.Build(Day1);
        var at = world.Datasets.FindIndex(d => d.Id == "xx-waits");
        var waits = world.Datasets[at];
        world.Datasets[at] = waits with { Indicators = [waits.Indicators[0] with { Direction = IndicatorDirection.HigherIsBetter }] };

        var mode = IncrementalEqualsFull(world);

        Assert.Equal(["xx-waits"], mode.Recomputed);
    }

    [Fact]
    public void An_added_dataset_is_recomputed()
    {
        var world = World.Create();
        world.Build(Day1);
        world.Publish(World.Doctors());

        Assert.Equal(["xx-doctors"], IncrementalEqualsFull(world, "xx-doctors").Recomputed);
        Assert.Equal(["xx-doctors"], IncrementalEqualsFull(world).Recomputed); // not in the files, even if not rebuilt now
    }

    [Fact]
    public void A_removed_dataset_is_dropped()
    {
        var world = World.Create();
        world.Build(Day1);
        world.Datasets.RemoveAll(d => d.Id == "xx-waits");

        var mode = IncrementalEqualsFull(world);

        Assert.True(mode.Incremental, mode.Reason);
        Assert.Equal((0, 2, 1), (mode.Recomputed.Count, mode.Copied, mode.Dropped));
        Assert.DoesNotContain(world.Copy().Run(Day2, new HashSet<string>()).Result.Mode.Recomputed, id => id == "xx-waits");
    }

    [Fact]
    public void A_changed_population_dataset_rebuilds_everything_for_the_bands()
    {
        var world = World.Create();
        world.Build(Day1);
        world.Publish(World.Population(bump: 1));

        var mode = IncrementalEqualsFull(world, "xx-population");

        Assert.False(mode.Incremental);
        Assert.Equal("a population band input changed", mode.Reason);
        Assert.Equal(3, mode.Recomputed.Count);
    }

    [Fact]
    public void A_band_population_without_a_population_concept_is_reported_and_still_used()
    {
        var world = World.Create();
        var (_, tagged) = world.Run(Day1, null);
        Assert.DoesNotContain(tagged.Issues, i => i.Code == "places.band_concept");

        world.Publish(World.Population(bump: 0, concept: null));
        var (_, untagged) = world.Run(Day1, null);

        Assert.Contains(untagged.Issues, i => i.Code == "places.band_concept" && i.Message.Contains("xx-population/people", StringComparison.Ordinal));
        Assert.NotNull(world.Place("lau", "XX_1").Peers.Band);
    }

    [Fact]
    public void A_rebuilt_population_dataset_with_the_same_version_keeps_the_bands()
    {
        var world = World.Create();
        world.Build(Day1);
        world.Publish(World.Population(bump: 0));

        var mode = IncrementalEqualsFull(world, "xx-population");

        Assert.True(mode.Incremental, mode.Reason);
        Assert.Equal(["xx-population"], mode.Recomputed);
    }

    [Fact]
    public void Changed_boundaries_recompute_the_neighbours_only()
    {
        var world = World.Create();
        world.Build(Day1);
        var factory = new GeometryFactory();
        world.Store.Files["geo/XX/boundaries-nuts3.geojson"] = BoundaryGeoJson.Write(
            [(world.Geography.Matcher.ById("XX1")!, factory.ToGeometry(new Envelope(0, 1, 0, 1))),
             (world.Geography.Matcher.ById("XX2")!, factory.ToGeometry(new Envelope(3, 4, 0, 1)))]);
        world.Publish(World.Waits(bump: 10));

        var mode = IncrementalEqualsFull(world, "xx-waits");

        Assert.True(mode.Incremental, mode.Reason);
        world.Run(Day2, new HashSet<string> { "xx-waits" });
        Assert.Empty(world.Place("nuts3", "XX1").Neighbours);
    }

    [Theory]
    [InlineData("geography", "the geography changed")]
    [InlineData("format", "the place-file format changed")]
    [InlineData("no state", "no state of the published place files")]
    [InlineData("edited file", "the published place files changed since they were written")]
    [InlineData("extra file", "the published place files are not the geography's places")]
    [InlineData("damaged file", "places/XX/lau/XX_7.json cannot be read or does not match its state")]
    [InlineData("every dataset rebuilt", "no dataset left to copy")]
    public void Anything_that_changes_every_entry_rebuilds_everything(string change, string reason)
    {
        var world = World.Create();
        world.Build(Day1);
        var state = PlaceFilesState.Read(world.Store.Files["places/XX/.state.json"])!;
        string[] rebuilt = [];
        switch (change)
        {
            case "geography":
                world.Store.Files["places/XX/.state.json"] = (state with { Geography = "0" }).ToBytes();
                break;
            case "format":
                world.Store.Files["places/XX/.state.json"] = (state with { Format = "0" }).ToBytes();
                break;
            case "no state":
                world.Store.Files.Remove("places/XX/.state.json");
                break;
            case "edited file":
                // Another version of a file (an older checkout): same shape, different version.
                var file = System.Text.Encoding.UTF8.GetString(world.Store.Files["places/XX/lau/XX_7.json"]);
                var at = file.IndexOf("\"version\":\"20261204-", StringComparison.Ordinal) + 18; // the file's own, first
                world.Store.Files["places/XX/lau/XX_7.json"] = System.Text.Encoding.UTF8.GetBytes($"{file[..at]}3{file[(at + 1)..]}");
                break;
            case "extra file":
                world.Store.Files["places/XX/lau/XX_999.json"] = world.Store.Files["places/XX/lau/XX_7.json"];
                break;
            case "damaged file":
                world.Store.Files["places/XX/lau/XX_7.json"] = [1, 2, 3];
                break;
            default:
                rebuilt = ["xx-population", "xx-pharmacies", "xx-waits"];
                break;
        }

        var mode = IncrementalEqualsFull(world, rebuilt);

        Assert.False(mode.Incremental);
        Assert.Equal(reason, mode.Reason);
    }

    [Fact]
    public void The_places_code_hash_is_part_of_the_format_so_a_code_change_rebuilds_everything() =>
        Assert.NotEqual(PlaceFilesState.FormatOf("code-a"), PlaceFilesState.FormatOf("code-b"));

    [Fact]
    public void Datasets_are_written_in_catalog_order_whatever_order_the_run_lists_them_in()
    {
        var world = World.Create();
        world.Build(Day1);
        var reversed = world.Copy();
        reversed.Datasets.Reverse();

        Assert.Equal(0, reversed.Run(Day1, null).Result.Written);
    }

    [Fact]
    public void A_place_file_entry_is_read_back_as_its_exact_bytes()
    {
        var world = World.Create();
        world.Build(Day1);
        var bytes = world.Store.Files["places/XX/lau/XX_2.json"];

        var file = PreviousPlaceFile.Read(bytes, new HashSet<string> { "xx-pharmacies" })!;

        var entry = Assert.Single(file.Entries).Value;
        Assert.Equal(["per_10k"], entry.IndicatorIds);
        Assert.Equal(world.Datasets.Single(d => d.Id == "xx-pharmacies").Version, entry.Version);
        var text = System.Text.Encoding.UTF8.GetString(bytes);
        Assert.Contains(System.Text.Encoding.UTF8.GetString(entry.Bytes), text, StringComparison.Ordinal);
        Assert.StartsWith("{\"id\":\"xx-pharmacies\"", System.Text.Encoding.UTF8.GetString(entry.Bytes), StringComparison.Ordinal);
        Assert.Equal(world.Place("lau", "XX_2").Peers.Band, file.Band);
        Assert.Null(PreviousPlaceFile.Read("{\"id\":\"X\"}"u8.ToArray(), new HashSet<string>()));
    }

    /// <summary>
    /// Runs the place step incrementally (<paramref name="rebuilt"/> rebuilt in the run) on one copy of the world and in
    /// full on another: the place files and the state must be equal byte for byte, and so must the counts and the issues.
    /// </summary>
    private static PlaceFilesMode IncrementalEqualsFull(World world, params string[] rebuilt)
    {
        var incremental = world.Copy();
        var full = world.Copy();
        var (a, aIssues) = incremental.Run(Day2, rebuilt.ToHashSet(StringComparer.Ordinal));
        var (b, bIssues) = full.Run(Day2, null);

        var expected = full.PlaceFiles();
        var actual = incremental.PlaceFiles();
        Assert.Equal(expected.Keys, actual.Keys);
        Assert.All(expected, f => Assert.True(f.Value.AsSpan().SequenceEqual(actual[f.Key]), $"{f.Key} differs"));
        Assert.Equal((b.Written, b.Unchanged, b.Removed, b.TotalBytes, b.Largest), (a.Written, a.Unchanged, a.Removed, a.TotalBytes, a.Largest));
        Assert.Equal(bIssues.Issues.Where(i => i.Code != "places.mode"), aIssues.Issues.Where(i => i.Code != "places.mode"));
        return a.Mode;
    }

    [Fact]
    public void Version_is_read_from_a_published_file() =>
        Assert.Equal("20261204-abcdef12", PlaceFilesBuilder.VersionOf("""{"id":"X","peers":{"count":1,"version":"no"},"version":"20261204-abcdef12"}"""u8.ToArray()));

    /// <summary>A country XX with two counties and 60 UATs, three datasets published through the real publisher.</summary>
    private sealed class World
    {
        public MemoryStore Store { get; } = new();

        public GeographyReference Geography { get; } = new("XX", "test", "test://", Entities());

        public List<DatasetInfo> Datasets { get; } = [];

        public static World Create()
        {
            var world = new World();
            world.Publish(Population(bump: 0));
            world.Publish(Pharmacies());
            world.Publish(Waits());
            var factory = new GeometryFactory();
            world.Store.Files["geo/XX/boundaries-nuts3.geojson"] = BoundaryGeoJson.Write(
                [(world.Geography.Matcher.ById("XX1")!, factory.ToGeometry(new Envelope(0, 1, 0, 1))),
                 (world.Geography.Matcher.ById("XX2")!, factory.ToGeometry(new Envelope(1, 2, 0, 1)))]);
            return world;
        }

        public void Publish(DatasetBuildOutput output)
        {
            var previous = new PublishedCatalog(1, Day1, [], [], Datasets);
            var entry = new ArtifactPublisher(Store).PublishDataset(new DatasetResult(output.Dataset.Id, output, new IssueLog()), Geography, previous, Day1)!;
            var at = Datasets.FindIndex(d => d.Id == entry.Id);
            if (at >= 0)
            {
                Datasets[at] = entry;
            }
            else
            {
                Datasets.Add(entry);
            }
        }

        public PlaceFilesInput Input(DateTimeOffset buildTime, IReadOnlySet<string>? rebuilt = null) => new(
            Geography, Datasets, new Dictionary<string, string> { [GeoLevels.Nuts3] = "geo/XX/boundaries-nuts3.geojson" },
            [new IndicatorRef("xx-missing", "people"), new IndicatorRef("xx-population", "people")], ArtifactPublisher.Sources,
            new Dictionary<string, string> { [GeoLevels.Nuts3] = "County", [GeoLevels.Country] = "Country" }, buildTime, rebuilt);

        public PlaceFilesResult? Build(DateTimeOffset buildTime) => Run(buildTime, null).Result;

        /// <param name="rebuilt">The datasets the run rebuilt (incremental); null: a full run.</param>
        public (PlaceFilesResult Result, IssueLog Issues) Run(DateTimeOffset buildTime, IReadOnlySet<string>? rebuilt)
        {
            var issues = new IssueLog();
            var result = new PlaceFilesBuilder(Store).Build(Input(buildTime, rebuilt), issues, TestContext.Current.CancellationToken);
            Assert.False(issues.HasErrors, string.Join("; ", issues.Issues.Select(i => i.Message)));
            return (result!, issues);
        }

        /// <summary>Another world with the same files and catalog (files are replaced on write, never changed in place).</summary>
        public World Copy()
        {
            var copy = new World();
            foreach (var (path, bytes) in Store.Files)
            {
                copy.Store.Files[path] = bytes;
            }

            copy.Datasets.AddRange(Datasets);
            return copy;
        }

        /// <summary>Every place file and the state, by path.</summary>
        public SortedDictionary<string, byte[]> PlaceFiles() =>
            new(Store.Files.Where(f => f.Key.StartsWith("places/", StringComparison.Ordinal)).ToDictionary(), StringComparer.Ordinal);

        public PlaceArtifact Place(string level, string id) =>
            JsonSerializer.Deserialize<PlaceArtifact>(Store.Files[$"places/XX/{level}/{id}.json"], Web)!;

        private static List<GeoEntity> Entities() =>
        [
            new("XX", "XX", GeoLevels.Country, "Testland", null, new GeoCodes()),
            new("XX1", "XX", GeoLevels.Nuts3, "North", "XX", new GeoCodes()),
            new("XX2", "XX", GeoLevels.Nuts3, "South", "XX", new GeoCodes()),
            .. Enumerable.Range(1, 60).Select(i => new GeoEntity($"XX_{i}", "XX", GeoLevels.Lau, $"Town {i}", i <= 30 ? "XX1" : "XX2", new GeoCodes())),
        ];

        private static DatasetDraft Draft(string id, IndicatorDefinition indicator, Licence? licence = null, IReadOnlyCollection<string>? gaps = null) =>
            new(id, id, "", Categories.Demographics, [], ["ins-tempo"], TemporalResolution.Annual, "Annual", [indicator], [], DateTimeOffset.UnixEpoch, null, [],
                gaps is null ? null : gaps.ToDictionary(g => g, _ => "none mapped"), licence, null, gaps);

        /// <summary>UAT i: 1000 + 10 i in 2024 (1000 in 2023 for U1 only); counties and the country as given.</summary>
        public static DatasetBuildOutput Population(int bump, string? concept = IndicatorConcept.PopulationResident) => new(
            Draft("xx-population", new IndicatorDefinition("people", "People", "", "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3]) with { Concept = concept }),
            [
                new Observation("people", "XX_1", "2023", 1000),
                .. Enumerable.Range(1, 60).Select(i => new Observation("people", $"XX_{i}", "2024", 1000 + (i * 10) + bump)),
                new Observation("people", "XX1", "2024", 40_000),
                new Observation("people", "XX2", "2024", 60_000),
                new Observation("people", "XX", "2024", 100_000),
            ]);

        /// <summary>UAT i: i per 10k; U2–U4 in 2024 a coverage gap of 0; U1 only in 2023.</summary>
        private static DatasetBuildOutput Pharmacies() => new(
            Draft("xx-pharmacies", new IndicatorDefinition("per_10k", "Pharmacies per 10k", "", "per 10k", Aggregation.None, 1, [], Direction: IndicatorDirection.HigherIsBetter),
                new Licence("ODbL-1.0", "Open Database License 1.0", "https://opendatacommons.org/licenses/odbl/1-0/", CommercialUse.Allowed), ["unmapped"]),
            [
                new Observation("per_10k", "XX_1", "2023", 5),
                new Observation("per_10k", "XX_2", "2023", 1.5),
                .. Enumerable.Range(2, 59).Select(i => i is >= 2 and <= 4
                    ? new Observation("per_10k", $"XX_{i}", "2024", 0, "unmapped")
                    : new Observation("per_10k", $"XX_{i}", "2024", i)),
            ]);

        /// <summary>Lower is better: U5 and U6 tie for the best value; U60 has none. <paramref name="bump"/> moves U7 to the top.</summary>
        public static DatasetBuildOutput Waits(int bump = 0) => new(
            Draft("xx-waits", new IndicatorDefinition("days", "Waiting days", "", "days", Aggregation.None, 0, [], Direction: IndicatorDirection.LowerIsBetter)),
            [.. Enumerable.Range(1, 59).Select(i => new Observation("days", $"XX_{i}", "2024", i is 5 or 6 ? 1 : i == 7 ? 10 + i - bump : 10 + i))]);

        /// <summary>
        /// Modelled (ADR-0041): two scenarios as two indicators over three 30-year periods; UAT i: 30 + i ÷ 100 (RCP4.5)
        /// and 31 + i ÷ 100 (RCP8.5) in 2021-2050, U1 highest in 2071-2100; the country 31 and 32.
        /// </summary>
        public static DatasetBuildOutput Projections()
        {
            IndicatorDefinition Tmax(string id, string scenario) =>
                new(id, $"Hottest day ({scenario})", "", "°C", Aggregation.None, 2, [], Kind: IndicatorKind.Modelled, Scenario: scenario);
            return new DatasetBuildOutput(
                Draft("xx-projections", Tmax("tmax_rcp45", "RCP4.5")) with { Indicators = [Tmax("tmax_rcp45", "RCP4.5"), Tmax("tmax_rcp85", "RCP8.5")] },
                [
                    .. new[] { ("tmax_rcp45", 0.0), ("tmax_rcp85", 1.0) }.SelectMany(s => Enumerable.Range(1, 60).SelectMany(i => new[]
                    {
                        new Observation(s.Item1, $"XX_{i}", "1971-2000", 25 + s.Item2),
                        new Observation(s.Item1, $"XX_{i}", "2021-2050", 30 + s.Item2 + (i / 100.0)),
                        new Observation(s.Item1, $"XX_{i}", "2071-2100", 40 + s.Item2 - (i / 100.0)),
                    })),
                    new Observation("tmax_rcp45", "XX", "2021-2050", 31),
                    new Observation("tmax_rcp85", "XX", "2021-2050", 32),
                ]);
        }

        /// <summary>
        /// Wave 15 traits (ADR-0048): turnout (civic) 40 + i ÷ 10 %, the mayor's party (categorical, code i mod 3) and
        /// voters (plain, 100 i) in UAT i; the country's turnout 45.
        /// </summary>
        public static DatasetBuildOutput Banded()
        {
            var mid = new IndicatorDefinition("mid", "Central value", "", "days", Aggregation.None, 1, [],
                Band: new IndicatorBand("low", "high", "10th–90th percentile of the models"));
            var low = new IndicatorDefinition("low", "Low edge", "", "days", Aggregation.None, 1, []);
            var high = new IndicatorDefinition("high", "High edge", "", "days", Aggregation.None, 1, []);
            return new DatasetBuildOutput(
                Draft("xx-banded", mid) with { Indicators = [mid, low, high] },
                [
                    .. Enumerable.Range(1, 60).SelectMany(i => new[]
                    {
                        new Observation("mid", $"XX_{i}", "2024", i),
                        new Observation("low", $"XX_{i}", "2024", i - 1),
                        new Observation("high", $"XX_{i}", "2024", i + 1),
                    }),
                ]);
        }

        public static DatasetBuildOutput Elections()
        {
            var turnout = new IndicatorDefinition("turnout", "Turnout", "", "%", Aggregation.None, 1, [], Sensitivity: IndicatorSensitivity.Civic);
            var party = new IndicatorDefinition("party", "Mayor's party", "", "", Aggregation.None, 0, [], Sensitivity: IndicatorSensitivity.Civic,
                Categories: [new ValueCategory(0, "A"), new ValueCategory(1, "B"), new ValueCategory(2, "C")]);
            var voters = new IndicatorDefinition("voters", "Voters", "", "persons", Aggregation.Sum, 0, []);
            return new DatasetBuildOutput(
                Draft("xx-elections", turnout) with { Indicators = [turnout, party, voters] },
                [
                    .. Enumerable.Range(1, 60).SelectMany(i => new[]
                    {
                        new Observation("turnout", $"XX_{i}", "2024", 40 + (i / 10.0)),
                        new Observation("party", $"XX_{i}", "2024", i % 3),
                        new Observation("voters", $"XX_{i}", "2024", 100 * i),
                    }),
                    new Observation("turnout", "XX", "2024", 45),
                ]);
        }

        /// <summary>A dataset published after the first run: doctors in half the UATs and both counties.</summary>
        public static DatasetBuildOutput Doctors() => new(
            Draft("xx-doctors", new IndicatorDefinition("doctors", "Doctors", "", "persons", Aggregation.Sum, 0, [])),
            [
                .. Enumerable.Range(1, 30).Select(i => new Observation("doctors", $"XX_{i * 2}", "2025", i % 7)),
                new Observation("doctors", "XX1", "2025", 40),
                new Observation("doctors", "XX2", "2025", 60),
            ]);
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public List<string> Writes { get; } = [];

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes)
        {
            Files[relativePath] = bytes;
            Writes.Add(relativePath);
        }

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/'))
                .Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
