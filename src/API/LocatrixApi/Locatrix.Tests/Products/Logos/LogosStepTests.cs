using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.Logos;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using static Locatrix.Tests.Products.Logos.LogoImageTests;

namespace Locatrix.Tests.Products.Logos;

/// <summary>The logos step (ADR-0085): files named by content, stock icons left out, stale files deleted, failures keep the previous.</summary>
public class LogosStepTests
{
    private static SourceInfo Source(string id, string url) =>
        new(id, id, "A publisher", url, new Licence("CC0-1.0", "CC0", "https://example.org/cc0", CommercialUse.Allowed), "Source: a test");

    private static FoundImage Icon(string url, string fixture = "anar-icon.jpg") =>
        new(LogoKind.Icon, Fixture(fixture), new LogoImageInfo("jpg", 192, 192), url, "link rel=icon");

    [Fact]
    public void An_icon_two_sites_serve_is_a_stock_icon()
    {
        var searches = new List<(SourceInfo, LogoSearch)>
        {
            (Source("a", "https://a.example/"), new LogoSearch(Icon("https://a.example/templates/t/favicon.ico"), null, false, [])),
            (Source("b", "https://b.example/"), new LogoSearch(Icon("https://b.example/templates/u/favicon.ico"), null, false, [])),
            (Source("c", "https://c.example/"), new LogoSearch(Icon("https://c.example/icon.png", "cnas-logo.png"), null, false, [])),
            // One publisher's sources share their site's icon: not a stock one.
            (Source("c-2", "https://c.example/other"), new LogoSearch(Icon("https://c.example/icon.png", "cnas-logo.png"), null, false, [])),
        };
        var kept = LogosStep.WithoutStockIcons(searches).ToDictionary(s => s.Source.Id, s => s.Search);
        Assert.Null(kept["a"].Icon);
        Assert.Contains("a stock icon", Assert.Single(kept["b"].Notes), StringComparison.Ordinal);
        Assert.NotNull(kept["c"].Icon);
        Assert.NotNull(kept["c-2"].Icon);
    }

    [Fact]
    public async Task Files_are_named_by_content_stale_ones_deleted_and_a_failed_search_keeps_the_previous()
    {
        var store = new MemoryStore();
        store.Write("logos/0000000000000000.png", [1]);
        store.Write("logos/1111111111111111.png", [2]);
        using var raw = new LoggingRawStoreWithMisses();
        raw.Bodies["https://ok.example/"] = "<html><head><link rel='icon' sizes='192x192' href='/icon.jpg'></head></html>"u8.ToArray();
        raw.Bodies["https://ok.example/icon.jpg"] = Fixture("anar-icon.jpg");
        raw.Down.Add("https://down.example/");
        var previous = new Dictionary<string, SourceImages>(StringComparer.Ordinal) { ["down"] = new("logos/1111111111111111.png", null) };
        var issues = new IssueLog();

        var (step, images) = await new LogosStep(store).RunAsync(
            new LogoFinder(raw, TimeSpan.FromSeconds(5)), [Source("ok", "https://ok.example/"), Source("down", "https://down.example/")],
            previous, issues, DateTimeOffset.UnixEpoch, CancellationToken.None);

        var icon = images["ok"].Icon!;
        Assert.Matches(@"^logos/[0-9a-f]{16}\.jpg$", icon);
        Assert.Equal(Fixture("anar-icon.jpg"), store.Read(icon));
        Assert.Equal("logos/1111111111111111.png", images["down"].Icon);
        Assert.False(store.Exists("logos/0000000000000000.png"));
        Assert.Equal(DatasetStatus.Partial, step.Status);
        Assert.Contains(issues.Issues, i => i.Code == LogosStep.UnavailableCode && i.Message.Contains("previous icon and logo are kept", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == LogosStep.FoundCode && i.Message.StartsWith("ok: icon logos/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_failed_fetch_still_records_the_fingerprint_and_the_next_build_keeps_the_step_until_refresh()
    {
        var store = new MemoryStore();
        using var raw = new LoggingRawStoreWithMisses();
        raw.Bodies["https://ok.example/"] = "<html><head><link rel='icon' sizes='192x192' href='/icon.jpg'></head></html>"u8.ToArray();
        raw.Bodies["https://ok.example/icon.jpg"] = Fixture("anar-icon.jpg");
        raw.Down.Add("https://down.example/");
        IReadOnlyList<SourceInfo> sources = [Source("ok", "https://ok.example/"), Source("down", "https://down.example/")];
        using var scope = RawRequestLog.Begin();
        var (step, _) = await new LogosStep(store).RunAsync(
            new LogoFinder(raw, TimeSpan.FromSeconds(5)), sources, new Dictionary<string, SourceImages>(), new IssueLog(), DateTimeOffset.UnixEpoch,
            TestContext.Current.CancellationToken);
        var parts = LogosStep.Fingerprint(sources);
        Assert.NotEmpty(scope.Log.Unresolved);
        Assert.Equal(DatasetStatus.Partial, step.Status);

        var recorded = LogosStep.Recorded(step, parts, scope.Log, DateTimeOffset.UnixEpoch, () => []);

        Assert.NotNull(recorded.Inputs?.Code);
        Assert.DoesNotContain(recorded.Inputs!.Files!, f => f.Url.StartsWith("https://down.example", StringComparison.Ordinal));
        var files = new[] { store.List("logos")[0] };
        var next = await StepFingerprint.DecideAsync(
            recorded, parts, raw, files, store.Exists, DateTimeOffset.UnixEpoch.AddHours(1), TestContext.Current.CancellationToken);
        Assert.NotNull(next.Kept);

        // --refresh: the store has nothing in its cache, so the step runs again and tries the failed source.
        raw.Cached.Clear();
        var refreshed = await StepFingerprint.DecideAsync(
            recorded, parts, raw, files, store.Exists, DateTimeOffset.UnixEpoch.AddHours(1), TestContext.Current.CancellationToken);
        Assert.Null(refreshed.Kept);
        Assert.Contains("raw cache", refreshed.Reason, StringComparison.Ordinal);

        // A changed source list or URL changes the fingerprint.
        Assert.NotEqual(recorded.Inputs.Hash, StepFingerprint.Hash(LogosStep.Fingerprint([Source("ok", "https://ok.example/"), Source("down", "https://down2.example/")]), recorded.Inputs.Files!));
    }

    [Fact]
    public void A_failed_step_records_no_fingerprint()
    {
        using var scope = RawRequestLog.Begin();
        var failed = new BuildStepResult("logos", "logos", DatasetStatus.Failed, DateTimeOffset.UnixEpoch, 1, 0, 0, []);
        Assert.Null(LogosStep.Recorded(failed, LogosStep.Fingerprint([]), scope.Log, DateTimeOffset.UnixEpoch, () => []).Inputs);
    }

    private sealed class LoggingRawStoreWithMisses : IRawStore, IDisposable
    {
        private readonly string _folder = Directory.CreateTempSubdirectory("locatrix-logos-step-").FullName;

        public Dictionary<string, byte[]> Bodies { get; } = new(StringComparer.Ordinal);

        public HashSet<string> Down { get; } = new(StringComparer.Ordinal);

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            if (Down.Any(d => url.StartsWith(d, StringComparison.Ordinal)))
            {
                RawRequestLog.Current?.AddFailure(new RawFailure(sourceId, url, null, 503));
                throw new SourceUnavailableException(url, 503);
            }

            if (!Bodies.TryGetValue(url, out var body))
            {
                RawRequestLog.Current?.AddFailure(new RawFailure(sourceId, url, null, 404));
                throw new SourceUnavailableException(url, 404);
            }

            var path = Path.Combine(_folder, $"{Guid.NewGuid():N}.bin");
            File.WriteAllBytes(path, body);
            var file = new RawFile(url, path, "", DateTimeOffset.UnixEpoch, FromCache: true);
            Cached[url] = file;
            RawRequestLog.Current?.Add(new RawRequest(sourceId, url, null, file));
            return Task.FromResult(file);
        }

        /// <summary>The files got so far: what the keep check finds in the cache (none after <c>--refresh</c>, when this is empty).</summary>
        public Dictionary<string, RawFile> Cached { get; } = new(StringComparer.Ordinal);

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            Task.FromResult(Cached.GetValueOrDefault(url));

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public void Dispose() => Directory.Delete(_folder, recursive: true);
    }

    private sealed class MemoryStore : IArtifactStore
    {
        private readonly Dictionary<string, byte[]> _files = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => _files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => _files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => _files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. _files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/'))];

        public void Delete(string relativePath) => _files.Remove(relativePath);
    }
}
