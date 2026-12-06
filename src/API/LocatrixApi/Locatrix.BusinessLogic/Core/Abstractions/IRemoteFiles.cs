namespace Locatrix.BusinessLogic.Core.Abstractions;

/// <summary>What a HEAD request says about a remote file.</summary>
/// <param name="LastModified">The <c>Last-Modified</c> header as sent (null: none); <c>build --changed</c> compares it.</param>
public sealed record RemoteFileInfo(long Length, string? ETag, bool AcceptsRanges, string? LastModified = null);

/// <summary>
/// Uncached HTTP reads of large remote files by byte range, and of small whole files (the basemap extract and its
/// fonts and sprites, which are not pipeline sources and are too big for the raw cache). Implemented in DataAccess
/// (<c>HttpRemoteFiles</c>: retries transient failures).
/// </summary>
public interface IRemoteFiles
{
    Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct);

    /// <summary>A whole file; throws <see cref="SourceUnavailableException"/> on an HTTP error status.</summary>
    Task<byte[]> GetAsync(string url, CancellationToken ct);

    /// <summary>
    /// Exactly <paramref name="length"/> bytes from <paramref name="offset"/>. Fails unless the server answers 206 with
    /// that range and, when <paramref name="expectedETag"/> is given, the same ETag (the file did not change).
    /// </summary>
    Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct);
}
