using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Core.Pipeline;

public class BoundaryInputsTests
{
    private static readonly DateTimeOffset Built = DateTimeOffset.Parse("2026-12-04T04:05:14Z", System.Globalization.CultureInfo.InvariantCulture);
    private static readonly DateTimeOffset Now = Built.AddHours(1);
    private static readonly string[] Files = ["geo/RO/boundaries-lau.geojson", "geo/RO/boundaries-lau.pmtiles", "geo/RO/bounds-lau.json"];

    private readonly RawRequest[] _requests =
    [
        new("ancpi", "https://example.org/count", null, new RawFile("https://example.org/count", "/x/1", "aaa", Built, true)),
        new("ancpi", "https://example.org/page0", null, new RawFile("https://example.org/page0", "/x/2", "bbb", Built, true)),
    ];

    [Fact]
    public async Task Same_code_geography_and_cached_files_keep_the_published_level()
    {
        var geography = TestGeography.Create();
        var previous = Step(BoundaryInputs.Record(geography, _requests, Built));

        var kept = (await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, BoundaryInputs.GeographyHash(geography),
            new Cache(_requests), Files, _ => true, Now, TestContext.Current.CancellationToken)).Kept;

        Assert.NotNull(kept);
        Assert.Equal(Now, kept.StartedAt);
        Assert.Equal(previous.Inputs, kept.Inputs);
        Assert.Equal(["geo.boundaries", IssueCodes.BuildUnchanged], kept.Issues.Select(i => i.Code));
        Assert.Contains("Unchanged since 2026-12-04 04:05 UTC", kept.Issues[^1].Message, StringComparison.Ordinal);

        // Kept again: one "unchanged" note, still dated from the build that made the files.
        var again = (await BoundaryInputs.UnchangedAsync(kept, false, BoundaryInputs.CodeVersion, BoundaryInputs.GeographyHash(geography),
            new Cache(_requests), Files, _ => true, Now.AddDays(1), TestContext.Current.CancellationToken)).Kept;
        Assert.Single(again!.Issues, i => i.Code == IssueCodes.BuildUnchanged);
        Assert.Contains("2026-12-04 04:05", again.Issues[^1].Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Anything_different_or_missing_rebuilds()
    {
        var geography = TestGeography.Create();
        var hash = BoundaryInputs.GeographyHash(geography);
        var previous = Step(BoundaryInputs.Record(geography, _requests, Built));
        var ct = TestContext.Current.CancellationToken;
        var changedFile = _requests.Select((r, i) => i == 1 ? r with { File = r.File with { Sha256 = "ccc" } } : r).ToArray();

        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, forced: true, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, false, "other code", hash, new Cache(_requests), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, "other geography", new Cache(_requests), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache(changedFile), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache([]), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, f => !f.EndsWith(".pmtiles", StringComparison.Ordinal), Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous with { Inputs = null }, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous with { Inputs = previous.Inputs! with { Files = null } }, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous with { Status = DatasetStatus.Failed }, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, _ => true, Now, ct)).Kept);
        Assert.Null((await BoundaryInputs.UnchangedAsync(null, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, _ => true, Now, ct)).Kept);
    }

    [Fact]
    public async Task The_runner_call_reads_the_levels_files_from_the_previous_catalog()
    {
        var geography = TestGeography.Create();
        var previous = Step(BoundaryInputs.Record(geography, _requests, Built));
        var country = new CountryInfo("RO", "Romania", "SIRUTA", [], "geo/RO/entities.json",
            new Dictionary<string, string> { ["lau"] = Files[0] }, new Dictionary<string, string> { ["lau"] = "ancpi-uat" }, [20, 43, 30, 48],
            new Dictionary<string, BoundaryTiles> { ["lau"] = new(Files[1], "lau", 0, 10, Files[2]) });
        var asked = new List<string>();

        var kept = (await BoundaryInputs.UnchangedAsync(previous, false, geography, "lau", country, new Cache(_requests),
            f => { asked.Add(f); return true; }, Now, TestContext.Current.CancellationToken)).Kept;

        Assert.NotNull(kept);
        Assert.Equal(Files, asked);
        Assert.Null((await BoundaryInputs.UnchangedAsync(previous, false, geography, "lau", null, new Cache(_requests), _ => true, Now, TestContext.Current.CancellationToken)).Kept);
    }

    [Fact]
    public void The_code_version_hashes_the_boundary_sources_by_content_and_relative_path_not_the_build()
    {
        // Not the assembly's build id (MVID): a deterministic build embeds the checkout's absolute PDB path in it, so the
        // same sources in another folder (every agent clone) counted as changed code and rebuilt every level.
        var mvid = typeof(BoundaryInputs).Assembly.ManifestModule.ModuleVersionId.ToString("N");
        Assert.DoesNotContain(mvid, BoundaryInputs.CodeVersion, StringComparison.Ordinal);
        var nts = typeof(NetTopologySuite.Geometries.Geometry).Assembly.GetName().Version!.ToString();
        Assert.Equal($"{StepCode.SharedHash}|{nts}|contract {ContractVersion.Current}", BoundaryInputs.CodeVersion);

        // The hashed files are named relative to the solution folder, so a checkout elsewhere hashes the same text.
        Assert.All(StepCode.Files, f => Assert.False(Path.IsPathRooted(f.Path) || f.Path.Contains(':', StringComparison.Ordinal), f.Path));

        // Everything the levels are made from: the builders, coverage, GeoJSON and tiling code, the publisher and the boundary step.
        var covered = StepCode.SharedFiles(StepCode.Files, PipelineModules.All);
        var paths = covered.Select(f => f.Path).ToList();
        Assert.Contains("Locatrix.BusinessLogic/Countries/RO/Geography/UatBoundaryBuilder.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Countries/RO/Geography/CountyBoundaryBuilder.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Countries/RO/Geography/RegionBoundaryBuilder.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Core/Geography/BoundaryTiling.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Core/Geography/BoundaryArtifact.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Core/Tiles/VectorTiler.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Core/Publishing/PublishedCredits.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Core/Pipeline/Steps/BoundaryLevelStep.cs", paths);
        Assert.Contains("Locatrix.BusinessLogic/Core/Overlays/OverlayTiling.cs", paths);
        Assert.Contains("Locatrix.DataAccess/Artifacts/ArtifactFileStore.cs", paths);
        Assert.Contains("Directory.Packages.props", paths);
        Assert.Contains("Locatrix.BusinessLogic/Sources/Ckan/CkanClient.cs", paths); // the boundary builders' client
        // A dataset or overlay edit does not rebuild the boundaries.
        Assert.DoesNotContain(paths, p => p.StartsWith("Locatrix.BusinessLogic/Countries/RO/Sources/", StringComparison.Ordinal));
        Assert.DoesNotContain("Locatrix.BusinessLogic/Sources/Osm/OsmPoiSource.cs", paths);

        // The same files give the same hash; an edit to a boundary source changes it.
        var runtime = Environment.Version.ToString();
        Assert.Equal(StepCode.SharedHash, StepCode.Hash(covered, runtime));
        var edited = covered.Select(f => f.Path.EndsWith("/UatBoundaryBuilder.cs", StringComparison.Ordinal) ? (f.Path, Sha256: "edited") : f).ToList();
        Assert.NotEqual(StepCode.SharedHash, StepCode.Hash(edited, runtime));
    }

    [Fact]
    public async Task A_level_kept_since_before_the_amendment_records_its_published_files_then_an_unchanged_one_stays_kept()
    {
        var geography = TestGeography.Create();
        var hash = BoundaryInputs.GeographyHash(geography);
        var files = PublishedBytes();
        var hasher = new PartHasher(files.GetValueOrDefault);
        var ct = TestContext.Current.CancellationToken;
        var previous = Step(BoundaryInputs.Record(geography, _requests, Built));
        Assert.Null(previous.Inputs!.Outputs);

        var first = (await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, files.ContainsKey, Now, ct, hasher)).Kept!;
        Assert.Equal(Files.Order(StringComparer.Ordinal), first.Inputs!.Outputs!.Select(f => f.Path));
        Assert.Equal(Sha(files[Files[0]]), first.Inputs.Outputs!.Single(f => f.Path == Files[0]).Sha256);
        Assert.Equal(previous.Inputs.Hash, first.Inputs.Hash);

        var again = await BoundaryInputs.UnchangedAsync(first, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, files.ContainsKey, Now.AddDays(1), ct, hasher);
        Assert.NotNull(again.Kept);
        Assert.Same(first.Inputs.Outputs, again.Kept.Inputs!.Outputs);
        Assert.Empty(again.Damaged);
        Assert.Equal(6L, hasher.Files);
    }

    [Fact]
    public async Task A_boundary_file_cut_short_rebuilds_the_level_and_names_the_file_to_delete()
    {
        var geography = TestGeography.Create();
        var hash = BoundaryInputs.GeographyHash(geography);
        var files = PublishedBytes();
        var hasher = new PartHasher(files.GetValueOrDefault);
        var ct = TestContext.Current.CancellationToken;
        var previous = Recorded(geography, files, hasher);
        files[Files[0]] = files[Files[0]][..10];

        var decision = await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, files.ContainsKey, Now, ct, hasher);

        Assert.Null(decision.Kept);
        Assert.Equal([Files[0]], decision.Damaged);
        Assert.StartsWith("published part changed since it was published (cut short or edited): geo/RO/boundaries-lau.geojson", decision.Reason, StringComparison.Ordinal);
        Assert.Equal(PartHasher.ChangedCode, decision.RunIssue!.Code);
    }

    [Fact]
    public async Task A_missing_tile_archive_rebuilds_the_level_whether_the_catalog_lists_it_or_only_the_record_does()
    {
        var geography = TestGeography.Create();
        var hash = BoundaryInputs.GeographyHash(geography);
        var files = PublishedBytes();
        var hasher = new PartHasher(files.GetValueOrDefault);
        var ct = TestContext.Current.CancellationToken;
        var previous = Recorded(geography, files, hasher);
        files.Remove(Files[1]);

        // Listed in the catalog: the existence check finds it gone.
        var listed = await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), Files, files.ContainsKey, Now, ct, hasher);
        Assert.Null(listed.Kept);
        Assert.Equal("published file missing: geo/RO/boundaries-lau.pmtiles", listed.Reason);

        // Only recorded (a catalog that lost the tiles entry): the re-hash finds it gone.
        var recorded = await BoundaryInputs.UnchangedAsync(previous, false, BoundaryInputs.CodeVersion, hash, new Cache(_requests), [Files[0], Files[2]], files.ContainsKey, Now, ct, hasher);
        Assert.Null(recorded.Kept);
        Assert.Equal("published part missing: geo/RO/boundaries-lau.pmtiles (1 of 3 parts)", recorded.Reason);
        Assert.Empty(recorded.Damaged);
        Assert.Equal(PartHasher.ChangedCode, recorded.RunIssue!.Code);
    }

    [Fact]
    public void Dependents_follow_the_published_bytes_not_the_inputs()
    {
        var geography = TestGeography.Create();
        var files = PublishedBytes();
        var hasher = new PartHasher(files.GetValueOrDefault);
        var step = Recorded(geography, files, hasher);

        // Rebuilt from other source files into the same bytes: the same version, so the place files and clusters are kept.
        var otherInputs = Step(BoundaryInputs.Record(geography, [_requests[0]], Now) with { Outputs = step.Inputs!.Outputs });
        Assert.NotEqual(step.Inputs.Hash, otherInputs.Inputs!.Hash);
        Assert.Equal(BoundaryInputs.PublishedVersion(step), BoundaryInputs.PublishedVersion(otherInputs));

        // Other bytes: another version; no record (a failed level): none, and the dependents run.
        files[Files[2]] = Bytes("""{"bounds":"other"}""");
        var changed = Step(step.Inputs with { Outputs = hasher.Hash(Files, TestContext.Current.CancellationToken) });
        Assert.NotEqual(BoundaryInputs.PublishedVersion(step), BoundaryInputs.PublishedVersion(changed));
        Assert.Null(BoundaryInputs.PublishedVersion(step with { Inputs = null }));
        Assert.Null(BoundaryInputs.PublishedVersion(null));
    }

    private BuildStepResult Recorded(GeographyReference geography, Dictionary<string, byte[]> files, PartHasher hasher) =>
        Step(BoundaryInputs.Record(geography, _requests, Built) with { Outputs = hasher.Hash(Files, TestContext.Current.CancellationToken) });

    private static Dictionary<string, byte[]> PublishedBytes() => new(StringComparer.Ordinal)
    {
        [Files[0]] = Bytes("""{"type":"FeatureCollection","features":[{"type":"Feature","id":"RO1"}]}"""),
        [Files[1]] = [0x50, 0x4D, 0x54, 0x69, 0x6C, 0x65, 0x73, 3, 1, 2, 3, 4, 5, 6, 7, 8],
        [Files[2]] = Bytes("""{"RO1":[20,43,21,44]}"""),
    };

    private static byte[] Bytes(string text) => System.Text.Encoding.UTF8.GetBytes(text);

    private static string Sha(byte[] bytes) => Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(bytes));

    private static BuildStepResult Step(StepInputs inputs) =>
        new("boundaries-lau", "boundaries", DatasetStatus.Published, Built, 8000, 3181, 3181,
            [new BuildIssue(IssueSeverity.Info, "geo.boundaries", "3181 UAT polygons")])
        { Inputs = inputs };

    private sealed class Cache(IReadOnlyList<RawRequest> cached) : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            Task.FromResult(cached.FirstOrDefault(r => r.SourceId == sourceId && r.Url == url && r.Body == jsonBody)?.File);
    }
}
