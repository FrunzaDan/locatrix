namespace Locatrix.BusinessLogic.Core.Abstractions;

/// <summary>A source file as downloaded (layer 1: original source data).</summary>
public sealed record RawFile(string Url, string Path, string Sha256, DateTimeOffset RetrievedAt, bool FromCache)
{
    /// <summary>The server's <c>Last-Modified</c> header when it was downloaded (null: none sent, or cached before it was kept).</summary>
    public string? LastModified { get; init; }

    /// <summary>The whole file in memory: fine for metadata and tables; large files should use <see cref="OpenRead"/>.</summary>
    public byte[] ReadAllBytes()
    {
        var bytes = File.ReadAllBytes(Path);
        Loaded.AddOrUpdate(bytes, this);
        return bytes;
    }

    /// <summary>The file as a read-only stream for one forward pass (large archives: ADR-0034, B7).</summary>
    public FileStream OpenRead() =>
        new(Path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16, FileOptions.SequentialScan);

    /// <summary>
    /// The raw file whose <see cref="ReadAllBytes"/> returned exactly this array (same object, not equal content); null for
    /// any other array. A format reader's error names the file only on this exact match, never a guess.
    /// </summary>
    public static RawFile? Of(byte[] bytes) => Loaded.TryGetValue(bytes, out var file) ? file : null;

    /// <summary>The raw file the store gave for the cache file at <paramref name="path"/>, if this process fetched or found it.</summary>
    public static RawFile? Find(string path) => Known.GetValueOrDefault(path);

    /// <summary>Remembers a file the store handed out, for <see cref="Find"/>. Called by the raw stores.</summary>
    public static void Remember(RawFile file)
    {
        ArgumentNullException.ThrowIfNull(file);
        Known[file.Path] = file;
    }

    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<byte[], RawFile> Loaded = new();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, RawFile> Known = new(StringComparer.Ordinal);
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
    /// An HTML form posted as <c>application/x-www-form-urlencoded</c> (an ASP.NET page's view state, wave 17 S), cached like
    /// a GET: the cache key is the URL and <see cref="RawForm.Key"/> of the sorted fields, which is also the request's
    /// <see cref="RawRequest.Body"/> (a short hash, not the view state itself). Stores that cannot post a form throw.
    /// </summary>
    Task<RawFile> PostFormAsync(string sourceId, string url, IReadOnlyList<KeyValuePair<string, string>> fields, CancellationToken ct) =>
        throw new NotSupportedException($"This raw store cannot post a form ({url}).");

    /// <summary>
    /// The cached file of a request, without any network access; null when it is not cached (or the cache is being
    /// ignored, <c>--refresh</c>). Used to check a step's inputs before deciding to rebuild it.
    /// </summary>
    Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
        Task.FromResult<RawFile?>(null);
}

/// <summary>The cache key of a form post (<see cref="IRawStore.PostFormAsync"/>).</summary>
public static class RawForm
{
    /// <summary>
    /// <c>form sha256:&lt;hex&gt;</c> of the fields' URL-encoded <c>name=value</c> pairs, sorted (ordinal): the same fields in any
    /// order give the same key; a view state of hundreds of kilobytes becomes 76 characters in the cache's metadata and in
    /// the step's fingerprint (ADR-0038).
    /// </summary>
    public static string Key(IEnumerable<KeyValuePair<string, string>> fields)
    {
        ArgumentNullException.ThrowIfNull(fields);
        var canonical = string.Join("&", fields
            .Select(f => Uri.EscapeDataString(f.Key) + "=" + Uri.EscapeDataString(f.Value))
            .Order(StringComparer.Ordinal));
        return "form sha256:" + Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(canonical)));
    }
}

/// <summary>One request a step made through <see cref="IRawStore"/>, with the file it got.</summary>
public sealed record RawRequest(string SourceId, string Url, string? Body, RawFile File);

/// <summary>A request through <see cref="IRawStore"/> that got no file: its HTTP status, or 0 for a timeout or a network error.</summary>
public sealed record RawFailure(string SourceId, string Url, string? Body, int StatusCode);

/// <summary>
/// The requests made while a scope is open (one pipeline step), so the pipeline can record which sources a step read
/// without the builders knowing (ADR-0034). Flows with the async calls of the step, including singletons it calls.
/// With <see cref="Refresh"/> the store asks the source again for the scope's requests (a step <c>build --changed</c> runs):
/// a GET is downloaded only when the source no longer has the cached file, a post always.
/// </summary>
public sealed class RawRequestLog
{
    private static readonly AsyncLocal<RawRequestLog?> CurrentLog = new();
    private readonly List<RawRequest> _requests = [];
    private readonly List<RawRequest> _shared = [];
    private readonly List<RawFailure> _failures = [];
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

    /// <summary>
    /// Requests an earlier step made for a result this step reused from an in-process cache (the flood analysis, the
    /// OpenStreetMap extract): part of the step's fingerprint (ADR-0038), not of its <c>sources</c> (ADR-0034).
    /// </summary>
    public IReadOnlyList<RawRequest> Shared
    {
        get
        {
            lock (_lock)
            {
                return [.. _shared];
            }
        }
    }

    /// <summary>
    /// Requests that got no file (an HTTP error, a timeout, an empty answer), even if the step went on without them. A
    /// step with a failure that no later request of the same URL and body made good records no fingerprint, so the next
    /// build tries again (ADR-0038); a 404 or 410 is the source's answer that there is no such file, and does not count.
    /// </summary>
    public IReadOnlyList<RawFailure> Failures
    {
        get
        {
            lock (_lock)
            {
                return [.. _failures];
            }
        }
    }

    /// <summary>The failures no later request made good, apart from "not found" (see <see cref="Failures"/>).</summary>
    public IReadOnlyList<RawFailure> Unresolved
    {
        get
        {
            lock (_lock)
            {
                return [.. _failures.Where(f => f.StatusCode is not (404 or 410) && !_requests.Any(r => r.Url == f.Url && r.Body == f.Body))];
            }
        }
    }

    public void AddFailure(RawFailure failure)
    {
        ArgumentNullException.ThrowIfNull(failure);
        lock (_lock)
        {
            _failures.Add(failure);
        }
    }

    /// <summary>The requests this scope has made so far, so a shared computation can tell which ones were its own.</summary>
    public int Count
    {
        get
        {
            lock (_lock)
            {
                return _requests.Count;
            }
        }
    }

    public void Add(RawRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        lock (_lock)
        {
            _requests.Add(request);
        }
    }

    /// <summary>The requests made since <see cref="Count"/> was <paramref name="mark"/>.</summary>
    public IReadOnlyList<RawRequest> Since(int mark)
    {
        lock (_lock)
        {
            return [.. _requests.Skip(mark)];
        }
    }

    /// <summary>Records requests of a reused computation (see <see cref="Shared"/>).</summary>
    public void AddShared(IEnumerable<RawRequest> requests)
    {
        ArgumentNullException.ThrowIfNull(requests);
        lock (_lock)
        {
            _shared.AddRange(requests);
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

    /// <summary>How often the raw store asked before giving up; above 1, a caller with retries of its own must not start again.</summary>
    public int Attempts { get; init; } = 1;
}
