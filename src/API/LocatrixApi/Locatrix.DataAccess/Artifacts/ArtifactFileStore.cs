using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess.Configuration;

namespace Locatrix.DataAccess.Artifacts;

/// <summary>Published artifacts as files under <see cref="ArtifactStoreOptions.Directory"/>.</summary>
public sealed class ArtifactFileStore(ArtifactStoreOptions options) : IArtifactStore
{
    public bool Exists(string relativePath) => File.Exists(FullPath(relativePath));

    public byte[]? Read(string relativePath)
    {
        var path = FullPath(relativePath);
        return File.Exists(path) ? File.ReadAllBytes(path) : null;
    }

    public void Write(string relativePath, byte[] bytes)
    {
        var path = FullPath(relativePath);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);

        // Written to a temporary file in the same folder and moved into place (as DiskComputeCache), so a run killed
        // mid-write leaves the previous file or the new one, never half of one.
        var tmp = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            File.WriteAllBytes(tmp, bytes);
            File.Move(tmp, path, overwrite: true);
        }
        finally
        {
            File.Delete(tmp);
        }
    }

    public IReadOnlyList<string> List(string relativeDirectory)
    {
        var path = FullPath(relativeDirectory);
        var prefix = relativeDirectory.TrimEnd('/');
        return Directory.Exists(path)
            ? [.. Directory.EnumerateFiles(path).Select(f => $"{prefix}/{Path.GetFileName(f)}").Order(StringComparer.Ordinal)]
            : [];
    }

    /// <summary>
    /// Deletes a file, then its folder and the folders above it that are left empty (never the publish root), so a
    /// renamed entry's folder does not linger (ADR-0063).
    /// </summary>
    public void Delete(string relativePath)
    {
        var path = FullPath(relativePath);
        if (!File.Exists(path))
        {
            return;
        }

        File.Delete(path);
        var root = Path.GetFullPath(options.Directory).TrimEnd(Path.DirectorySeparatorChar);
        for (var folder = Path.GetDirectoryName(Path.GetFullPath(path));
             folder is not null && folder.Length > root.Length && folder.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal)
                 && Directory.Exists(folder) && !Directory.EnumerateFileSystemEntries(folder).Any();
             folder = Path.GetDirectoryName(folder))
        {
            Directory.Delete(folder);
        }
    }

    private string FullPath(string relativePath) =>
        Path.Combine(options.Directory, relativePath.Replace('/', Path.DirectorySeparatorChar));
}
