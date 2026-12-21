using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>ADR-0038: a step's fingerprint, the keep-or-run decision and old reports (code hashes: StepCodeTests).</summary>
public class StepFingerprintTests
{
    private static readonly DateTimeOffset Built = DateTimeOffset.Parse("2026-12-04T04:05:14Z", System.Globalization.CultureInfo.InvariantCulture);
    private static readonly DateTimeOffset Now = Built.AddHours(1);
    private static readonly string[] Published = ["datasets/x/observations.json"];
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly FingerprintParts Parts = new("code-a", "geo-a")
    {
        Spec = "spec-a",
        Datasets = new Dictionary<string, string> { ["population"] = "20261204-aaaaaaaa" },
        Other = new Dictionary<string, string> { ["year"] = "2026" },
    };

    private readonly RawRequest[] _requests =
    [
        new("ins-tempo", "https://example.org/matrix", null, new RawFile("https://example.org/matrix", "/x/1", "aaa", Built, true)),
        new("ins-tempo", "https://example.org/pivot", "{\"q\":1}", new RawFile("https://example.org/pivot", "/x/2", "bbb", Built, true)),
    ];

    [Fact]
    public void Every_part_flips_the_hash()
    {
        var files = StepFingerprint.Record(Parts, _requests, Built).Files!;
        var hash = StepFingerprint.Hash(Parts, files);

        Assert.Equal(hash, StepFingerprint.Hash(Parts with { }, [.. files.Reverse()]));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts, [files[0], files[1] with { Sha256 = "ccc" }]));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts, [files[0]]));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts with { Code = "code-b" }, files));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts with { Spec = "spec-b" }, files));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts with { Spec = null }, files));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts with { Geography = "geo-b" }, files));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts with { Datasets = new Dictionary<string, string> { ["population"] = "20261205-bbbbbbbb" } }, files));
        Assert.NotEqual(hash, StepFingerprint.Hash(Parts with { Other = new Dictionary<string, string> { ["year"] = "2027" } }, files));
    }

    [Fact]
    public async Task Same_inputs_keep_the_step_and_say_since_when()
    {
        var previous = Step(StepFingerprint.Record(Parts, _requests, Built));

        var decision = await Decide(previous, Parts, new Cache(_requests));

        var kept = Assert.IsType<BuildStepResult>(decision.Kept);
        Assert.Equal(Built, kept.KeptSince);
        Assert.Equal(Now, kept.StartedAt);
        Assert.Equal(previous.Inputs, kept.Inputs);
        Assert.Equal(["source.edition", IssueCodes.BuildUnchanged], kept.Issues.Select(i => i.Code));
        Assert.Contains("Kept: unchanged since 2026-12-04 04:05 UTC", kept.Issues[^1].Message, StringComparison.Ordinal);
        Assert.Equal("kept (unchanged since 2026-12-04 04:05 UTC)", decision.Reason);

        // Kept again a day later: one note, still dated from the build that made the files.
        var again = await StepFingerprint.DecideAsync(kept, Parts, new Cache(_requests), Published, _ => true, Now.AddDays(1), TestContext.Current.CancellationToken);
        Assert.Equal(Built, again.Kept!.KeptSince);
        Assert.Single(again.Kept.Issues, i => i.Code == IssueCodes.BuildUnchanged);
    }

    [Fact]
    public async Task Anything_different_or_missing_runs_the_step_and_says_why()
    {
        var previous = Step(StepFingerprint.Record(Parts, _requests, Built));
        var changedFile = _requests.Select((r, i) => i == 1 ? r with { File = r.File with { Sha256 = "ccc" } } : r).ToArray();

        Assert.Equal("code changed", (await Decide(previous, Parts with { Code = "code-b" }, new Cache(_requests))).Reason);
        Assert.Equal("spec file changed", (await Decide(previous, Parts with { Spec = "spec-b" }, new Cache(_requests))).Reason);
        Assert.Equal("geography changed", (await Decide(previous, Parts with { Geography = "geo-b" }, new Cache(_requests))).Reason);
        Assert.Equal("input datasets changed: population",
            (await Decide(previous, Parts with { Datasets = new Dictionary<string, string> { ["population"] = "20261205-bbbbbbbb" } }, new Cache(_requests))).Reason);
        Assert.Equal("changed: year", (await Decide(previous, Parts with { Other = new Dictionary<string, string> { ["year"] = "2027" } }, new Cache(_requests))).Reason);
        Assert.StartsWith("source file changed: https://example.org/pivot", (await Decide(previous, Parts, new Cache(changedFile))).Reason, StringComparison.Ordinal);
        Assert.StartsWith("source file not in the raw cache", (await Decide(previous, Parts, new Cache([]))).Reason, StringComparison.Ordinal);
        Assert.Equal("its last build was failed", (await Decide(previous with { Status = DatasetStatus.Failed }, Parts, new Cache(_requests))).Reason);
        Assert.Equal("not built before", (await Decide(null, Parts, new Cache(_requests))).Reason);
        Assert.Equal("no fingerprint recorded yet", (await Decide(previous with { Inputs = null }, Parts, new Cache(_requests))).Reason);
        Assert.Equal("no source file list recorded (no build-inputs.json entry for its fingerprint)",
            (await Decide(previous with { Inputs = previous.Inputs! with { Files = null } }, Parts, new Cache(_requests))).Reason);

        var missing = await StepFingerprint.DecideAsync(previous, Parts, new Cache(_requests), Published, _ => false, Now, TestContext.Current.CancellationToken);
        Assert.Equal("published file missing: datasets/x/observations.json", missing.Reason);
        var none = await StepFingerprint.DecideAsync(previous, Parts, new Cache(_requests), [], _ => true, Now, TestContext.Current.CancellationToken);
        Assert.Null(none.Kept);
    }

    [Fact]
    public async Task Old_reports_read_and_their_steps_run_once()
    {
        // A dataset step written before ADR-0038 (no inputs) and a boundary step of ADR-0034 (inputs without a code hash).
        const string json = """
            {"generatedAt":"2026-12-04T09:00:00+00:00","steps":[
              {"id":"ro-population","kind":"dataset","status":"published","startedAt":"2026-12-04T09:00:00+00:00","durationMs":5,"rowsRead":1,"rowsPublished":1,"issues":[]},
              {"id":"boundaries-lau","kind":"boundaries","status":"published","startedAt":"2026-12-04T09:00:00+00:00","durationMs":5,"rowsRead":1,"rowsPublished":1,"issues":[],
               "inputs":{"hash":"abc","builtAt":"2026-12-04T09:00:00+00:00","files":[{"source":"ancpi","url":"https://example.org/count","sha256":"aaa"}]}}]}
            """;
        var report = JsonSerializer.Deserialize<BuildReport>(json, Web)!;

        Assert.Null(report.Steps[0].Inputs);
        Assert.Null(report.Steps[0].KeptSince);
        Assert.Null(report.Steps[1].Inputs!.Code);
        Assert.Equal("no fingerprint recorded yet", (await Decide(report.Steps[0], Parts, new Cache(_requests))).Reason);
        Assert.Equal("no fingerprint recorded yet", (await Decide(report.Steps[1], Parts, new Cache(_requests))).Reason);

        // A new step round-trips with its fingerprint parts; null parts are not written.
        var step = Step(StepFingerprint.Record(Parts with { Spec = null }, _requests, Built)) with { KeptSince = Built };
        var written = JsonSerializer.Serialize(step, Web);
        Assert.DoesNotContain("\"spec\"", written, StringComparison.Ordinal);
        var read = JsonSerializer.Deserialize<BuildStepResult>(written, Web)!;
        Assert.Equal((step.KeptSince, step.Inputs!.Hash, step.Inputs.Code, "20261204-aaaaaaaa"),
            (read.KeptSince, read.Inputs!.Hash, read.Inputs.Code, read.Inputs.Datasets!["population"]));
        Assert.Equal(step.Inputs.Files, read.Inputs.Files);
    }

    [Fact]
    public void A_failed_request_counts_until_a_retry_gets_the_file_and_not_found_never_counts()
    {
        using var scope = RawRequestLog.Begin();
        var log = scope.Log;
        log.AddFailure(new RawFailure("ins-tempo", "https://example.org/pivot", "{\"q\":1}", 503));
        log.AddFailure(new RawFailure("anm", "https://example.org/station-9.csv", null, 404));
        log.AddFailure(new RawFailure("anm", "https://example.org/station-7.csv", null, 0));

        Assert.Equal(["https://example.org/pivot", "https://example.org/station-7.csv"], log.Unresolved.Select(f => f.Url));
        log.Add(_requests[1]); // the retry of the pivot query got its file
        Assert.Equal(["https://example.org/station-7.csv"], log.Unresolved.Select(f => f.Url));
        Assert.Equal(3, log.Failures.Count);
    }

    [Fact]
    public void Spec_files_are_hashed_per_dataset()
    {
        var tempo = StepFingerprint.SpecHash("ro-vital-events-uat");
        Assert.NotNull(tempo);
        Assert.Equal(64, tempo.Length);
        Assert.NotEqual(tempo, StepFingerprint.SpecHash("ro-population-density"));
        Assert.Null(StepFingerprint.SpecHash("ro-flood-zone-share"));
    }

    [Theory]
    [InlineData("build", "a", true)]
    [InlineData("build --force", "a", false)]
    [InlineData("build --only a", "a", false)]
    [InlineData("build --only a", "ratio-of-a", true)]
    [InlineData("build --only a --force", "ratio-of-a", false)]
    public void Which_steps_the_fingerprint_may_keep_per_mode(string args, string stepId, bool mayKeep)
    {
        var options = PipelineOptions.FromArgs(args.Split(' '));
        var selection = StepSelection.Resolve(options.OnlyIds, options.WithDependents, [new DependentStep("ratio-of-a", new HashSet<string> { "a" })]);

        Assert.Equal(mayKeep, options.MayKeep(selection, stepId));
    }

    [Fact]
    public void Changed_runs_what_its_probe_found_and_lets_the_fingerprint_decide_the_dependents()
    {
        // --changed: the ids found changed become the requested set (PipelineRunner), the rest are dependents.
        var options = PipelineOptions.FromArgs(["build", "--changed"]);
        var selection = StepSelection.Resolve(new HashSet<string> { "a" }, options.WithDependents,
            [new DependentStep("places", new HashSet<string> { "a" })]);

        Assert.False(options.MayKeep(selection, "a"));
        Assert.True(options.MayKeep(selection, "places"));
    }

    private static Task<KeepDecision> Decide(BuildStepResult? previous, FingerprintParts parts, IRawStore raw) =>
        StepFingerprint.DecideAsync(previous, parts, raw, Published, _ => true, Now, TestContext.Current.CancellationToken);

    private static BuildStepResult Step(StepInputs inputs) =>
        new("ro-water-network-length", "dataset", DatasetStatus.Published, Built, 8000, 3181, 3181,
            [new BuildIssue(IssueSeverity.Info, "source.edition", "TEMPO GOS106B")])
        { Inputs = inputs };


    [Fact]
    public void A_dataset_part_follows_its_indicator_definitions_not_only_its_version()
    {
        var indicator = new IndicatorDefinition("rate", "Rate", "What it measures", "per 1,000", "none", 1, []);
        var dataset = new DatasetInfo("ro-x", "X", "", "health", [], ["ins"], "RO", ["lau"], "annual", "yearly", ["2024"], [indicator],
            1, 1, DatasetStatus.Published, "20261204-682f669c", "datasets/ro-x/observations.json",
            new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []));

        var plain = StepFingerprint.DatasetPart(dataset);
        var directed = StepFingerprint.DatasetPart(dataset with { Indicators = [indicator with { Direction = IndicatorDirection.LowerIsBetter }] });
        var sensitive = StepFingerprint.DatasetPart(dataset with { Indicators = [indicator with { Sensitivity = "identity" }] });
        var reworded = StepFingerprint.DatasetPart(dataset with { Indicators = [indicator with { Description = "Other words" }] });

        Assert.StartsWith("20261204-682f669c published ", plain, StringComparison.Ordinal);
        Assert.NotEqual(plain, directed);
        Assert.NotEqual(plain, sensitive);
        Assert.NotEqual(directed, sensitive);
        Assert.Equal(plain, reworded); // the description is not published in the catalog entry (ADR-0044) and changes no rank
        Assert.Equal(plain, StepFingerprint.DatasetPart(dataset));
    }

    [Fact]
    public void A_dataset_part_follows_what_its_flags_mean_its_category_and_licence_but_no_count_or_date()
    {
        var flag = new ObservationFlag("z", "none recorded", 12);
        var licence = new Licence("odbl", "ODbL", "https://example.org/odbl", CommercialUse.Unconfirmed);
        var dataset = new DatasetInfo("ro-x", "X", "", "health", [], ["ins"], "RO", ["lau"], "annual", "yearly", ["2024"], [],
            1, 1, DatasetStatus.Published, "20261204-682f669c", "datasets/ro-x/observations.json",
            new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []), [flag], licence);
        var plain = StepFingerprint.DatasetPart(dataset);

        string[] changed =
        [
            StepFingerprint.DatasetPart(dataset with { Flags = [flag with { CoverageGap = true }] }),
            StepFingerprint.DatasetPart(dataset with { Flags = [flag with { SeriesBreak = true }] }),
            StepFingerprint.DatasetPart(dataset with { Flags = [flag with { Label = "not available" }] }),
            StepFingerprint.DatasetPart(dataset with { Flags = null }),
            StepFingerprint.DatasetPart(dataset with { Category = "society" }),
            StepFingerprint.DatasetPart(dataset with { Licence = licence with { CommercialUse = CommercialUse.Allowed } }),
        ];

        Assert.DoesNotContain(plain, changed);
        Assert.Equal(changed.Length, changed.Distinct(StringComparer.Ordinal).Count());
        // What changes with every refresh, or follows the observations (and so the version), adds nothing of its own.
        Assert.Equal(plain, StepFingerprint.DatasetPart(dataset with
        {
            Flags = [flag with { Count = 13 }],
            ObservationCount = 2,
            Provenance = new Provenance(["https://example.org/new.csv"], DateTimeOffset.UnixEpoch.AddDays(400), "2027-01-01", "e", ["note"]),
        }));
        Assert.Equal(StepFingerprint.DatasetPart(dataset with { Flags = null }), StepFingerprint.DatasetPart(dataset with { Flags = [] }));
    }

    [Fact]
    public void An_overlay_part_follows_its_version_status_and_the_year_it_was_read()
    {
        // A point count's last year is the one before the overlay was read (PointCountBuilder): the same points read again
        // in a new year add a year of counts though the overlay keeps its version.
        var read = new DateTimeOffset(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);
        var overlay = new OverlayInfo("fires", "Fires", "", "environment", "RO", OverlayGeometry.Point, ["src"], "2023–2025", 3, DatasetStatus.Published,
            "20261204-682f669c", "overlays/fires/features.geojson", [], new OverlayStyle(), new Provenance([], read, null, "e", []));
        var plain = StepFingerprint.OverlayPart(overlay);

        Assert.StartsWith("20261204-682f669c published ", plain, StringComparison.Ordinal);
        Assert.Equal(plain, StepFingerprint.OverlayPart(overlay with { Provenance = overlay.Provenance with { RetrievedAt = read.AddDays(20) } }));
        Assert.NotEqual(plain, StepFingerprint.OverlayPart(overlay with { Provenance = overlay.Provenance with { RetrievedAt = read.AddDays(40) } }));
        Assert.NotEqual(plain, StepFingerprint.OverlayPart(overlay with { Status = DatasetStatus.Stale }));
    }

    private sealed class Cache(IReadOnlyList<RawRequest> cached) : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            Task.FromResult(cached.FirstOrDefault(r => r.SourceId == sourceId && r.Url == url && r.Body == jsonBody)?.File);
    }
}
