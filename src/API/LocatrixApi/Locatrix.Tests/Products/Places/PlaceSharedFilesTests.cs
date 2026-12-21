using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;
using static Locatrix.Tests.Products.Places.PlaceWorld;

namespace Locatrix.Tests.Products.Places;

/// <summary>
/// The file place files share (contract 5): the credits entries once, and place files that always go with it, whatever changed and wherever a run stopped.
/// </summary>
public class PlaceSharedFilesTests
{
    private const string Contents = "places/XX/contents.json";

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public void The_credits_entries_are_published_once_and_the_figures_of_a_level_stay_in_every_place_file()
    {
        var world = PlaceWorld.Create();
        var files = world.Build(Day1)!.Files;

        Assert.Equal(Contents, files.Contents);
        var place = Encoding.UTF8.GetString(world.Store.Files["places/XX/lau/XX_2.json"]);
        Assert.Contains("\"contentsPath\":\"places/XX/contents.json\"", place, StringComparison.Ordinal);
        Assert.Contains("\"of\":59", place, StringComparison.Ordinal);
        Assert.DoesNotContain("\"title\"", place, StringComparison.Ordinal);
        Assert.Equal([Contents], world.Store.List("places/XX").Where(p => p.Count(c => c == '/') == 2 && !p.EndsWith(".state.json", StringComparison.Ordinal)));

        // It can be passed on alone: its sources, attribution, licence and disclaimer are in it.
        using var file = JsonDocument.Parse(world.Store.Files[Contents]);
        Assert.Equal(ContractVersion.Current, file.RootElement.GetProperty("schemaVersion").GetInt32());
        Assert.NotEqual(0, file.RootElement.GetProperty("sources").GetArrayLength());
        Assert.NotEqual("", file.RootElement.GetProperty("attribution").GetString());
        Assert.NotEqual("", file.RootElement.GetProperty("disclaimer").GetString());
        Assert.Equal("ODbL-1.0", Shared(world).Contents.Single(c => c.Id == "xx-pharmacies").Licence!.Id);
    }

    [Fact]
    public void A_change_in_one_dataset_rewrites_only_the_place_files_that_hold_it()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Waits(bump: 10)); // UATs 1–59 only

        var (result, _) = world.Run(Day2, new HashSet<string> { "xx-waits" });

        Assert.Equal((59, 4), (result.Written, result.Unchanged)); // not U60, the counties or the country
        EveryPlaceGoesWithTheSharedContents(world);
        Assert.Equal(["xx-pharmacies", "xx-population", "xx-waits"], Shared(world).Contents.Select(c => c.Id)); // no old entry left
    }

    [Fact]
    public void Another_rounding_of_the_average_without_a_new_dataset_version_changes_the_place_files()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        PlaceDataset Waits() => world.Place("lau", "XX_2").Datasets.Single(d => d.Id == "xx-waits");
        var before = Waits();
        var at = world.Datasets.FindIndex(d => d.Id == "xx-waits");
        world.Datasets[at] = world.Datasets[at] with { Indicators = [world.Datasets[at].Indicators[0] with { Decimals = 3 }] };

        world.Run(Day2, new HashSet<string>());

        Assert.Equal(before.Version, Waits().Version);
        Assert.NotEqual(before.Indicators[0].Latest!.Average, Waits().Indicators[0].Latest!.Average);
        EveryPlaceGoesWithTheSharedContents(world);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(20)]
    [InlineData(60)]
    [InlineData(61)]
    public void A_run_stopped_anywhere_leaves_every_place_file_with_its_own_shared_entries_and_the_next_run_finishes(int writes)
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        world.Publish(PlaceWorld.Waits(bump: 10));
        var expected = world.Copy();
        expected.Run(Day2, null);

        world.Store.Writes.Clear();
        world.Store.FailAfter = writes;
        Assert.ThrowsAny<Exception>(() => world.Run(Day2, new HashSet<string> { "xx-waits" }));
        EveryPlaceGoesWithTheSharedContents(world);

        // Stopped once more by a further change, so files of three states lie side by side.
        world.Store.FailAfter = null;
        world.Publish(PlaceWorld.Waits(bump: 5));
        world.Store.Writes.Clear();
        world.Store.FailAfter = 10;
        Assert.ThrowsAny<Exception>(() => world.Run(Day2, new HashSet<string> { "xx-waits" }));
        EveryPlaceGoesWithTheSharedContents(world);

        world.Store.FailAfter = null;
        world.Publish(PlaceWorld.Waits(bump: 10));
        world.Run(Day2, new HashSet<string> { "xx-waits" });
        EveryPlaceGoesWithTheSharedContents(world);
        Assert.Equal(expected.Store.Files[Contents], world.Store.Files[Contents]);
    }

    [Fact]
    public void Files_of_the_contract_before_are_all_written_anew()
    {
        var world = PlaceWorld.Create();
        world.Build(Day1);
        foreach (var path in world.PlaceFiles().Keys.Where(p => !p.Contains("/.state", StringComparison.Ordinal)))
        {
            // As contract 4 wrote them: everything in the place file, and a version that hashes that content.
            var id = Path.GetFileNameWithoutExtension(path);
            world.Store.Files[path] = Encoding.UTF8.GetBytes(
                $$"""{"schemaVersion":4,"id":"{{id}}","version":"20261201-aaaaaaaa","contents":[],"peers":{"count":1},"neighbours":[],"datasets":[],"missing":[]}""");
        }

        var (result, _) = world.Run(Day2, new HashSet<string>());

        Assert.False(result.Mode.Incremental);
        EveryPlaceGoesWithTheSharedContents(world);
        Assert.All(world.PlaceFiles().Where(f => !f.Key.Contains("/.state", StringComparison.Ordinal)),
            f => Assert.StartsWith("{\"schemaVersion\":5,", Encoding.UTF8.GetString(f.Value), StringComparison.Ordinal));
    }

    [Fact]
    public void A_file_next_to_the_shared_one_that_the_layout_does_not_have_is_deleted()
    {
        var world = PlaceWorld.Create();
        world.Store.Files["places/XX/figures-nuts2.json"] = [1];

        world.Build(Day1);

        Assert.False(world.Store.Exists("places/XX/figures-nuts2.json"));
        Assert.True(world.Store.Exists("places/XX/.state.json"));
    }

    [Fact]
    public void A_note_about_one_level_goes_only_with_places_of_that_level_that_have_the_indicator()
    {
        var formula = new IndicatorDefinition("rate", "Rate", "", "%", Aggregation.None, 1, []) with { Formula = "a ÷ b" };
        var sum = new IndicatorDefinition("people", "People", "", "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3, GeoLevels.Country]);
        var world = PlaceWorld.Create();
        var dataset = world.Datasets[0] with { Indicators = [sum, formula] };

        var entry = PlaceCredits.Entry(dataset, BusinessLogic.Core.Publishing.ArtifactPublisher.Sources,
            new Dictionary<string, string> { [GeoLevels.Nuts3] = "County" }, new BusinessLogic.Core.Pipeline.IssueLog());

        Assert.Equal(
            [
                new PlaceContentNote("people", GeoLevels.Nuts3, "People: County values computed by Locatrix as sums of smaller areas"),
                new PlaceContentNote("people", GeoLevels.Country, "People: country values computed by Locatrix as sums of smaller areas"),
                new PlaceContentNote("rate", null, "Rate: computed by Locatrix: a ÷ b"),
            ],
            entry.Computed!);
    }

    private static void EveryPlaceGoesWithTheSharedContents(PlaceWorld world)
    {
        // WholePlace.Read fails on an entry that is not there, and on two that are.
        var places = world.PlaceFiles().Keys.Where(p => p.Count(c => c == '/') == 3).ToList();
        Assert.Equal(63, places.Count);
        Assert.All(places, p => WholePlace.Read(world.Store.Files, p));
    }

    private static PlaceContents Shared(PlaceWorld world) => JsonSerializer.Deserialize<PlaceContents>(world.Store.Files[Contents], Web)!;
}
