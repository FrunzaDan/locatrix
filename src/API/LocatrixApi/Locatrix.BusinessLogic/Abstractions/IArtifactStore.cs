namespace Locatrix.BusinessLogic.Abstractions;

/// <summary>
/// Where published artifacts live (ADR-0009). Paths are relative to the publish root and use '/'. Implemented in
/// DataAccess (<c>ArtifactFileStore</c>: the web app's public data folder).
/// </summary>
public interface IArtifactStore
{
    bool Exists(string relativePath);

    /// <returns>The file's bytes, or null when it does not exist.</returns>
    byte[]? Read(string relativePath);

    void Write(string relativePath, byte[] bytes);
}
