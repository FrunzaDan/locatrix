namespace Locatrix.DataAccess.Configuration;

public sealed class RawStoreOptions
{
    /// <summary>Directory for cached downloads (git-ignored).</summary>
    public string Directory { get; set; } = "data/raw";

    /// <summary>When true, cached files are ignored and re-downloaded.</summary>
    public bool Refresh { get; set; }

    /// <summary>Politeness delay between network requests to the same run.</summary>
    public TimeSpan RequestDelay { get; set; } = TimeSpan.FromMilliseconds(250);
}
