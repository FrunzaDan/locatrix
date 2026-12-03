using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.DataAccess.Configuration;
using Microsoft.Extensions.Logging;

namespace Locatrix.DataAccess.Raw;

/// <summary>
/// Downloads source files with an on-disk cache keyed by request (URL + body). Every file is stored with its
/// SHA-256 and retrieval time so published datasets can reference exact inputs.
/// </summary>
public sealed class RawStore(HttpClient http, RawStoreOptions options, ILogger<RawStore> logger) : IRawStore, IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly SemaphoreSlim _gate = new(1, 1);

    public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
        FetchAsync(sourceId, url, body: null, ct);

    public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
        FetchAsync(sourceId, url, jsonBody, ct);

    private async Task<RawFile> FetchAsync(string sourceId, string url, string? body, CancellationToken ct)
    {
        var key = Hash(Encoding.UTF8.GetBytes(url + "\n" + body))[..24];
        var dir = Path.Combine(options.Directory, sourceId);
        var dataPath = Path.Combine(dir, key + ".bin");
        var metaPath = Path.Combine(dir, key + ".json");

        // A zero-byte cached file is never a real answer (older builds cached empty HTTP 200s): fetch it again.
        if (!options.Refresh && File.Exists(dataPath) && File.Exists(metaPath) && new FileInfo(dataPath).Length > 0)
        {
            var meta = JsonSerializer.Deserialize<RawMeta>(await File.ReadAllTextAsync(metaPath, ct), JsonOptions);
            if (meta is not null)
            {
                return new RawFile(url, dataPath, meta.Sha256, meta.RetrievedAt, FromCache: true);
            }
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

            Directory.CreateDirectory(dir);
            var (sha256, length) = await DownloadAsync(response.Content, dataPath, ct);
            if (length == 0)
            {
                // An empty success (INS TEMPO's pivot does this under load) must not be cached as the source's answer.
                File.Delete(dataPath);
                throw new SourceUnavailableException(url, (int)response.StatusCode, $"Empty answer (HTTP {(int)response.StatusCode})");
            }

            var raw = new RawFile(url, dataPath, sha256, DateTimeOffset.UtcNow, FromCache: false);
            var metaJson = JsonSerializer.Serialize(new RawMeta(url, body, raw.Sha256, raw.RetrievedAt, length), JsonOptions);
            await File.WriteAllTextAsync(metaPath, metaJson, ct);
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
    /// interrupted download never leaves a partial file where the cache would find it.
    /// </summary>
    private static async Task<(string Sha256, long Length)> DownloadAsync(HttpContent content, string dataPath, CancellationToken ct)
    {
        var partPath = dataPath + ".part";
        try
        {
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            long length = 0;
            await using (var source = await content.ReadAsStreamAsync(ct))
            await using (var target = new FileStream(partPath, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, useAsync: true))
            {
                var buffer = new byte[1 << 16];
                int read;
                while ((read = await source.ReadAsync(buffer, ct)) > 0)
                {
                    hash.AppendData(buffer, 0, read);
                    await target.WriteAsync(buffer.AsMemory(0, read), ct);
                    length += read;
                }
            }

            File.Move(partPath, dataPath, overwrite: true);
            return (Convert.ToHexStringLower(hash.GetHashAndReset()), length);
        }
        finally
        {
            File.Delete(partPath);
        }
    }

    private static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private sealed record RawMeta(string Url, string? Body, string Sha256, DateTimeOffset RetrievedAt, long Length);
}
