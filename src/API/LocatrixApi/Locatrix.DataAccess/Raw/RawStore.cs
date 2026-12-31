using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Products.Logos;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Microsoft.Extensions.Logging;

namespace Locatrix.DataAccess.Raw;

/// <summary>
/// Downloads source files with an on-disk cache keyed by request (URL + body: a JSON body, or a form's key). Every file is stored with its
/// SHA-256 and retrieval time so published datasets can reference exact inputs. Downloads stream to a partial file,
/// hashed as they are written (no whole file in memory); a GET whose body breaks off is resumed with a <c>Range</c>
/// request when the server answers 206 (from the bytes already on disk, also in a later run), else started again
/// (ADR-0049). A body shorter than the server announced (<c>Content-Length</c>, or a 206's <c>Content-Range</c> total) is a
/// download that broke off, never a cached answer (wave 24: data.gov.ro once ended a 699 MB file cleanly at 15 MB); a cached
/// file whose size differs from the length its metadata recorded counts as missing. Every request is added to the open <see cref="RawRequestLog"/>, so the pipeline knows which sources a step
/// read (ADR-0034).
/// </summary>
/// <remarks>
/// A step <c>build --changed</c> runs asks for each GET it has cached with the copy's validators, and downloads the file
/// only when the server's answer does not say it is the same one (<see cref="CachedCopy"/>); <c>--refresh</c> downloads
/// unconditionally. A GET answered 408, 429 or 5xx, or not at all, is asked again (<see cref="SendAsync"/>).
/// </remarks>
public sealed class RawStore(HttpClient http, RawStoreOptions options, ILogger<RawStore> logger) : IRawStore, IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>
    /// Cache files downloaded, or found unchanged at their source, by this process. A refresh (<c>--refresh</c>, or a step
    /// <c>build --changed</c> runs) asks for a request once per run, however many steps read it (both flood artifacts read
    /// the same 966 MB file).
    /// </summary>
    private static readonly ConcurrentDictionary<string, byte> DownloadedThisRun = new(StringComparer.Ordinal);

    /// <summary>Hosts whose last GET failed after every attempt: asked once per request, without waiting, until one answers.</summary>
    private readonly ConcurrentDictionary<string, byte> _failingHosts = new(StringComparer.OrdinalIgnoreCase);

    private readonly SemaphoreSlim _gate = new(1, 1);

    public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
        FetchAsync(sourceId, url, body: null, content: null, ct);

    public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
        FetchAsync(sourceId, url, jsonBody, () => new StringContent(jsonBody, Encoding.UTF8, "application/json"), ct);

    /// <summary>
    /// Posts the fields URL-encoded in the order given; cached under <see cref="RawForm.Key"/> of the sorted fields, which
    /// the metadata and the request log keep as the body (the fields themselves are not stored).
    /// </summary>
    public Task<RawFile> PostFormAsync(string sourceId, string url, IReadOnlyList<KeyValuePair<string, string>> fields, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(fields);
        return FetchAsync(sourceId, url, RawForm.Key(fields), () => new FormUrlEncodedContent(fields), ct);
    }

    public async Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
        options.Refresh ? null : Remembered((await ReadCachedAsync(PathsOf(sourceId, url, jsonBody), url, ct))?.File);

    private static RawFile? Remembered(RawFile? file)
    {
        if (file is not null)
        {
            RawFile.Remember(file);
        }

        return file;
    }

    private (string Dir, string Data, string Meta) PathsOf(string sourceId, string url, string? body)
    {
        var key = Hash(Encoding.UTF8.GetBytes(url + "\n" + body))[..24];
        var dir = Path.Combine(options.Directory, sourceId);
        return (dir, Path.Combine(dir, key + ".bin"), Path.Combine(dir, key + ".json"));
    }

    /// <summary>
    /// A zero-byte cached file is never a real answer (older builds cached empty HTTP 200s), and a file whose size is not the
    /// length its metadata recorded was changed or cut on disk: both count as missing.
    /// </summary>
    private static async Task<CachedCopy?> ReadCachedAsync((string Dir, string Data, string Meta) paths, string url, CancellationToken ct)
    {
        if (!File.Exists(paths.Data) || !File.Exists(paths.Meta) || new FileInfo(paths.Data).Length is var size && size == 0)
        {
            return null;
        }

        var meta = JsonSerializer.Deserialize<RawMeta>(await File.ReadAllTextAsync(paths.Meta, ct), JsonOptions);
        return meta is null || (meta.Length > 0 && meta.Length != size)
            ? null
            : new CachedCopy(new RawFile(url, paths.Data, meta.Sha256, meta.RetrievedAt, FromCache: true) { LastModified = meta.LastModified }, meta, size);
    }

    /// <param name="body">The request's cache key besides the URL: the JSON body, a form's <see cref="RawForm.Key"/>, or null for a GET.</param>
    /// <param name="content">The body sent (a POST); null for a GET.</param>
    private async Task<RawFile> FetchAsync(string sourceId, string url, string? body, Func<HttpContent>? content, CancellationToken ct)
    {
        RawFile file;
        try
        {
            file = await FetchFileAsync(sourceId, url, body, content, ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && ex is SourceUnavailableException or HttpRequestException or IOException)
        {
            // A step may go on without the file; its fingerprint must not say it read everything (ADR-0038).
            RawRequestLog.Current?.AddFailure(new RawFailure(sourceId, url, body, (ex as SourceUnavailableException)?.StatusCode ?? 0));
            throw;
        }

        RawFile.Remember(file);
        RawRequestLog.Current?.Add(new RawRequest(sourceId, url, body, file));
        return file;
    }

    private async Task<RawFile> FetchFileAsync(string sourceId, string url, string? body, Func<HttpContent>? content, CancellationToken ct)
    {
        var paths = PathsOf(sourceId, url, body);
        var refresh = (options.Refresh || RawRequestLog.Current?.Refresh == true) && !DownloadedThisRun.ContainsKey(paths.Data);
        if (!refresh && await ReadCachedAsync(paths, url, ct) is { } cached)
        {
            return cached.File;
        }

        await _gate.WaitAsync(ct);
        try
        {
            Directory.CreateDirectory(paths.Dir);
            // Under --changed, the copy the server is asked about. --refresh is the way to force a download; a post is always sent.
            var known = refresh && !options.Refresh && content is null ? await ReadCachedAsync(paths, url, ct) : null;
            var conditional = known is not null;
            var part = new PartialDownload(paths.Data, Resumable: content is null);
            for (var attempt = 1; ; attempt++)
            {
                var from = part.Length;
                using var response = await SendAsync(url, () => Request(url, content, part, from, conditional && from == 0 ? known : null), retry: content is null, optional: sourceId == LogoFinder.RawSourceId, ct);
                if (response.StatusCode == HttpStatusCode.NotModified && conditional && from == 0)
                {
                    if (known!.IsConfirmedBy(response))
                    {
                        return await KeepAsync(known, response, paths, ct);
                    }

                    // "Not modified since" that does not name our version: the headers of a full answer decide.
                    conditional = false;
                    continue;
                }

                if (response.StatusCode == HttpStatusCode.OK && known?.IsStillServedBy(response) == true)
                {
                    part.Delete(); // left by an earlier download of a version the server no longer has
                    return await KeepAsync(known, response, paths, ct);
                }

                if (response.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable && from > 0 && attempt < options.DownloadAttempts)
                {
                    // The partial file is not a prefix of what the server has now: start again.
                    logger.LogWarning("{Url}: the server cannot resume at {From:N0} bytes (HTTP 416); downloading from the start", url, from);
                    part.Delete();
                    continue;
                }

                if (!response.IsSuccessStatusCode)
                {
                    throw new SourceUnavailableException(url, (int)response.StatusCode);
                }

                var resumes = from > 0 && response.StatusCode == HttpStatusCode.PartialContent && response.Content.Headers.ContentRange?.From == from;
                if (from > 0 && !resumes)
                {
                    // HTTP 200 (no ranges, or the file changed: If-Range) or a range we did not ask for: the whole file again.
                    logger.LogInformation("{Url}: HTTP {Status} to a range request; downloading from the start", url, (int)response.StatusCode);
                }

                if (response.StatusCode == HttpStatusCode.PartialContent && !resumes)
                {
                    part.Delete();
                    if (attempt < options.DownloadAttempts)
                    {
                        continue;
                    }

                    throw new SourceUnavailableException(url, 206, "A partial answer to a request for the whole file");
                }

                if (!resumes)
                {
                    part.Start(response);
                }

                (string Sha256, long Length) written;
                try
                {
                    written = await DownloadAsync(response, url, part, resumes, ExpectedLength(response, resumes, from), options.ReadIdleTimeout ?? http.Timeout, ct);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested && part.Resumable && part.Length > (resumes ? from : 0) && attempt < options.DownloadAttempts &&
                                           ex is IOException or HttpRequestException or SourceUnavailableException)
                {
                    // The body broke off after some progress: the next attempt asks for the rest (ADR-0049).
                    logger.LogWarning("{Url}: download broke off at {Length:N0} bytes ({Reason}); attempt {Next} of {Max}", url, part.Length, ex.Message, attempt + 1, options.DownloadAttempts);
                    continue;
                }

                var (sha256, length) = written;
                if (length == 0)
                {
                    // An empty success (INS TEMPO's pivot does this under load) must not be cached as the source's answer.
                    part.Delete();
                    throw new SourceUnavailableException(url, (int)response.StatusCode, $"Empty answer (HTTP {(int)response.StatusCode})");
                }

                part.MoveTo(paths.Data);
                var raw = new RawFile(url, paths.Data, sha256, DateTimeOffset.UtcNow, FromCache: false)
                {
                    LastModified = HttpRemoteFiles.LastModifiedOf(response) ?? part.LastModified,
                };
                await WriteMetaAsync(paths.Meta, new RawMeta(url, body, raw.Sha256, raw.RetrievedAt, length, raw.LastModified, CachedCopy.StrongETag(response)), ct);
                DownloadedThisRun[paths.Data] = 0;
                return raw;
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private static HttpRequestMessage Request(string url, Func<HttpContent>? content, PartialDownload part, long from, CachedCopy? known)
    {
        var request = new HttpRequestMessage(content is null ? HttpMethod.Get : HttpMethod.Post, url) { Content = content?.Invoke() };
        if (from > 0)
        {
            request.Headers.Range = new RangeHeaderValue(from, null);
            if (part.Validator() is { } validator)
            {
                request.Headers.IfRange = validator;
            }
        }

        known?.AddValidators(request.Headers);
        return request;
    }

    /// <summary>
    /// Sends a request and returns once the headers are in. With <paramref name="retry"/> (GETs), an answer of 408, 429 or
    /// 5xx and a failed connection are tried again after a growing wait, or after the server's <c>Retry-After</c>; a server
    /// that asks for longer than <see cref="RawStoreOptions.MaxRetryWait"/> is left alone and the request fails. A host
    /// that failed every attempt gets one attempt per request until it answers, so a dead host costs its waits once.
    /// Never tried again here: a post (TEMPO's client retries its own; senat.ro refuses a stale form with an error), a
    /// timeout (it already waited minutes; TEMPO can hang for hours), a refused certificate. Nor, for an
    /// <paramref name="optional"/> file (a publisher's logo, which a build does without), a host name that does not resolve;
    /// for a source's data that may be our own network failing for a moment, so it is tried again.
    /// </summary>
    private async Task<HttpResponseMessage> SendAsync(string url, Func<HttpRequestMessage> build, bool retry, bool optional, CancellationToken ct)
    {
        var host = new Uri(url).Host;
        var attempts = retry && !_failingHosts.ContainsKey(host) ? options.RequestAttempts : 1;
        for (var attempt = 1; ; attempt++)
        {
            await Task.Delay(options.RequestDelay, ct);
            using var request = build();
            var from = request.Headers.Range?.Ranges.FirstOrDefault()?.From;
            logger.LogInformation("GET {Url}{Body}{From}", url, request.Content is null ? "" : " (POST)", from > 0 ? $" (resuming at {from:N0} bytes)" : "");

            var wait = options.RetryDelay * Math.Pow(2, attempt - 1);
            string problem;
            try
            {
                var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
                var status = (int)response.StatusCode;
                if (status is not (408 or 429 or >= 500))
                {
                    _failingHosts.TryRemove(host, out _);
                    return response;
                }

                wait = RetryAfter(response) ?? wait;
                response.Dispose();
                if (attempt >= attempts || wait > options.MaxRetryWait)
                {
                    MarkFailing(host, retry);
                    throw new SourceUnavailableException(url, status) { Attempts = attempt };
                }

                problem = $"HTTP {status}";
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                // HttpClient reports its own timeout as a cancellation; it is the source's failure, not the user's.
                throw new SourceUnavailableException(url, 0, $"No answer within {http.Timeout.TotalMinutes:0.#} min");
            }
            catch (HttpRequestException ex)
            {
                if (optional && ex.InnerException is SocketException { SocketErrorCode: SocketError.HostNotFound })
                {
                    throw; // not marked as failing: a source's data on that host keeps its attempts
                }

                if (attempt >= attempts || ex.InnerException is AuthenticationException)
                {
                    MarkFailing(host, retry);
                    throw;
                }

                problem = ex.Message;
            }

            logger.LogWarning("{Url}: {Problem}; attempt {Next} of {Max} in {Wait:0.#} s", url, problem, attempt + 1, attempts, wait.TotalSeconds);
            try
            {
                await Task.Delay(wait, ct);
            }
            catch (OperationCanceledException)
            {
                // A caller with a time limit of its own (the logos: 10 s an address) gave up while waiting: the host failed all the same.
                MarkFailing(host, retry);
                throw;
            }
        }
    }

    private void MarkFailing(string host, bool retried)
    {
        if (retried)
        {
            _failingHosts[host] = 0;
        }
    }

    /// <summary>How long the server asks to wait: seconds, or until a date (a past one: no wait); null when it does not say.</summary>
    private static TimeSpan? RetryAfter(HttpResponseMessage response) => response.Headers.RetryAfter switch
    {
        { Delta: { } delta } => delta,
        { Date: { } date } => date > DateTimeOffset.UtcNow ? date - DateTimeOffset.UtcNow : TimeSpan.Zero,
        _ => null,
    };

    /// <summary>
    /// The cached file, still the server's: nothing is downloaded, its SHA-256 and retrieval time stay, and the validators
    /// the answer brought are recorded (a file cached before dates were kept gets its date here). An answer whose body was
    /// about to come is dropped unread by its disposal (<see cref="UnreadBodies"/>).
    /// </summary>
    private async Task<RawFile> KeepAsync(CachedCopy known, HttpResponseMessage response, (string Dir, string Data, string Meta) paths, CancellationToken ct)
    {
        var meta = known.Learned(response);
        if (meta != known.Meta)
        {
            await WriteMetaAsync(paths.Meta, meta, ct);
        }

        logger.LogInformation("{Url}: unchanged at the source (HTTP {Status}{Dated}); kept the file of {RetrievedAt:yyyy-MM-dd}, {Length:N0} bytes not downloaded",
            meta.Url, (int)response.StatusCode, meta.LastModified is { } date ? $", dated {date}" : "", meta.RetrievedAt, known.Length);
        DownloadedThisRun[paths.Data] = 0;
        return known.File with { LastModified = meta.LastModified };
    }

    /// <summary>Writes the metadata whole or not at all: a kept file's is rewritten, and half of one would lose the file.</summary>
    private static async Task WriteMetaAsync(string path, RawMeta meta, CancellationToken ct)
    {
        var temporary = path + ".part";
        await File.WriteAllTextAsync(temporary, JsonSerializer.Serialize(meta, JsonOptions), ct);
        File.Move(temporary, path, overwrite: true);
    }

    public void Dispose() => _gate.Dispose();

    /// <summary>
    /// The whole file's length the server announced: a resumed 206's <c>Content-Range</c> total (else the bytes on disk plus
    /// its <c>Content-Length</c>), or a full answer's <c>Content-Length</c>; null when the server sent none (chunked).
    /// No automatic decompression is configured, so <c>Content-Length</c> counts the bytes written.
    /// </summary>
    private static long? ExpectedLength(HttpResponseMessage response, bool resumes, long from)
    {
        var headers = response.Content.Headers;
        return resumes
            ? headers.ContentRange?.Length ?? (headers.ContentLength is { } rest ? from + rest : null)
            : headers.ContentLength;
    }

    /// <summary>
    /// Streams the response body to the partial file next to the cache entry, hashing it as it is written (when resuming,
    /// the bytes already there are hashed first), so a large file (the 966 MB risk-zone geodatabase, ADR-0017; APIA's
    /// 1.6 GB parcels, ADR-0049) never sits in memory, and the cache never finds a partial file: the caller moves it into
    /// place. A body that stops sending for <paramref name="idle"/> is the source failing
    /// (<see cref="SourceUnavailableException"/>), not a hang. When the body breaks off, a GET's partial file is kept for
    /// a resumed request; any other is deleted. A body that ends before <paramref name="expected"/> bytes broke off too
    /// (<see cref="IOException"/>), so the caller resumes or retries it instead of caching it.
    /// </summary>
    private static async Task<(string Sha256, long Length)> DownloadAsync(
        HttpResponseMessage response, string url, PartialDownload part, bool append, long? expected, TimeSpan idle, CancellationToken ct)
    {
        long length = 0;
        var done = false;
        try
        {
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            using var stall = CancellationTokenSource.CreateLinkedTokenSource(ct);
            var buffer = new byte[1 << 16];
            await using (var target = new FileStream(part.Path, append ? FileMode.Open : FileMode.Create, FileAccess.ReadWrite, FileShare.None, 1 << 16, useAsync: true))
            {
                int read;
                if (append)
                {
                    while ((read = await target.ReadAsync(buffer, ct)) > 0)
                    {
                        hash.AppendData(buffer, 0, read);
                        length += read;
                    }
                }

                await using var source = await response.Content.ReadAsStreamAsync(ct);
                while (true)
                {
                    stall.CancelAfter(idle);
                    read = await source.ReadAsync(buffer, stall.Token);
                    if (read == 0)
                    {
                        break;
                    }

                    hash.AppendData(buffer, 0, read);
                    await target.WriteAsync(buffer.AsMemory(0, read), ct);
                    length += read;
                }
            }

            if (expected is { } whole && length != whole)
            {
                throw new IOException($"{url}: the body ended at {length:N0} of the {whole:N0} bytes the server announced");
            }

            done = true;
            return (Convert.ToHexStringLower(hash.GetHashAndReset()), length);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new SourceUnavailableException(url, (int)response.StatusCode,
                $"No data for {idle.TotalMinutes:0.#} min after {length:N0} bytes");
        }
        finally
        {
            if (!done && !part.Resumable)
            {
                part.Delete();
            }
        }
    }

    private static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    /// <summary>What a partial file was downloaded from: the server's validators, sent as <c>If-Range</c> when resuming.</summary>
    private sealed record PartMeta(string? ETag, string? LastModified);

    /// <summary>
    /// A download in progress, <c>&lt;entry&gt;.bin.part</c> next to the cache entry, with its validators in
    /// <c>&lt;entry&gt;.bin.part-meta</c> (ADR-0049). Only a GET is resumable; a POST's partial file is deleted on failure.
    /// </summary>
    private sealed class PartialDownload(string dataPath, bool Resumable)
    {
        public string Path { get; } = dataPath + ".part";

        public bool Resumable { get; } = Resumable;

        private string MetaPath => dataPath + ".part-meta";

        /// <summary>Bytes already on disk (0 when there is no partial file or it cannot be resumed).</summary>
        public long Length => Resumable && File.Exists(Path) ? new FileInfo(Path).Length : 0;

        /// <summary>The <c>Last-Modified</c> header of the response that started the file, if any.</summary>
        public string? LastModified => ReadMeta()?.LastModified;

        /// <summary>The validator for <c>If-Range</c>: the strong ETag, else the <c>Last-Modified</c> date; null when neither was sent.</summary>
        public RangeConditionHeaderValue? Validator()
        {
            var meta = ReadMeta();
            if (meta?.ETag is { } etag && !etag.StartsWith("W/", StringComparison.Ordinal) && EntityTagHeaderValue.TryParse(etag, out var tag))
            {
                return new RangeConditionHeaderValue(tag);
            }

            return meta?.LastModified is { } modified && DateTimeOffset.TryParse(modified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date)
                ? new RangeConditionHeaderValue(date)
                : null;
        }

        /// <summary>A new download from byte 0: the response's validators are kept for a later resume.</summary>
        public void Start(HttpResponseMessage response)
        {
            var meta = new PartMeta(response.Headers.ETag?.ToString(), HttpRemoteFiles.LastModifiedOf(response));
            File.WriteAllText(MetaPath, JsonSerializer.Serialize(meta, JsonOptions));
        }

        public void MoveTo(string target)
        {
            File.Move(Path, target, overwrite: true);
            File.Delete(MetaPath);
        }

        public void Delete()
        {
            File.Delete(Path);
            File.Delete(MetaPath);
        }

        private PartMeta? ReadMeta()
        {
            try
            {
                return File.Exists(MetaPath) ? JsonSerializer.Deserialize<PartMeta>(File.ReadAllText(MetaPath), JsonOptions) : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }
    }
}
