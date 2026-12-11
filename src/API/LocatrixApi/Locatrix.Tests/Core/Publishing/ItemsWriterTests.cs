using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>The records behind counts are published only when they add up to the published values (ADR-0083).</summary>
public sealed class ItemsWriterTests : IDisposable
{
    private readonly string dir = Path.Combine(Path.GetTempPath(), "locatrix-items-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(dir))
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    private static readonly IReadOnlyList<Observation> Counts =
    [
        new("museums", "RO_1017", "2025", 2),
        new("museums", "RO_1213", "2025", 0, "unlisted"),
        new("museums", "RO_179132", "2025", 1),
        // County and country sums: not checked against the records, which are given per UAT.
        new("museums", "RO121", "2025", 2),
        new("museums", "RO", "2025", 3),
    ];

    private static ItemEntry Entry(string place, params CountedItem[] items) => new("museums", place, "2025", items);

    private static readonly ItemEntry[] Matching =
    [
        Entry("RO_179132", new CountedItem("Muzeul Național de Artă", new Dictionary<string, string> { [ItemFields.Kind] = "Artă" })),
        Entry("RO_1017", new CountedItem("Muzeul Național al Unirii"), new CountedItem(null, Ref: "42")),
    ];

    [Fact]
    public void Records_that_add_up_are_published_with_the_dataset_its_version_and_credits()
    {
        var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
        var issues = new IssueLog();

        var entry = publisher.PublishDataset(new DatasetResult("test", Output(Counts, Matching), issues), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        Assert.Equal("datasets/test/items/", entry.Items!.Path);
        Assert.Equal(["museums"], entry.Items.Indicators);
        Assert.Equal(3, entry.Items.Count);
        // One file per indicator and county: a town's records go to its county's file.
        Assert.Equal(["RO121", "RO321"], entry.Items.Parts["museums"]);
        using var file = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(dir, "datasets/test/items/museums.RO121.json")));
        var root = file.RootElement;
        Assert.Equal(["schemaVersion", "datasetId", "version", "attribution", "sources", "contents", "disclaimer", "entries"],
            root.EnumerateObject().Select(p => p.Name).Where(n => n != "licence"));
        Assert.Equal(entry.Version, root.GetProperty("version").GetString());
        var entries = root.GetProperty("entries").EnumerateArray().ToList();
        Assert.Equal(["RO_1017"], entries.Select(e => e.GetProperty("place").GetString()));
        Assert.Equal("""{"ref":"42"}""", entries[0].GetProperty("items")[1].GetRawText());
        using var other = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(dir, "datasets/test/items/museums.RO321.json")));
        Assert.Equal("Artă", other.RootElement.GetProperty("entries")[0].GetProperty("items")[0].GetProperty("fields").GetProperty("kind").GetString());
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ItemsPublished);
        Assert.Null(publisher.PublishedProblem(entry));

        File.Delete(Path.Combine(dir, "datasets/test/items/museums.RO321.json"));
        Assert.Equal("published file missing: datasets/test/items/museums.RO321.json", publisher.PublishedProblem(entry));
    }

    [Fact]
    public void A_record_list_changes_the_dataset_version()
    {
        var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
        var renamed = Matching.Select(e => e.Place == "RO_179132" ? Entry("RO_179132", new CountedItem("Muzeul Național de Artă al României")) : e).ToArray();

        var a = publisher.PublishDataset(new DatasetResult("test", Output(Counts, Matching), new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;
        var b = publisher.PublishDataset(new DatasetResult("test", Output(Counts, renamed), new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;
        var none = publisher.PublishDataset(new DatasetResult("test", Output(Counts, null), new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        Assert.NotEqual(a.Version, b.Version);
        Assert.Null(none.Items);
        Assert.Empty(Directory.Exists(Path.Combine(dir, "datasets/test/items")) ? Directory.GetFiles(Path.Combine(dir, "datasets/test/items")) : []);
    }

    [Theory]
    [InlineData("short")]
    [InlineData("extra")]
    [InlineData("unpublished")]
    [InlineData("indicator")]
    [InlineData("field")]
    [InlineData("weight")]
    public void Records_that_do_not_add_up_are_not_published_and_the_report_says_where(string fault)
    {
        var geography = TestGeography.Create();
        var issues = new IssueLog();
        ItemEntry[] entries = fault switch
        {
            "short" => [Matching[0], Entry("RO_1017", new CountedItem("Only one"))],
            "extra" => [.. Matching, Entry("RO_1213", new CountedItem("Not counted"))],
            "unpublished" => [.. Matching, new ItemEntry("museums", "RO_1017", "2024", [new CountedItem("Old")])],
            "indicator" => [.. Matching, new ItemEntry("other", "RO_1017", "2025", [new CountedItem("x")])],
            "field" => [Matching[0], Entry("RO_1017", new CountedItem("a", new Dictionary<string, string> { ["colour"] = "red" }), new CountedItem("b"))],
            _ => [Matching[0], Entry("RO_1017", new CountedItem("a", Weight: 2), new CountedItem("b", Weight: 0))],
        };

        var checkedItems = ItemsWriter.Check(Draft(), Counts, entries, geography, issues);

        Assert.Null(checkedItems);
        var warning = Assert.Single(issues.Issues, i => i.Code == IssueCodes.ItemsMismatch);
        Assert.Contains("no record list was published", warning.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Weights_add_up_to_a_count_that_is_not_one_per_record()
    {
        IReadOnlyList<Observation> rooms = [new("museums", "RO_1017", "2025", 30), new("museums", "RO_1213", "2025", 0)];
        var issues = new IssueLog();

        var checkedItems = ItemsWriter.Check(Draft(), rooms, [Entry("RO_1017", new CountedItem("Hotel A", Weight: 18), new CountedItem("Hotel B", Weight: 12))], TestGeography.Create(), issues);

        Assert.NotNull(checkedItems);
        Assert.Equal(2, checkedItems.Count);
        Assert.Empty(issues.Issues);
    }

    private static DatasetDraft Draft() =>
        new("test", "Test", "", Categories.Heritage, [], [], TemporalResolution.Snapshot, "When republished",
            [new IndicatorDefinition("museums", "Museums", "", "museums", Aggregation.Sum, 0, [])], [], DateTimeOffset.UnixEpoch, null, []);

    private static DatasetBuildOutput Output(IReadOnlyList<Observation> observations, IReadOnlyList<ItemEntry>? items) =>
        new(Draft(), observations, items);
}
