namespace Locatrix.BusinessLogic.Abstractions;

/// <summary>A source file as downloaded (layer 1: original source data).</summary>
public sealed record RawFile(string Url, string Path, string Sha256, DateTimeOffset RetrievedAt, bool FromCache)
{
    public byte[] ReadAllBytes() => File.ReadAllBytes(Path);
}

/// <summary>
/// Source downloads with a cache, so published datasets can reference exact inputs. Implemented in DataAccess
/// (<c>RawStore</c>: HTTP plus an on-disk cache keyed by request).
/// </summary>
public interface IRawStore
{
    Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct);

    Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct);
}

/// <summary>A source answered with an HTTP error status.</summary>
public sealed class SourceUnavailableException(string url, int statusCode)
    : Exception($"Source request failed with HTTP {statusCode}: {url}")
{
    public string Url { get; } = url;
    public int StatusCode { get; } = statusCode;
}
