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
}
