using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;

namespace Locatrix.Ingestion.Raw;

/// <summary>A source file as downloaded (layer 1: original source data).</summary>
public sealed record RawFile(string Url, string Path, string Sha256, DateTimeOffset RetrievedAt, bool FromCache)
{
    public byte[] ReadAllBytes() => File.ReadAllBytes(Path);
}

public sealed class RawStoreOptions
{
    /// <summary>Directory for cached downloads (git-ignored).</summary>
    public string Directory { get; set; } = "data/raw";

    /// <summary>When true, cached files are ignored and re-downloaded.</summary>
    public bool Refresh { get; set; }

    /// <summary>Politeness delay between network requests to the same run.</summary>
    public TimeSpan RequestDelay { get; set; } = TimeSpan.FromMilliseconds(250);
}

/// <summary>
/// Downloads source files with an on-disk cache keyed by request (URL + body). Every file is stored with its
/// SHA-256 and retrieval time so published datasets can reference exact inputs.
/// </summary>
public sealed class RawStore(HttpClient http, RawStoreOptions options, ILogger<RawStore> logger) : IDisposable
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

        if (!options.Refresh && File.Exists(dataPath) && File.Exists(metaPath))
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

            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (!response.IsSuccessStatusCode)
            {
                throw new SourceUnavailableException(url, (int)response.StatusCode);
            }

            var bytes = await response.Content.ReadAsByteArrayAsync(ct);
            Directory.CreateDirectory(dir);
            await File.WriteAllBytesAsync(dataPath, bytes, ct);

            var raw = new RawFile(url, dataPath, Hash(bytes), DateTimeOffset.UtcNow, FromCache: false);
            var metaJson = JsonSerializer.Serialize(new RawMeta(url, body, raw.Sha256, raw.RetrievedAt, bytes.Length), JsonOptions);
            await File.WriteAllTextAsync(metaPath, metaJson, ct);
            return raw;
        }
        finally
        {
            _gate.Release();
        }
    }

    public void Dispose() => _gate.Dispose();

    private static string Hash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));

    private sealed record RawMeta(string Url, string? Body, string Sha256, DateTimeOffset RetrievedAt, long Length);
}

public sealed class SourceUnavailableException(string url, int statusCode)
    : Exception($"Source request failed with HTTP {statusCode}: {url}")
{
    public string Url { get; } = url;
    public int StatusCode { get; } = statusCode;
}
