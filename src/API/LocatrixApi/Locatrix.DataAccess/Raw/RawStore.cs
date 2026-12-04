using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Microsoft.Extensions.Logging;

namespace Locatrix.DataAccess.Raw;

/// <summary>
/// Downloads source files with an on-disk cache keyed by request (URL + body). Every file is stored with its
/// SHA-256 and retrieval time so published datasets can reference exact inputs. Downloads stream to a temporary file,
/// hashed as they are written (no whole file in memory); every request is added to the open
/// <see cref="RawRequestLog"/>, so the pipeline knows which sources a step read (ADR-0034).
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
        FetchAsync(sourceId, url, body: null, ct);

    public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
        FetchAsync(sourceId, url, jsonBody, ct);

    public async Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
        options.Refresh ? null : await ReadCachedAsync(PathsOf(sourceId, url, jsonBody), url, ct);

    private (string Dir, string Data, string Meta) PathsOf(string sourceId, string url, string? body)
    {
        var key = Hash(Encoding.UTF8.GetBytes(url + "\n" + body))[..24];
        var dir = Path.Combine(options.Directory, sourceId);
        return (dir, Path.Combine(dir, key + ".bin"), Path.Combine(dir, key + ".json"));
    }

    /// <summary>A zero-byte cached file is never a real answer (older builds cached empty HTTP 200s): it counts as missing.</summary>
    private static async Task<RawFile?> ReadCachedAsync((string Dir, string Data, string Meta) paths, string url, CancellationToken ct)
    {
        if (!File.Exists(paths.Data) || !File.Exists(paths.Meta) || new FileInfo(paths.Data).Length == 0)
        {
            return null;
        }

        var meta = JsonSerializer.Deserialize<RawMeta>(await File.ReadAllTextAsync(paths.Meta, ct), JsonOptions);
        return meta is null ? null : new RawFile(url, paths.Data, meta.Sha256, meta.RetrievedAt, FromCache: true) { LastModified = meta.LastModified };
    }

    private async Task<RawFile> FetchAsync(string sourceId, string url, string? body, CancellationToken ct)
    {
        RawFile file;
        try
        {
            file = await FetchFileAsync(sourceId, url, body, ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && ex is SourceUnavailableException or HttpRequestException or IOException)
        {
            // A step may go on without the file; its fingerprint must not say it read everything (ADR-0038).
            RawRequestLog.Current?.AddFailure(new RawFailure(sourceId, url, body, (ex as SourceUnavailableException)?.StatusCode ?? 0));
            throw;
        }

        RawRequestLog.Current?.Add(new RawRequest(sourceId, url, body, file));
        return file;
    }

    private async Task<RawFile> FetchFileAsync(string sourceId, string url, string? body, CancellationToken ct)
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
            await Task.Delay(options.RequestDelay, ct);
            logger.LogInformation("GET {Url}{Body}", url, body is null ? "" : " (POST)");

            using var request = new HttpRequestMessage(body is null ? HttpMethod.Get : HttpMethod.Post, url);
            if (body is not null)
            {
                request.Content = new StringContent(body, Encoding.UTF8, "application/json");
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
            if (!response.IsSuccessStatusCode)
            {
                throw new SourceUnavailableException(url, (int)response.StatusCode);
            }

            Directory.CreateDirectory(paths.Dir);
            var (sha256, length) = await DownloadAsync(response, url, paths.Data, options.ReadIdleTimeout ?? http.Timeout, ct);
            if (length == 0)
            {
                // An empty success (INS TEMPO's pivot does this under load) must not be cached as the source's answer.
                File.Delete(paths.Data);
                throw new SourceUnavailableException(url, (int)response.StatusCode, $"Empty answer (HTTP {(int)response.StatusCode})");
            }

            var raw = new RawFile(url, paths.Data, sha256, DateTimeOffset.UtcNow, FromCache: false)
            {
                LastModified = HttpRemoteFiles.LastModifiedOf(response),
            };
            var metaJson = JsonSerializer.Serialize(new RawMeta(url, body, raw.Sha256, raw.RetrievedAt, length, raw.LastModified), JsonOptions);
            await File.WriteAllTextAsync(paths.Meta, metaJson, ct);
            DownloadedThisRun[paths.Data] = 0;
            return raw;
        }
        finally
        {
            _gate.Release();
        }
    }

    public void Dispose() => _gate.Dispose();

    /// <summary>
    /// Streams the response body to a temporary file next to <paramref name="dataPath"/>, hashing it as it is written,
    /// then moves it into place: a large file (the 966 MB risk-zone geodatabase, ADR-0017) never sits in memory, and an
    /// interrupted download never leaves a partial file where the cache would find it. A body that stops sending for
    /// <paramref name="idle"/> is the source failing (<see cref="SourceUnavailableException"/>), not a hang.
    /// </summary>
    private static async Task<(string Sha256, long Length)> DownloadAsync(
        HttpResponseMessage response, string url, string dataPath, TimeSpan idle, CancellationToken ct)
    {
        var partPath = $"{dataPath}.{Guid.NewGuid():N}.part";
        long length = 0;
        try
        {
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            using var stall = CancellationTokenSource.CreateLinkedTokenSource(ct);
            await using (var source = await response.Content.ReadAsStreamAsync(ct))
            await using (var target = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, useAsync: true))
            {
                var buffer = new byte[1 << 16];
                int read;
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

            File.Move(partPath, dataPath, overwrite: true);
            return (Convert.ToHexStringLower(hash.GetHashAndReset()), length);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new SourceUnavailableException(url, (int)response.StatusCode,
                $"No data for {idle.TotalMinutes:0.#} min after {length:N0} bytes");
        }
        finally
        {
            File.Delete(partPath);
        }
    }

    private static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private sealed record RawMeta(string Url, string? Body, string Sha256, DateTimeOffset RetrievedAt, long Length, string? LastModified = null);
}
