using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.DataAccess;

public sealed class RawStoreTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "locatrix-rawstore-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_dir))
        {
            Directory.Delete(_dir, recursive: true);
        }
    }

    [Fact]
    public async Task Streams_a_download_to_disk_with_its_hash_and_serves_it_from_the_cache_afterwards()
    {
        var body = new byte[3 * 1024 * 1024 + 17]; // larger than the copy buffer, not a multiple of it
        new Random(42).NextBytes(body);
        var handler = new Handler(() => new StreamContent(new MemoryStream(body)));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var first = await store.GetAsync("test", "https://example.org/big.zip", TestContext.Current.CancellationToken);
        var second = await store.GetAsync("test", "https://example.org/big.zip", TestContext.Current.CancellationToken);

        Assert.False(first.FromCache);
        Assert.True(second.FromCache);
        Assert.Equal(1, handler.Calls);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(body)), first.Sha256);
        Assert.Equal(first.Sha256, second.Sha256);
        Assert.Equal(body, await File.ReadAllBytesAsync(first.Path, TestContext.Current.CancellationToken));
        using var meta = JsonDocument.Parse(await File.ReadAllTextAsync(Path.ChangeExtension(first.Path, ".json"), TestContext.Current.CancellationToken));
        Assert.Equal(body.Length, meta.RootElement.GetProperty("length").GetInt64());
        Assert.Empty(Directory.GetFiles(Path.GetDirectoryName(first.Path)!, "*.part"));
    }

    [Fact]
    public async Task Leaves_nothing_in_the_cache_when_a_download_breaks_off()
    {
        var handler = new Handler(() => new StreamContent(new BrokenStream(200_000)));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        await Assert.ThrowsAsync<IOException>(() => store.GetAsync("test", "https://example.org/broken.zip", TestContext.Current.CancellationToken));

        // No cache entry; the partial file stays for a resumed request (ADR-0049). The server ignored ranges: 3 full attempts.
        Assert.Equal([".part", ".part-meta"], Directory.GetFiles(Path.Combine(_dir, "test")).Select(f => Path.GetExtension(f)).Order(StringComparer.Ordinal));
        Assert.Equal(3, handler.Calls);
    }

    [Fact]
    public async Task Resumes_a_broken_download_with_a_range_request_when_the_server_answers_206()
    {
        var body = Body(1_000_003);
        var handler = new RangeHandler(body, breakFirstAt: 300_000, ranges: true);
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var file = await store.GetAsync("test", "https://example.org/apia.zip", TestContext.Current.CancellationToken);

        Assert.Equal(2, handler.Calls);
        Assert.Equal(["(none)", "bytes=300000- if \"v1\""], handler.Requests);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(body)), file.Sha256);
        Assert.Equal(body, await File.ReadAllBytesAsync(file.Path, TestContext.Current.CancellationToken));
        Assert.Equal("Tue, 17 Nov 2026 14:11:31 GMT", file.LastModified);
        Assert.Equal([".bin", ".json"], Directory.GetFiles(Path.Combine(_dir, "test")).Select(f => Path.GetExtension(f)).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Starts_again_when_the_server_answers_a_range_request_with_the_whole_file()
    {
        // data.gov.ro does this (measured 2026-12-04): "Accept-Ranges: bytes", then HTTP 200 and the whole file.
        var body = Body(700_001);
        var handler = new RangeHandler(body, breakFirstAt: 250_000, ranges: false);
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var file = await store.GetAsync("test", "https://example.org/apia.zip", TestContext.Current.CancellationToken);

        Assert.Equal(["(none)", "bytes=250000- if \"v1\""], handler.Requests);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(body)), file.Sha256);
        Assert.Equal(body, await File.ReadAllBytesAsync(file.Path, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_later_run_resumes_the_partial_file_an_earlier_one_left()
    {
        var ct = TestContext.Current.CancellationToken;
        var body = Body(500_000);
        using (var http0 = new HttpClient(new RangeHandler(body, breakFirstAt: 123_456, ranges: true)))
        using (var earlier = new RawStore(http0, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero, DownloadAttempts = 1 }, NullLogger<RawStore>.Instance))
        {
            await Assert.ThrowsAsync<IOException>(() => earlier.GetAsync("test", "https://example.org/apia.zip", ct));
            Assert.Null(await earlier.TryGetCachedAsync("test", "https://example.org/apia.zip", null, ct));
        }

        var handler = new RangeHandler(body, breakFirstAt: null, ranges: true);
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);
        var file = await store.GetAsync("test", "https://example.org/apia.zip", ct);

        Assert.Equal(["bytes=123456- if \"v1\""], handler.Requests);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(body)), file.Sha256);
        Assert.Equal(body, await File.ReadAllBytesAsync(file.Path, ct));
    }

    [Fact]
    public async Task A_post_that_breaks_off_is_not_resumed()
    {
        var handler = new Handler(() => new StreamContent(new BrokenStream(200_000)));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        await Assert.ThrowsAsync<IOException>(() => store.PostJsonAsync("test", "https://example.org/pivot", "{}", TestContext.Current.CancellationToken));

        Assert.Equal(1, handler.Calls);
        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test")));
    }

    [Fact]
    public async Task A_body_shorter_than_its_content_length_is_downloaded_again_not_cached()
    {
        // data.gov.ro (wave 24): a 699 MB file ended cleanly at 15 MB and was cached as complete.
        var body = Body(400_000);
        var handler = new CuttingHandler(body, cutAnswers: 1);
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var file = await store.GetAsync("test", "https://example.org/od_firme.csv", TestContext.Current.CancellationToken);

        Assert.Equal(2, handler.Calls);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(body)), file.Sha256);
        Assert.Equal(body, await File.ReadAllBytesAsync(file.Path, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_body_always_shorter_than_its_content_length_fails_and_leaves_no_cache_entry()
    {
        var ct = TestContext.Current.CancellationToken;
        var handler = new CuttingHandler(Body(400_000), cutAnswers: int.MaxValue);
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var error = await Assert.ThrowsAsync<IOException>(() => store.GetAsync("test", "https://example.org/od_firme.csv", ct));

        Assert.Contains("of the 400,000 bytes the server announced", error.Message, StringComparison.Ordinal);
        Assert.Equal(3, handler.Calls);
        Assert.Null(await store.TryGetCachedAsync("test", "https://example.org/od_firme.csv", null, ct));
        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test"), "*.bin"));
    }

    [Fact]
    public async Task A_cached_file_whose_size_differs_from_its_recorded_length_counts_as_missing()
    {
        var ct = TestContext.Current.CancellationToken;
        var body = Body(10_000);
        var handler = new Handler(() => new ByteArrayContent(body));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);
        var first = await store.GetAsync("test", "https://example.org/a.csv", ct);

        await File.WriteAllBytesAsync(first.Path, body.AsMemory(0, 5_000).ToArray(), ct);

        Assert.Null(await store.TryGetCachedAsync("test", "https://example.org/a.csv", null, ct));
    }

    /// <summary>
    /// A server whose first <c>cutAnswers</c> answers announce the whole file's <c>Content-Length</c> but end cleanly after
    /// half of it; it ignores ranges (HTTP 200 with the whole file afterwards), as data.gov.ro does.
    /// </summary>
    private sealed class CuttingHandler(byte[] body, int cutAnswers) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            var data = Calls <= cutAnswers ? body.AsMemory(0, body.Length / 2).ToArray() : body;
            var content = new StreamContent(new NonSeekableStream(data));
            content.Headers.ContentLength = body.Length;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content });
        }
    }

    /// <summary>A stream of <paramref name="data"/> that cannot seek, so <see cref="StreamContent"/> computes no length of its own.</summary>
    private sealed class NonSeekableStream(byte[] data) : Stream
    {
        private readonly MemoryStream _inner = new(data);

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count) => _inner.Read(buffer, offset, count);

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _inner.Dispose();
            }

            base.Dispose(disposing);
        }
    }

    private static byte[] Body(int length)
    {
        var body = new byte[length];
        new Random(length).NextBytes(body);
        return body;
    }

    [Fact]
    public async Task An_empty_success_fails_the_request_and_is_not_cached()
    {
        var handler = new Handler(() => new ByteArrayContent([]));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var ex = await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", "https://example.org/pivot", TestContext.Current.CancellationToken));

        Assert.Equal(200, ex.StatusCode);
        Assert.Contains("Empty answer", ex.Message, StringComparison.Ordinal);
        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test")));
    }

    [Fact]
    public async Task A_zero_byte_file_in_the_cache_is_fetched_again()
    {
        var body = new byte[] { 1, 2, 3 };
        var handler = new Handler(() => new ByteArrayContent(body));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);
        var first = await store.GetAsync("test", "https://example.org/a.csv", TestContext.Current.CancellationToken);
        await File.WriteAllBytesAsync(first.Path, [], TestContext.Current.CancellationToken); // what older builds left behind

        var second = await store.GetAsync("test", "https://example.org/a.csv", TestContext.Current.CancellationToken);

        Assert.False(second.FromCache);
        Assert.Equal(2, handler.Calls);
        Assert.Equal(body, await File.ReadAllBytesAsync(second.Path, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_timeout_is_the_source_failing_not_a_cancellation()
    {
        using var http = new HttpClient(new HangingHandler()) { Timeout = TimeSpan.FromMilliseconds(100) };
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        var ex = await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", "https://example.org/slow", TestContext.Current.CancellationToken));

        Assert.Equal(0, ex.StatusCode);
        Assert.Contains("No answer within", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Records_each_request_in_the_open_scope_with_the_servers_last_modified()
    {
        var handler = new Handler(() => new ByteArrayContent([1, 2, 3]) { Headers = { LastModified = new DateTimeOffset(2026, 12, 4, 2, 3, 51, TimeSpan.Zero) } });
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);
        var ct = TestContext.Current.CancellationToken;

        await store.GetAsync("test", "https://example.org/outside", ct);
        IReadOnlyList<RawRequest> recorded;
        using (var scope = RawRequestLog.Begin())
        {
            await store.GetAsync("test", "https://example.org/a.pbf", ct);
            await store.PostJsonAsync("test", "https://example.org/pivot", "{\"q\":1}", ct);
            recorded = scope.Log.Requests;
        }

        Assert.Null(RawRequestLog.Current);
        Assert.Equal(["https://example.org/a.pbf", "https://example.org/pivot"], recorded.Select(r => r.Url));
        Assert.Equal("{\"q\":1}", recorded[1].Body);
        Assert.Equal("Fri, 04 Dec 2026 02:03:51 GMT", recorded[0].File.LastModified);

        // The header is kept in the cache's metadata, so a cached file still carries it.
        var cached = await store.TryGetCachedAsync("test", "https://example.org/a.pbf", null, ct);
        Assert.NotNull(cached);
        Assert.True(cached.FromCache);
        Assert.Equal(recorded[0].File.Sha256, cached.Sha256);
        Assert.Equal("Fri, 04 Dec 2026 02:03:51 GMT", cached.LastModified);
        Assert.Null(await store.TryGetCachedAsync("test", "https://example.org/never", null, ct));
        Assert.Equal(3, handler.Calls);
    }

    [Fact]
    public async Task A_refreshing_scope_fetches_a_request_again_but_once_per_run()
    {
        var handler = new Handler(() => new ByteArrayContent([1, 2, 3]));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);
        var ct = TestContext.Current.CancellationToken;
        await store.GetAsync("test", "https://example.org/package", ct); // cached by an earlier run (same process here, so first refresh is the test)

        using (RawRequestLog.Begin(refresh: true))
        {
            Assert.True((await store.GetAsync("test", "https://example.org/package", ct)).FromCache); // downloaded in this process already
            Assert.False((await store.GetAsync("test", "https://example.org/other", ct)).FromCache);
            Assert.True((await store.GetAsync("test", "https://example.org/other", ct)).FromCache);
        }

        Assert.Equal(2, handler.Calls);
    }

    [Fact]
    public async Task A_refreshing_scope_ignores_a_cache_from_an_earlier_run()
    {
        var ct = TestContext.Current.CancellationToken;
        Directory.CreateDirectory(_dir);
        using (var http0 = new HttpClient(new Handler(() => new ByteArrayContent([9]))))
        using (var earlier = new RawStore(http0, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance))
        {
            await earlier.GetAsync("test", "https://example.org/earlier", ct);
        }

        // An earlier run's file: its download is not in this process's memo once the cache files are copied elsewhere.
        var copy = Path.Combine(_dir, "copy");
        CopyDirectory(Path.Combine(_dir, "test"), Path.Combine(copy, "test"));
        var handler = new Handler(() => new ByteArrayContent([1, 2]));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = copy, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);

        Assert.True((await store.GetAsync("test", "https://example.org/earlier", ct)).FromCache);
        using (RawRequestLog.Begin(refresh: true))
        {
            var fresh = await store.GetAsync("test", "https://example.org/earlier", ct);
            Assert.False(fresh.FromCache);
            Assert.Equal([1, 2], await File.ReadAllBytesAsync(fresh.Path, ct));
        }

        Assert.Equal(1, handler.Calls);
    }

    [Fact]
    public async Task A_body_that_stops_sending_is_the_source_failing()
    {
        var handler = new Handler(() => new StreamContent(new StallingStream()));
        using var http = new HttpClient(handler);
        using var store = new RawStore(http,
            new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero, ReadIdleTimeout = TimeSpan.FromMilliseconds(100) },
            NullLogger<RawStore>.Instance);

        var ex = await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", "https://example.org/stall", TestContext.Current.CancellationToken));

        Assert.Contains("No data for", ex.Message, StringComparison.Ordinal);
        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test"), "*.bin"));
        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test"), "*.json"));
    }

    private static void CopyDirectory(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (var file in Directory.GetFiles(from))
        {
            File.Copy(file, Path.Combine(to, Path.GetFileName(file)));
        }
    }

    /// <summary>Sends a few bytes, then nothing until cancelled.</summary>
    private sealed class StallingStream : Stream
    {
        private bool _sent;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (!_sent)
            {
                _sent = true;
                buffer.Span[0] = 1;
                return 1;
            }

            await Task.Delay(Timeout.Infinite, cancellationToken);
            return 0;
        }

        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    private sealed class HangingHandler : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
            return new HttpResponseMessage(HttpStatusCode.OK);
        }
    }

    private sealed class Handler(Func<HttpContent> content) : HttpMessageHandler
    {
        public int Calls { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Calls++;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content() });
        }
    }

    /// <summary>
    /// A server of one file with ETag "v1": the first answer breaks off after <c>breakFirstAt</c> bytes; a range request is
    /// answered 206 with the rest when <c>ranges</c> holds, else 200 with the whole file (as data.gov.ro does).
    /// </summary>
    private sealed class RangeHandler(byte[] body, int? breakFirstAt, bool ranges) : HttpMessageHandler
    {
        public int Calls => Requests.Count;

        public List<string> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var range = request.Headers.Range?.Ranges.Single().From;
            Requests.Add(range is null ? "(none)" : $"bytes={range}- if {request.Headers.IfRange}");
            var first = Requests.Count == 1;
            var from = ranges && range is { } r && request.Headers.IfRange?.EntityTag?.Tag == "\"v1\"" ? (int)r : 0;
            var data = body.AsMemory(from).ToArray();
            Stream stream = first && breakFirstAt is { } at ? new BreakingStream(data, at) : new MemoryStream(data);
            var response = new HttpResponseMessage(from > 0 ? HttpStatusCode.PartialContent : HttpStatusCode.OK) { Content = new StreamContent(stream) };
            response.Headers.ETag = new System.Net.Http.Headers.EntityTagHeaderValue("\"v1\"");
            response.Content.Headers.LastModified = new DateTimeOffset(2026, 11, 17, 14, 11, 31, TimeSpan.Zero);
            if (from > 0)
            {
                response.Content.Headers.ContentRange = new System.Net.Http.Headers.ContentRangeHeaderValue(from, body.Length - 1, body.Length);
            }

            return Task.FromResult(response);
        }
    }

    /// <summary>Returns the first <paramref name="at"/> bytes of <paramref name="data"/>, then fails like a dropped connection.</summary>
    private sealed class BreakingStream(byte[] data, int at) : Stream
    {
        private int _position;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            if (_position >= at)
            {
                throw new IOException("Connection reset.");
            }

            var n = Math.Min(count, at - _position);
            Array.Copy(data, _position, buffer, offset, n);
            _position += n;
            return n;
        }

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /// <summary>Returns <paramref name="bytes"/> zero bytes, then fails like a dropped connection.</summary>
    private sealed class BrokenStream(int bytes) : Stream
    {
        private int _left = bytes;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            if (_left == 0)
            {
                throw new IOException("Connection reset.");
            }

            var n = Math.Min(count, _left);
            Array.Clear(buffer, offset, n);
            _left -= n;
            return n;
        }

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
