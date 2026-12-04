using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Sources;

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

        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test")));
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
        Assert.Empty(Directory.GetFiles(Path.Combine(_dir, "test")));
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
