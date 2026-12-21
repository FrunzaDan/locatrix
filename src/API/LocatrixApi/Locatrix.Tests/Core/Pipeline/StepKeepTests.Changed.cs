using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Microsoft.Extensions.Logging;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// <c>build --changed</c> and the registered steps that read sources (ADR-0034): one whose sources carry dates is checked
/// and run when one changed; one nobody checks is named with the command that refreshes it, and never sent to its site.
/// </summary>
public partial class StepKeepTests
{
    private const string Dated = "Wed, 04 Nov 2026 15:06:37 GMT";

    [Fact]
    public async Task Changed_runs_a_registered_step_whose_source_has_a_new_date_and_its_dependents_read_the_cache()
    {
        var (store, _, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var remote = new DatedRemote { LastModified = Dated };
        var raw = new DatedRawStore(remote);
        var feeds = new SourceStep("feeds", raw) { ChecksSources = true };
        var stops = new SourceStep("stops", raw) { Inputs = ["feeds"] };
        var log = new ListLogger();
        Task<int> Build(params string[] args) => Runner(raw, store, people, ratio, remote, log, feeds, stops).RunAsync(PipelineOptions.FromArgs(["build", .. args]), ct);
        await Build();
        var version = Assert.Single(Report(store).Steps.Single(s => s.Id == "feeds").Sources!.Versions);
        Assert.Equal((SourceKinds.Http, Dated), (version.Kind, version.LastModified));

        // The same date: nothing runs, and the report says it was checked.
        Assert.Equal(0, await Build("--changed", "--only", "feeds"));
        Assert.Equal((1, 1), (feeds.Runs, stops.Runs));
        Assert.Equal((FreshnessStates.No, false), Freshness(store, "feeds"));

        // A newer file: the step runs and downloads it; its dependent runs too, from the cache.
        remote.LastModified = "Mon, 21 Dec 2026 08:00:00 GMT";
        Assert.Equal(0, await Build("--changed", "--only", "feeds"));
        Assert.Equal((2, 2), (feeds.Runs, stops.Runs));
        Assert.Equal((FreshnessStates.Yes, true), Freshness(store, "feeds"));
        Assert.Equal(remote.LastModified, Report(store).Steps.Single(s => s.Id == "feeds").Sources!.Versions[0].LastModified);
        Assert.True(feeds.Refreshed);
        Assert.False(stops.Refreshed);
    }

    [Fact]
    public async Task Changed_reads_the_cache_for_a_dataset_that_runs_for_its_code_and_the_source_for_a_new_date()
    {
        var (store, _, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var remote = new DatedRemote { LastModified = Dated };
        var raw = new DatedRawStore(remote);
        Task<int> Build(params string[] args) => Runner(raw, store, people, ratio, remote, new ListLogger()).RunAsync(PipelineOptions.FromArgs(["build", .. args]), ct);
        await Build();
        var report = Report(store);
        store.Files["build-report.json"] = System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(
            report with { Steps = [.. report.Steps.Select(s => s.Id == "people" ? s with { Inputs = s.Inputs! with { Code = "older-code" } } : s)] }, Web);

        await Build("--changed", "--only", "people");
        Assert.Equal((2, false), (people.Builds, people.Refreshed)); // its source was just found unchanged

        remote.LastModified = "Mon, 21 Dec 2026 08:00:00 GMT";
        await Build("--changed", "--only", "people");
        Assert.Equal((3, true), (people.Builds, people.Refreshed));
    }

    [Theory]
    [InlineData("--changed")]
    [InlineData("--changed=strict")]
    public async Task Changed_names_a_step_it_does_not_check_with_the_reason_and_the_command_and_does_not_run_it(string changed)
    {
        var (store, _, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var remote = new DatedRemote { LastModified = Dated };
        var raw = new DatedRawStore(remote);
        var members = new SourceStep("members", raw) { NotChecked = "the site dates no page." };
        var log = new ListLogger();
        Task<int> Build(params string[] args) => Runner(raw, store, people, ratio, remote, log, members).RunAsync(PipelineOptions.FromArgs(["build", .. args]), ct);
        await Build();
        const string said = "Not checked for new data: the site dates no page. To read its sources again: build --only members --refresh";

        Assert.Equal(0, await Build(changed));

        Assert.Equal(1, members.Runs);
        Assert.Equal((FreshnessStates.Unknown, false), Freshness(store, "members"));
        Assert.Equal(said, Report(store).Steps.Single(s => s.Id == "members").Freshness!.Reason);
        Assert.Contains(log.Lines, l => l.StartsWith("members", StringComparison.Ordinal) && l.Contains(said, StringComparison.Ordinal));
        Assert.Contains(log.Lines, l => l.StartsWith("No checked source changed", StringComparison.Ordinal) && l.Contains("Not checked: members", StringComparison.Ordinal));

        // Its code changed: it runs, as in a plain build, from the cached pages.
        members.Code = "edited";
        Assert.Equal(0, await Build(changed));
        Assert.Equal(2, members.Runs);
        Assert.False(members.Refreshed);
        var freshness = Report(store).Steps.Single(s => s.Id == "members").Freshness!;
        Assert.True(freshness.Ran);
        Assert.StartsWith("Runs for its code: ", freshness.Reason, StringComparison.Ordinal);
        Assert.Contains(said, freshness.Reason, StringComparison.Ordinal);
    }

    private static (string Changed, bool Ran) Freshness(MemoryArtifactStore store, string id)
    {
        var freshness = Report(store).Steps.Single(s => s.Id == id).Freshness!;
        return (freshness.Changed, freshness.Ran);
    }

    private static PipelineRunner Runner(
        IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, ShareBuilder ratio, IRemoteFiles remote, ILogger<PipelineRunner> log, params IPipelineStep[] steps)
    {
        ICountryPack[] packs = [new Pack()];
        return new(raw, new ArtifactPublisher(store, packs), packs, [people], [ratio], [], steps, remote, new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, log);
    }

    /// <summary>A step that reads one source file, says how <c>--changed</c> treats it and records whether it read past the cache.</summary>
    private sealed class SourceStep(string id, IRawStore raw) : IPipelineStep
    {
        public int Runs { get; private set; }

        public bool Refreshed { get; private set; }

        public string Code { get; set; } = "code";

        public IReadOnlyList<string> Inputs { get; init; } = [];

        public bool ChecksSources { get; init; }

        public string? NotChecked { get; init; }

        public string Id => id;

        public PipelinePhase Phase => Inputs.Count > 0 ? PipelinePhase.TimetableStops : PipelinePhase.Timetables;

        public bool Active => true;

        public string? CodeHash => Code;

        public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => Inputs.Count > 0 ? Inputs.ToHashSet(StringComparer.Ordinal) : null;

        public async Task ExecuteAsync(StepContext context, CancellationToken ct)
        {
            if (!context.Executor.SelectOrCarry(id))
            {
                return;
            }

            await context.Executor.KeepOrRunAsync(new StepWork(
                id, id, new FingerprintParts(Code, "geo"), [], ReadsSources: true, _ => { }, _ => { },
                async (issues, token) =>
                {
                    Runs++;
                    Refreshed = RawRequestLog.Current!.Refresh;
                    await raw.GetAsync("xf-stats", $"https://example.org/{id}.zip", token);
                    return StepExecutor.Step(id, id, issues, context.BuildTime, System.Diagnostics.Stopwatch.StartNew(), 0, 0);
                }), ct);
        }
    }

    /// <summary>Source files dated as the remote dates them now.</summary>
    private sealed class DatedRawStore(DatedRemote remote) : IRawStore
    {
        private readonly string _path = Path.GetTempFileName();

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            var file = File(url);
            RawRequestLog.Current?.Add(new RawRequest(sourceId, url, null, file));
            return Task.FromResult(file);
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) => Task.FromResult<RawFile?>(File(url));

        private RawFile File(string url) => new(url, _path, "sha", DateTimeOffset.UnixEpoch, true) { LastModified = remote.LastModified };
    }

    /// <summary>Every file has the same <c>Last-Modified</c>.</summary>
    private sealed class DatedRemote : IRemoteFiles
    {
        public required string LastModified { get; set; }

        public Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct) => Task.FromResult(new RemoteFileInfo(1, null, true, LastModified));

        public Task<byte[]> GetAsync(string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct) =>
            throw new NotSupportedException();
    }

    private sealed class ListLogger : ILogger<PipelineRunner>
    {
        public List<string> Lines { get; } = [];

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Add(formatter(state, exception));
    }
}
