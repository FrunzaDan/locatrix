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

    private sealed class LoggingRawStoreWithMisses : IRawStore, IDisposable
    {
        private readonly string _folder = Directory.CreateTempSubdirectory("locatrix-logos-step-").FullName;

        public Dictionary<string, byte[]> Bodies { get; } = new(StringComparer.Ordinal);

        public HashSet<string> Down { get; } = new(StringComparer.Ordinal);

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            if (Down.Any(d => url.StartsWith(d, StringComparison.Ordinal)))
            {
                throw new SourceUnavailableException(url, 503);
            }

            if (!Bodies.TryGetValue(url, out var body))
            {
                throw new SourceUnavailableException(url, 404);
            }

            var path = Path.Combine(_folder, $"{Guid.NewGuid():N}.bin");
            File.WriteAllBytes(path, body);
            return Task.FromResult(new RawFile(url, path, "", DateTimeOffset.UnixEpoch, FromCache: true));
        }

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
