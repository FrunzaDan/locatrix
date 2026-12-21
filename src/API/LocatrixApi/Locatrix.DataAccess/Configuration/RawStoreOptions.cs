namespace Locatrix.DataAccess.Configuration;

public sealed class RawStoreOptions
{
    /// <summary>Directory for cached downloads (git-ignored).</summary>
    public string Directory { get; set; } = "data/raw";

    /// <summary>When true, cached files are ignored and re-downloaded.</summary>
    public bool Refresh { get; set; }

    /// <summary>Politeness delay between network requests to the same run.</summary>
    public TimeSpan RequestDelay { get; set; } = TimeSpan.FromMilliseconds(250);

    /// <summary>
    /// A download that sends no data for this long fails as <c>SourceUnavailableException</c> (the HTTP timeout only covers
    /// the wait for the headers). Null: the HTTP client's timeout.
    /// </summary>
    public TimeSpan? ReadIdleTimeout { get; set; }

    /// <summary>
    /// Requests per download: a GET whose body breaks off after some progress is asked again for the rest (HTTP 206), or
    /// from the start when the server ignores ranges (ADR-0049). The partial file stays for the next run after the last.
    /// </summary>
    public int DownloadAttempts { get; set; } = 3;

    /// <summary>Attempts per GET when the server answers 408, 429 or 5xx or the connection fails (a post is sent once).</summary>
    public int RequestAttempts { get; set; } = 5;

    /// <summary>Wait before the second attempt of a request, doubled before each later one; a <c>Retry-After</c> replaces it.</summary>
    public TimeSpan RetryDelay { get; set; } = TimeSpan.FromSeconds(2);

    /// <summary>A server whose <c>Retry-After</c> asks for longer than this is not asked again: the request fails.</summary>
    public TimeSpan MaxRetryWait { get; set; } = TimeSpan.FromMinutes(2);
}
