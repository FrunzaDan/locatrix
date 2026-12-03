using Locatrix.BusinessLogic.Abstractions;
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
        File.WriteAllBytes(path, bytes);
    }

    public IReadOnlyList<string> List(string relativeDirectory)
    {
        var path = FullPath(relativeDirectory);
        var prefix = relativeDirectory.TrimEnd('/');
        return Directory.Exists(path)
            ? [.. Directory.EnumerateFiles(path).Select(f => $"{prefix}/{Path.GetFileName(f)}").Order(StringComparer.Ordinal)]
            : [];
    }

    public void Delete(string relativePath) => File.Delete(FullPath(relativePath));

    private string FullPath(string relativePath) =>
        Path.Combine(options.Directory, relativePath.Replace('/', Path.DirectorySeparatorChar));
}
