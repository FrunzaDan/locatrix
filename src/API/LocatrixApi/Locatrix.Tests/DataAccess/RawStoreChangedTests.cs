using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Locatrix.Tests.DataAccess;

/// <summary>
/// A step <c>build --changed</c> runs does not download a file the raw cache already has: the server is asked with the
/// cached copy's validators, and the headers of its answer decide.
/// </summary>
public sealed class RawStoreChangedTests : IDisposable
{
    private const string Url = "https://example.org/date/fisier.csv";
    private const string Dated = "Fri, 25 Jun 2021 14:28:53 GMT"; // Unix second 1624631333
    private const string Newer = "Mon, 21 Dec 2026 08:00:00 GMT";
    private static readonly DateTimeOffset Retrieved = new(2026, 12, 9, 16, 8, 52, TimeSpan.Zero);
    private static readonly byte[] Old = Encoding.UTF8.GetBytes("cod;nume\n1017;ALBA IULIA\n");
    private static readonly byte[] New = Encoding.UTF8.GetBytes("cod;nume\n1017;Alba Iulia\n"); // as long as Old

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-changed-").FullName;
    private readonly ListLogger _log = new();

    private string DataPath => Path.Combine(_dir, "test", Key(Url) + ".bin");

    private string MetaPath => Path.Combine(_dir, "test", Key(Url) + ".json");

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public async Task A_304_keeps_the_file_its_hash_and_its_retrieval_time_and_is_asked_once_per_run()
    {
        Cache(Dated, etag: "\"v1\"");
        var server = new Server(_ => Answer(HttpStatusCode.NotModified, null));

        var file = await FetchAsync(server, times: 2);

        Assert.Equal([$"GET if-none-match \"v1\" if-modified-since {Dated}"], server.Requests);
        Assert.Equal((Sha(Old), Retrieved, true, Dated), (file.Sha256, file.RetrievedAt, file.FromCache, file.LastModified));
        Assert.Equal(Old, await File.ReadAllBytesAsync(file.Path, TestContext.Current.CancellationToken));
        Assert.Contains(_log.Lines, l => l.Contains("unchanged at the source (HTTP 304", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_200_with_the_recorded_date_is_the_same_file_and_its_body_is_not_read()
    {
        // data.gov.ro for its larger files: HTTP 200 even to the exact date, no Content-Length, the length in the ETag.
        Cache(Dated);
        var server = new Server(_ => Answer(HttpStatusCode.OK, Dated, new StreamContent(new UnreadableStream()), $"\"1624631333.95-{Old.Length}\""));

        var file = await FetchAsync(server);

        Assert.Equal((Sha(Old), Retrieved, true), (file.Sha256, file.RetrievedAt, file.FromCache));
        Assert.Equal((Dated, $"\"1624631333.95-{Old.Length}\"", Sha(Old), Retrieved), Meta()); // the ETag is learned
    }

    [Theory]
    [InlineData(Newer, null, null)] // another date
    [InlineData(null, null, null)] // no date at all
    [InlineData(Dated, 999L, null)] // the same date, but another Content-Length
    [InlineData(Dated, null, "\"1624631333.95-999\"")] // the same date, but another length in data.gov.ro's ETag
    [InlineData(Dated, null, "\"60d5e825-3e7\"")] // the same in nginx's hexadecimal ETag
    public async Task Any_other_answer_is_downloaded(string? date, long? length, string? etag)
    {
        Cache(Dated);
        var body = length is null ? New : [.. New, .. new byte[999 - New.Length]];
        var server = new Server(_ => Answer(HttpStatusCode.OK, date, new ByteArrayContent(body), etag));

        var file = await FetchAsync(server);

        Assert.Equal((Sha(body), false, date), (file.Sha256, file.FromCache, file.LastModified));
        Assert.Equal(body, await File.ReadAllBytesAsync(file.Path, TestContext.Current.CancellationToken));
        Assert.Equal((date, etag, Sha(body)), (Meta().LastModified, Meta().ETag, Meta().Sha256));
    }

    [Fact]
    public async Task A_copy_cached_before_dates_were_kept_is_dated_by_a_server_date_well_before_it()
    {
        Cache(lastModified: null);
        var server = new Server(_ => Answer(HttpStatusCode.OK, Dated, new StreamContent(new UnreadableStream())));

        var file = await FetchAsync(server);

        Assert.Equal(["GET"], server.Requests);
        Assert.Equal((Sha(Old), Retrieved, Dated), (file.Sha256, file.RetrievedAt, file.LastModified));
        Assert.Equal((Dated, null, Sha(Old), Retrieved), Meta());
    }

    [Theory]
    [InlineData("Wed, 09 Dec 2026 02:00:00 GMT", null)] // 14 hours before the download: a wrong clock or a CDN could hide a change
    [InlineData("Thu, 10 Dec 2026 02:00:00 GMT", null)] // after it
    [InlineData(null, null)] // no date
    [InlineData(Dated, 999L)] // well before it, but of another length
    public async Task An_undated_copy_is_downloaded_again_when_the_server_does_not_clearly_date_it(string? date, long? length)
    {
        Cache(lastModified: null);
        var body = length is null ? New : [.. New, .. new byte[999 - New.Length]];
        var server = new Server(_ => Answer(HttpStatusCode.OK, date, new ByteArrayContent(body)));

        Assert.Equal(Sha(body), (await FetchAsync(server)).Sha256);
    }

    [Fact]
    public async Task A_304_that_does_not_name_our_date_is_checked_against_a_full_answer()
    {
        // "Not modified since" is also true of a file replaced by one with an older date.
        Cache(Dated);
        const string older = "Wed, 01 Jan 2020 00:00:00 GMT";
        var server = new Server(r => r.Headers.IfModifiedSince is null
            ? Answer(HttpStatusCode.OK, older, new ByteArrayContent(New))
            : Answer(HttpStatusCode.NotModified, null));

        var file = await FetchAsync(server);

        Assert.Equal([$"GET if-modified-since {Dated}", "GET"], server.Requests);
        Assert.Equal((Sha(New), older), (file.Sha256, file.LastModified));
    }

    [Fact]
    public async Task A_file_with_an_etag_only_is_asked_with_it()
    {
        Cache(lastModified: null); // GitHub sends no date
        var first = new Server(_ => Answer(HttpStatusCode.OK, null, new ByteArrayContent(New), "\"30e24068\""));
        await FetchAsync(first);
        var copy = Path.Combine(_dir, "copy"); // another run: this process remembers what it downloaded, by path
        Directory.CreateDirectory(Path.Combine(copy, "test"));
        File.Copy(DataPath, Path.Combine(copy, "test", Path.GetFileName(DataPath)));
        File.Copy(MetaPath, Path.Combine(copy, "test", Path.GetFileName(MetaPath)));

        var second = new Server(_ => Answer(HttpStatusCode.NotModified, null));
        var file = await FetchAsync(second, directory: copy);

        Assert.Equal(["GET if-none-match \"30e24068\""], second.Requests);
        Assert.Equal((Sha(New), true), (file.Sha256, file.FromCache));
    }

    [Fact]
    public async Task Refresh_downloads_whatever_the_server_would_say()
    {
        Cache(Dated, etag: "\"v1\"");
        var server = new Server(_ => Answer(HttpStatusCode.OK, Dated, new ByteArrayContent(New), "\"v1\""));

        var file = await FetchAsync(server, refresh: true);

        Assert.Equal(["GET"], server.Requests);
        Assert.Equal((Sha(New), false), (file.Sha256, file.FromCache));
    }

    [Fact]
    public async Task A_plain_build_asks_nothing()
    {
        Cache(Dated);
        var server = new Server(_ => Answer(HttpStatusCode.NotModified, Dated));
        using var http = new HttpClient(server);
        using var store = Store(http, _dir);

        Assert.Equal(Sha(Old), (await store.GetAsync("test", Url, TestContext.Current.CancellationToken)).Sha256);
        Assert.Empty(server.Requests);
    }

    [Fact]
    public async Task An_unchanged_file_leaves_no_partial_download_of_another_version()
    {
        Cache(Dated);
        await File.WriteAllBytesAsync(DataPath + ".part", [1, 2, 3], TestContext.Current.CancellationToken);
        var server = new Server(_ => Answer(HttpStatusCode.OK, Dated, new StreamContent(new UnreadableStream())));

        Assert.Equal(Sha(Old), (await FetchAsync(server)).Sha256);
        Assert.Equal([".bin", ".json"], Directory.GetFiles(Path.GetDirectoryName(DataPath)!).Select(Path.GetExtension).Order(StringComparer.Ordinal));
    }

    /// <summary>The app's own client against a real socket: dropping the unread answer must stop the transfer, not drain it.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)] // chunked: no Content-Length, as data.gov.ro
    public async Task An_unread_body_is_not_transferred(bool announced)
    {
        const long size = 256L << 20;
        var ct = TestContext.Current.CancellationToken;
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var url = $"http://127.0.0.1:{((IPEndPoint)listener.LocalEndpoint).Port}/od_firme.csv";
        Cache(Dated, url: url, length: announced ? size : null);
        var sending = SendUntilClosedAsync(listener, size, announced, ct);
        await using var services = new ServiceCollection().AddLogging()
            .AddDataAccess(new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, new ArtifactStoreOptions { Directory = _dir })
            .BuildServiceProvider();
        var store = services.GetRequiredService<IRawStore>();

        RawFile file;
        using (RawRequestLog.Begin(refresh: true))
        {
            file = await store.GetAsync("test", url, ct);
        }

        Assert.True(file.FromCache);
        var sent = await sending.WaitAsync(TimeSpan.FromSeconds(30), ct);
        TestContext.Current.TestOutputHelper?.WriteLine($"{sent:N0} of {size:N0} bytes left the server");
        Assert.InRange(sent, 0, 16L << 20); // the drain limit and what the sockets' buffers hold
    }

    private static async Task<long> SendUntilClosedAsync(TcpListener listener, long size, bool announced, CancellationToken ct)
    {
        using var client = await listener.AcceptTcpClientAsync(ct);
        await using var stream = client.GetStream();
        var request = new byte[8192];
        _ = await stream.ReadAsync(request, ct);
        await stream.WriteAsync(Encoding.ASCII.GetBytes(
            $"HTTP/1.1 200 OK\r\nLast-Modified: {Dated}\r\n{(announced ? $"Content-Length: {size}" : "Transfer-Encoding: chunked")}\r\n\r\n"), ct);
        byte[] block = announced ? new byte[1 << 16] : [.. "10000\r\n"u8, .. new byte[1 << 16], .. "\r\n"u8];
        long sent = 0;
        try
        {
            for (; sent < size; sent += block.Length)
            {
                await stream.WriteAsync(block, ct);
            }
        }
        catch (IOException)
        {
            // The client closed the connection: the point of the test.
        }

        return sent;
    }

    private async Task<RawFile> FetchAsync(Server server, int times = 1, bool refresh = false, string? directory = null)
    {
        using var http = new HttpClient(server);
        using var store = Store(http, directory ?? _dir, refresh);
        using var scope = RawRequestLog.Begin(refresh: true);
        RawFile? file = null;
        for (var i = 0; i < times; i++)
        {
            file = await store.GetAsync("test", Url, TestContext.Current.CancellationToken);
        }

        Assert.Equal(times, scope.Log.Requests.Count);
        return file!;
    }

    private RawStore Store(HttpClient http, string directory, bool refresh = false) =>
        new(http, new RawStoreOptions { Directory = directory, RequestDelay = TimeSpan.Zero, RetryDelay = TimeSpan.Zero, Refresh = refresh }, _log);

    /// <summary>A cache entry of an earlier run, its metadata as older builds wrote it (no <c>etag</c> field unless given).</summary>
    private void Cache(string? lastModified, string? etag = null, string url = Url, long? length = null)
    {
        var path = Path.Combine(_dir, "test", Key(url) + ".bin");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using (var data = File.Create(path))
        {
            data.Write(Old);
            data.SetLength(length ?? Old.Length); // sparse
        }

        var meta = new Dictionary<string, object?>
        {
            ["url"] = url,
            ["body"] = null,
            ["sha256"] = Sha(Old),
            ["retrievedAt"] = Retrieved,
            ["length"] = length ?? Old.Length,
        };
        if (lastModified is not null)
        {
            meta["lastModified"] = lastModified;
        }

        if (etag is not null)
        {
            meta["eTag"] = etag;
        }

        File.WriteAllText(Path.ChangeExtension(path, ".json"), JsonSerializer.Serialize(meta));
    }

    private (string? LastModified, string? ETag, string Sha256, DateTimeOffset RetrievedAt) Meta()
    {
        using var meta = JsonDocument.Parse(File.ReadAllText(MetaPath));
        var root = meta.RootElement;
        return (root.GetProperty("lastModified").GetString(), root.GetProperty("eTag").GetString(), root.GetProperty("sha256").GetString()!,
            root.GetProperty("retrievedAt").GetDateTimeOffset());
    }

    private static string Key(string url) => Sha(Encoding.UTF8.GetBytes(url + "\n"))[..24];

    private static string Sha(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private static HttpResponseMessage Answer(HttpStatusCode status, string? lastModified, HttpContent? content = null, string? etag = null)
    {
        var response = new HttpResponseMessage(status) { Content = content ?? new ByteArrayContent([]) };
        response.Content.Headers.LastModified = lastModified is null ? null : DateTimeOffset.Parse(lastModified, CultureInfo.InvariantCulture);
        response.Headers.ETag = etag is null ? null : EntityTagHeaderValue.Parse(etag);
        return response;
    }

    /// <summary>Records each request's method and validators.</summary>
    private sealed class Server(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public List<string> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var h = request.Headers;
            Requests.Add(request.Method +
                (h.IfNoneMatch.Count > 0 ? $" if-none-match {h.IfNoneMatch}" : "") +
                (h.IfModifiedSince is { } since ? $" if-modified-since {since:R}" : ""));
            return Task.FromResult(answer(request));
        }
    }

    /// <summary>A body nobody may read.</summary>
    private sealed class UnreadableStream : Stream
    {
        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count) => throw new InvalidOperationException("The body was read.");

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private sealed class ListLogger : ILogger<RawStore>
    {
        public List<string> Lines { get; } = [];

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Add(formatter(state, exception));
    }
}
