namespace Locatrix.BusinessLogic.Abstractions;

/// <summary>A source file as downloaded (layer 1: original source data).</summary>
public sealed record RawFile(string Url, string Path, string Sha256, DateTimeOffset RetrievedAt, bool FromCache)
{
    /// <summary>The server's <c>Last-Modified</c> header when it was downloaded (null: none sent, or cached before it was kept).</summary>
    public string? LastModified { get; init; }

    /// <summary>The whole file in memory: fine for metadata and tables; large files should use <see cref="OpenRead"/>.</summary>
    public byte[] ReadAllBytes() => File.ReadAllBytes(Path);

    /// <summary>The file as a read-only stream for one forward pass (large archives: ADR-0034, B7).</summary>
    public FileStream OpenRead() =>
        new(Path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16, FileOptions.SequentialScan);
}

/// <summary>
/// Source downloads with a cache, so published datasets can reference exact inputs. Implemented in DataAccess
/// (<c>RawStore</c>: HTTP plus an on-disk cache keyed by request, downloads streamed to disk and hashed as written).
/// </summary>
public interface IRawStore
{
    Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct);

    Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct);

    /// <summary>
    /// The cached file of a request, without any network access; null when it is not cached (or the cache is being
    /// ignored, <c>--refresh</c>). Used to check a step's inputs before deciding to rebuild it.
    /// </summary>
    Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
        Task.FromResult<RawFile?>(null);
}

/// <summary>One request a step made through <see cref="IRawStore"/>, with the file it got.</summary>
public sealed record RawRequest(string SourceId, string Url, string? Body, RawFile File);

/// <summary>
/// The requests made while a scope is open (one pipeline step), so the pipeline can record which sources a step read
/// without the builders knowing (ADR-0034). Flows with the async calls of the step, including singletons it calls.
/// With <see cref="Refresh"/> the store ignores its cache for the scope's requests (a step <c>build --changed</c> runs).
/// </summary>
public sealed class RawRequestLog
{
    private static readonly AsyncLocal<RawRequestLog?> CurrentLog = new();
    private readonly List<RawRequest> _requests = [];
    private readonly Lock _lock = new();

    private RawRequestLog(bool refresh) => Refresh = refresh;

    /// <summary>The scope open in this async flow, if any.</summary>
    public static RawRequestLog? Current => CurrentLog.Value;

    public bool Refresh { get; }

    public IReadOnlyList<RawRequest> Requests
    {
        get
        {
            lock (_lock)
            {
                return [.. _requests];
            }
        }
    }

    /// <summary>Opens a scope for the current async flow; disposing it restores the previous one.</summary>
    public static Scope Begin(bool refresh = false)
    {
        var log = new RawRequestLog(refresh);
        var previous = CurrentLog.Value;
        CurrentLog.Value = log;
        return new Scope(log, previous);
    }

    public void Add(RawRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        lock (_lock)
        {
            _requests.Add(request);
        }
    }

    public sealed class Scope : IDisposable
    {
        private readonly RawRequestLog? _previous;

        internal Scope(RawRequestLog log, RawRequestLog? previous)
        {
            Log = log;
            _previous = previous;
        }

        public RawRequestLog Log { get; }

        public void Dispose() => CurrentLog.Value = _previous;
    }
}

/// <summary>
/// A source did not deliver: an HTTP error status, no answer before the timeout (<see cref="StatusCode"/> 0), or a
/// success status with an empty body. The pipeline fails that one step and keeps the previously published version.
/// </summary>
public sealed class SourceUnavailableException(string url, int statusCode, string? reason = null)
    : Exception(reason is null ? $"Source request failed with HTTP {statusCode}: {url}" : $"{reason}: {url}")
{
    public string Url { get; } = url;
    public int StatusCode { get; } = statusCode;
}
