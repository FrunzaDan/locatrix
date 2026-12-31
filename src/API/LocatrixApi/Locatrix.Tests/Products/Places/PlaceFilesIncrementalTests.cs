using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using static Locatrix.Tests.Products.Places.PlaceWorld;

namespace Locatrix.Tests.Products.Places;

/// <summary>Incremental place files (ADR-0037 amendment): what is copied, what is recomputed, and that an incremental run equals a full one byte for byte.</summary>
public class PlaceFilesIncrementalTests
{
    [Fact]
    public void Unchanged_inputs_copy_every_entry_and_write_nothing()
    {
        var world = PlaceWorld.Create();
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
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Waits(bump: 10));

        var mode = IncrementalEqualsFull(world, "xx-waits");

        Assert.True(mode.Incremental, mode.Reason);
        Assert.Equal(["xx-waits"], mode.Recomputed);
        Assert.Equal(2, mode.Copied);
    }

    [Fact]
    public void A_dataset_whose_version_changed_outside_the_run_is_recomputed()
    {
        // --no-dependents rebuilt xx-waits earlier; this run rebuilds nothing, the files still hold the old version.
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Waits(bump: 10));

        var mode = IncrementalEqualsFull(world);

        Assert.Equal(["xx-waits"], mode.Recomputed);
    }

    [Fact]
    public void A_changed_direction_with_the_same_version_is_recomputed()
    {
        var world = PlaceWorld.Create();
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
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Doctors());

        Assert.Equal(["xx-doctors"], IncrementalEqualsFull(world, "xx-doctors").Recomputed);
        Assert.Equal(["xx-doctors"], IncrementalEqualsFull(world).Recomputed); // not in the files, even if not rebuilt now
    }

    [Fact]
    public void A_removed_dataset_is_dropped()
    {
        var world = PlaceWorld.Create();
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
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Population(bump: 1));

        var mode = IncrementalEqualsFull(world, "xx-population");

        Assert.False(mode.Incremental);
        Assert.Equal("a population band input changed", mode.Reason);
        Assert.Equal(3, mode.Recomputed.Count);
    }

    [Fact]
    public void A_band_population_without_a_population_concept_is_reported_and_still_used()
    {
        var world = PlaceWorld.Create();
        var (_, tagged) = world.Run(Day1, null);
        Assert.DoesNotContain(tagged.Issues, i => i.Code == "places.band_concept");

        world.Publish(PlaceWorld.Population(bump: 0, concept: null));
        var (_, untagged) = world.Run(Day1, null);

        Assert.Contains(untagged.Issues, i => i.Code == "places.band_concept" && i.Message.Contains("xx-population/people", StringComparison.Ordinal));
        Assert.NotNull(world.Place("lau", "XX_1").Peers.Band);
    }

    [Fact]
    public void A_rebuilt_population_dataset_with_the_same_version_keeps_the_bands()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Population(bump: 0));

        var mode = IncrementalEqualsFull(world, "xx-population");

        Assert.True(mode.Incremental, mode.Reason);
        Assert.Equal(["xx-population"], mode.Recomputed);
    }

    [Fact]
    public void Changed_boundaries_recompute_the_neighbours_only()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        var factory = new GeometryFactory();
        world.Store.Files["geo/XX/boundaries-nuts3.geojson"] = PlaceWorld.Boundaries(
            [(world.Geography.Matcher.ById("XX1")!, factory.ToGeometry(new Envelope(0, 1, 0, 1))),
             (world.Geography.Matcher.ById("XX2")!, factory.ToGeometry(new Envelope(3, 4, 0, 1)))]);
        world.Publish(PlaceWorld.Waits(bump: 10));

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
        var world = PlaceWorld.Create();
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
    public void A_file_that_changes_after_it_was_checked_stops_the_run_before_it_is_replaced()
    {
        const string path = "places/XX/lau/XX_7.json";
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Waits(bump: 10));
        var reads = 0;
        world.Store.Reading = p =>
        {
            if (p == path && ++reads == 2)
            {
                world.Store.Files[path] = [1, 2, 3];
            }
        };

        var error = Assert.ThrowsAny<Exception>(() => world.Run(Day2, new HashSet<string> { "xx-waits" }));

        Assert.Contains($"{path} changed", error.ToString(), StringComparison.Ordinal);
        Assert.Equal([1, 2, 3], world.Store.Files[path]);
        // The next run finds it out and makes every file again.
        world.Store.Reading = null;
        Assert.False(IncrementalEqualsFull(world).Incremental);
    }

    [Fact]
    public void The_places_code_hash_is_part_of_the_format_so_a_code_change_rebuilds_everything() =>
        Assert.NotEqual(PlaceFilesState.FormatOf("code-a"), PlaceFilesState.FormatOf("code-b"));

    [Fact]
    public void Datasets_are_written_in_catalog_order_whatever_order_the_run_lists_them_in()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        var reversed = world.Copy();
        reversed.Datasets.Reverse();

        Assert.Equal(0, reversed.Run(Day1, null).Result.Written);
    }

    [Fact]
    public void A_place_file_entry_is_read_back_as_its_exact_bytes()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        var bytes = world.Store.Files["places/XX/lau/XX_2.json"];

        var file = PreviousPlaceFile.Read(bytes, new HashSet<string> { "xx-pharmacies" })!;

        var entry = Assert.Single(file.Entries).Value;
        Assert.Equal(world.Datasets.Single(d => d.Id == "xx-pharmacies").Version, entry.Version);
        var text = System.Text.Encoding.UTF8.GetString(bytes);
        Assert.Contains(System.Text.Encoding.UTF8.GetString(entry.Bytes.Span), text, StringComparison.Ordinal);
        Assert.StartsWith("{\"id\":\"xx-pharmacies\"", System.Text.Encoding.UTF8.GetString(entry.Bytes.Span), StringComparison.Ordinal);
        Assert.Equal(world.Place("lau", "XX_2").Peers.Band, file.Band);
        Assert.Null(PreviousPlaceFile.Read("{\"id\":\"X\"}"u8.ToArray(), new HashSet<string>()));
    }

    /// <summary>
    /// Runs the place step incrementally (<paramref name="rebuilt"/> rebuilt in the run) on one copy of the world and in
    /// full on another: the place files and the state must be equal byte for byte, and so must the counts and the issues.
    /// </summary>
    private static PlaceFilesMode IncrementalEqualsFull(PlaceWorld world, params string[] rebuilt)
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

}
