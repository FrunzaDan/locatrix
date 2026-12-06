namespace Locatrix.BusinessLogic.Core.Abstractions;

/// <summary>
/// Results of a heavy computation kept on disk between builds, keyed by everything they are computed from (ADR-0038; the
/// flood analysis). Implemented in DataAccess (<c>DiskComputeCache</c>: files under the raw cache folder, git-ignored).
/// One entry per area: writing a key replaces the area's other entries. <c>--refresh</c> clears an area on first use.
/// </summary>
public interface IComputeCache
{
    /// <summary>The entry of <paramref name="key"/> in <paramref name="area"/> for one forward read, or null when there is none.</summary>
    Stream? OpenRead(string area, string key);

    /// <summary>Writes an entry (complete or not at all) and removes the area's other entries.</summary>
    void Write(string area, string key, Action<Stream> write);
}
