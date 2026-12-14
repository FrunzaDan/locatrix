using Locatrix.BusinessLogic.Core.Abstractions;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// A file a format reader cannot read, naming where in the file (the subclasses' detail) and which raw file it was: the
/// source URL and the cache entry (<c>sourceId/key.bin</c>), so a builder that reads several files reports the right one
/// without passing the file on. The file is found only by exact identity: the byte array a raw file's
/// <see cref="RawFile.ReadAllBytes"/> returned (<see cref="RawFile.Of"/>) or the cache path a reader was given
/// (<see cref="RawFile.Find"/>). Anything else (a copy, a string, bytes from elsewhere) gives the plain detail, never a
/// guess. Derives from <see cref="FormatException"/>, so existing catches keep working.
/// </summary>
public abstract class RawFormatException : FormatException
{
    /// <param name="detail">Where in the file.</param>
    /// <param name="origin">What the reader was given: the <c>byte[]</c> or the path (<c>string</c>), or null.</param>
    protected RawFormatException(string detail, object? origin = null)
        : this(detail, origin switch { byte[] bytes => RawFile.Of(bytes), string path => RawFile.Find(path), _ => null }, origin as string)
    {
    }

    private RawFormatException(string detail, RawFile? file, string? path)
        : base(Compose(detail, file, path))
    {
        File = file;
        Detail = detail;
    }

    /// <summary>The raw file the bytes came from; null when unknown.</summary>
    public RawFile? File { get; }

    /// <summary>The message without the file.</summary>
    public string Detail { get; }

    private static string Compose(string detail, RawFile? file, string? path)
    {
        if (file is not null)
        {
            return $"{detail} [raw file {file.Url}, cache {Cache(file.Path)}]";
        }

        return path is null ? detail : $"{detail} [file {Cache(path)}]";
    }

    private static string Cache(string path) =>
        string.Join('/', path.Split(System.IO.Path.DirectorySeparatorChar, System.IO.Path.AltDirectorySeparatorChar)[^2..]);
}
