using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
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
public sealed class RawStore(HttpClient http, RawStoreOptions options, ILogger<RawStore> logger) : IRawStore, IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    /// <summary>
    /// Cache files downloaded by this process. A refresh (<c>--refresh</c>, or a step <c>build --changed</c> runs) fetches a
    /// request once per run, however many steps ask for it (both flood artifacts read the same 966 MB file).
    /// </summary>
    private static readonly ConcurrentDictionary<string, byte> DownloadedThisRun = new(StringComparer.Ordinal);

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
        options.Refresh ? null : Remembered(await ReadCachedAsync(PathsOf(sourceId, url, jsonBody), url, ct));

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
    private static async Task<RawFile?> ReadCachedAsync((string Dir, string Data, string Meta) paths, string url, CancellationToken ct)
    {
        if (!File.Exists(paths.Data) || !File.Exists(paths.Meta) || new FileInfo(paths.Data).Length is var size && size == 0)
        {
            return null;
        }

        var meta = JsonSerializer.Deserialize<RawMeta>(await File.ReadAllTextAsync(paths.Meta, ct), JsonOptions);
        return meta is null || (meta.Length > 0 && meta.Length != size) ? null : new RawFile(url, paths.Data, meta.Sha256, meta.RetrievedAt, FromCache: true) { LastModified = meta.LastModified };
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
            return cached;
        }

        await _gate.WaitAsync(ct);
        try
        {
            Directory.CreateDirectory(paths.Dir);
            var part = new PartialDownload(paths.Data, Resumable: content is null);
            for (var attempt = 1; ; attempt++)
            {
                await Task.Delay(options.RequestDelay, ct);
                var from = part.Length;
                logger.LogInformation("GET {Url}{Body}{From}", url, content is null ? "" : " (POST)", from > 0 ? $" (resuming at {from:N0} bytes)" : "");

                using var request = new HttpRequestMessage(content is null ? HttpMethod.Get : HttpMethod.Post, url);
                if (content is not null)
                {
                    request.Content = content();
                }

                if (from > 0)
                {
                    request.Headers.Range = new RangeHeaderValue(from, null);
                    if (part.Validator() is { } validator)
                    {
                        request.Headers.IfRange = validator;
                    }
                }

                HttpResponseMessage response;
                try
                {
                    response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    // HttpClient reports its own timeout as a cancellation; it is the source's failure, not the user's.
                    throw new SourceUnavailableException(url, 0, $"No answer within {http.Timeout.TotalMinutes:0.#} min");
                }

                using var _ = response;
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
                var metaJson = JsonSerializer.Serialize(new RawMeta(url, body, raw.Sha256, raw.RetrievedAt, length, raw.LastModified), JsonOptions);
                await File.WriteAllTextAsync(paths.Meta, metaJson, ct);
                DownloadedThisRun[paths.Data] = 0;
                return raw;
            }
        }
        finally
        {
            _gate.Release();
        }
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

    private sealed record RawMeta(string Url, string? Body, string Sha256, DateTimeOffset RetrievedAt, long Length, string? LastModified = null);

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
