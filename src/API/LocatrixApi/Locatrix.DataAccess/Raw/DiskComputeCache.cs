using System.Collections.Concurrent;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess.Configuration;

namespace Locatrix.DataAccess.Raw;

/// <summary>
/// <see cref="IComputeCache"/> as files <c>&lt;raw cache&gt;/_computed/&lt;area&gt;/&lt;key&gt;.bin</c> (ADR-0038): git-ignored with
/// the downloads. An entry is written to a temporary file and moved into place, so a reader never sees half of one. With
/// <c>--refresh</c> (<see cref="RawStoreOptions.Refresh"/>) an area is deleted the first time it is used in the run, so
/// the result is computed again from the fresh downloads.
/// </summary>
public sealed class DiskComputeCache(RawStoreOptions options) : IComputeCache
{
    public const string Folder = "_computed";

    private readonly ConcurrentDictionary<string, byte> _cleared = new(StringComparer.Ordinal);

    public Stream? OpenRead(string area, string key)
    {
        var path = PathOf(area, key);
        return File.Exists(path)
            ? new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 16, FileOptions.SequentialScan)
            : null;
    }

    public void Write(string area, string key, Action<Stream> write)
    {
        ArgumentNullException.ThrowIfNull(write);
        var path = PathOf(area, key);
        var part = $"{path}.{Guid.NewGuid():N}.part";
        try
        {
            using (var stream = new FileStream(part, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
            {
                write(stream);
            }

            File.Move(part, path, overwrite: true);
        }
        finally
        {
            File.Delete(part);
        }

        foreach (var other in Directory.EnumerateFiles(Path.GetDirectoryName(path)!).Where(f => f != path))
        {
            File.Delete(other);
        }
    }

    /// <summary>The entry's path; the area's folder exists (and, under <c>--refresh</c>, was emptied once this run).</summary>
    private string PathOf(string area, string key)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(area);
        ArgumentException.ThrowIfNullOrWhiteSpace(key);
        if (area.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-') || key.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-'))
        {
            throw new ArgumentException($"Cache area and key are letters, digits and '-': '{area}', '{key}'.");
        }

        var directory = Path.Combine(options.Directory, Folder, area);
        if (options.Refresh && _cleared.TryAdd(area, 0) && Directory.Exists(directory))
        {
            Directory.Delete(directory, recursive: true);
        }

        Directory.CreateDirectory(directory);
        return Path.Combine(directory, key + ".bin");
    }
}
