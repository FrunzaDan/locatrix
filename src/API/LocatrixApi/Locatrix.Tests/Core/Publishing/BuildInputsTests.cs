using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>ADR-0038, 2026-12-04 amendment: the build report's source file lists live in <c>build-inputs.json</c>.</summary>
public class BuildInputsTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly DateTimeOffset Built = DateTimeOffset.Parse("2026-12-04T04:05:14Z", System.Globalization.CultureInfo.InvariantCulture);

    private static readonly InputFile[] Files =
    [
        new("ins-tempo", "https://example.org/matrix", "aaa"),
        new("ins-tempo", "https://example.org/pivot", "bbb", "{\"q\":1}"),
    ];

    private static readonly BuildReport Full = new(ContractVersion.Current, Built,
    [
        Step("geography", null),
        Step("ro-water", new StepInputs("hash-a", Built, Files) { Code = "code-a", Geography = "geo-a" }),
        Step("boundaries-lau", new StepInputs("hash-b", Built, [])),
    ]);

    [Fact]
    public void Split_and_merge_round_trip_through_the_published_bytes()
    {
        var store = new Store();
        var publisher = new ArtifactPublisher(store);

        publisher.PublishReport(Full);
        var read = publisher.ReadPreviousReport()!;

        Assert.DoesNotContain("\"files\"", System.Text.Encoding.UTF8.GetString(store.Files["build-report.json"]), StringComparison.Ordinal);
        Assert.Equal(Json(Full), Json(read));
        var sidecar = PublishedBuildInputs.Parse(store.Files[BuildInputs.FileName])!;
        Assert.Equal(BuildInputs.CurrentSchemaVersion, sidecar.SchemaVersion);
        Assert.Equal([("ro-water", "hash-a", 2), ("boundaries-lau", "hash-b", 0)], sidecar.Steps.Select(e => (e.Id, e.Hash, e.Files.Count)));

        // The same report gives the same sidecar bytes: it holds no time.
        var first = store.Files[BuildInputs.FileName];
        publisher.PublishReport(Full with { GeneratedAt = Built.AddDays(1) });
        Assert.Equal(first, store.Files[BuildInputs.FileName]);
    }

    [Fact]
    public void A_missing_or_mismatched_entry_leaves_the_step_without_files_and_an_old_report_keeps_its_own()
    {
        var (report, sidecar) = PublishedBuildInputs.Split(Full);

        // No sidecar: the fingerprints stay, the lists do not (the steps run once).
        var bare = PublishedBuildInputs.Merge(report, null);
        Assert.All(bare.Steps.Where(s => s.Inputs is not null), s => Assert.Null(s.Inputs!.Files));

        // An entry for another fingerprint of the step is not used.
        var other = sidecar with { Steps = [.. sidecar.Steps.Select(e => e.Id == "ro-water" ? e with { Hash = "hash-old" } : e)] };
        var merged = PublishedBuildInputs.Merge(report, other);
        Assert.Null(merged.Steps.Single(s => s.Id == "ro-water").Inputs!.Files);
        Assert.Empty(merged.Steps.Single(s => s.Id == "boundaries-lau").Inputs!.Files!);

        // A report written before the sidecar carries its lists: they are kept, whatever a sidecar says.
        var old = PublishedBuildInputs.Merge(Full, new BuildInputs(1, [new StepInputFiles("ro-water", "hash-a", [])]));
        Assert.Equal(2, old.Steps.Single(s => s.Id == "ro-water").Inputs!.Files!.Count);
    }

    [Fact]
    public void A_broken_sidecar_stops_the_build_and_says_what_to_do()
    {
        var error = Assert.Throws<InvalidDataException>(() => PublishedBuildInputs.Parse("{\"schemaVersion\":1}"u8.ToArray()));
        Assert.Contains("delete it and every step runs once", error.Message, StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => PublishedBuildInputs.Parse("not json"u8.ToArray()));
        Assert.Null(PublishedBuildInputs.Parse(null));
    }

    private static BuildStepResult Step(string id, StepInputs? inputs) =>
        new(id, "dataset", DatasetStatus.Published, Built, 5, 1, 1, []) { Inputs = inputs };

    private static string Json(BuildReport report) => JsonSerializer.Serialize(report, Web);

    private sealed class Store : Locatrix.BusinessLogic.Core.Abstractions.IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
