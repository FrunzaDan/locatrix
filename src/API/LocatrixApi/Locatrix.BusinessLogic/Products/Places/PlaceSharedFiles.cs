using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The file a country's place files share (contract 5): each dataset's credits entry (<see cref="PlaceContents"/>).
/// <para>
/// A place file does not name a hash of the shared file: one changed dataset would then rewrite every place file. Each of its
/// dataset entries goes with the shared entry of the same dataset version, so only the files that hold a changed dataset
/// change. While place files are being written the shared file holds the entries of both the old and the new place files
/// (<see cref="WriteBoth"/>); the old ones go when every place file is written (<see cref="WriteFinal"/>). A run stopped
/// anywhere leaves every place file with its own entries.
/// </para>
/// </summary>
internal sealed class PlaceSharedFiles
{
    private readonly IArtifactStore _store;
    private readonly string _path;
    private readonly PlaceContents _contents;
    private readonly byte[] _final;

    /// <param name="contents">The credits entry of every dataset with a value for a place, in catalog order.</param>
    public PlaceSharedFiles(
        IArtifactStore store, string countryCode, IReadOnlyList<PlaceContent> contents, IReadOnlyDictionary<string, SourceInfo> registry)
    {
        _store = store;
        _path = ContentsPathOf(countryCode);
        var all = PlaceCredits.Of(contents, registry);
        _contents = new PlaceContents(ContractVersion.Current, countryCode, all.Attribution, all.Licence, all.Sources, contents, all.Disclaimer);
        _final = Bytes(_contents);
    }

    /// <summary>The path of a country's shared contents.</summary>
    public static string ContentsPathOf(string countryCode) => $"{PlaceFilesBuilder.FolderOf(countryCode)}/contents.json";

    /// <summary>Size of the shared file, in bytes.</summary>
    public long TotalBytes => _final.Length;

    /// <summary>
    /// Before the place files: the new entries, then those of the published shared file that only the old place files go
    /// with. Nothing is written when the file stays as it is.
    /// </summary>
    public void WriteBoth()
    {
        var old = Published();
        var current = _contents.Contents.Select(c => (c.Id, c.Version)).ToHashSet();
        var onlyOld = old?.Contents.Where(c => !current.Contains((c.Id, c.Version))).ToList() ?? [];
        Write(onlyOld.Count == 0 ? _final : Bytes(_contents with
        {
            Attribution = Join(_contents.Attribution, old!.Attribution),
            Sources = [.. _contents.Sources.Concat(old.Sources).DistinctBy(s => s.Id, StringComparer.Ordinal)],
            Contents = [.. _contents.Contents, .. onlyOld],
        }));
    }

    /// <summary>After the last place file: the entries of the new place files only.</summary>
    public void WriteFinal() => Write(_final);

    private void Write(byte[] bytes)
    {
        if (_store.Read(_path) is not { } published || !published.AsSpan().SequenceEqual(bytes))
        {
            _store.Write(_path, bytes);
        }
    }

    private static string Join(string a, string b) =>
        string.Join(" · ", a.Split(" · ").Concat(b.Split(" · ")).Where(s => s.Length > 0).Distinct(StringComparer.Ordinal));

    private static byte[] Bytes(PlaceContents file) => JsonSerializer.SerializeToUtf8Bytes(file, PlaceFileJson.Compact);

    /// <summary>The published shared file; null when it is missing, damaged or of another contract.</summary>
    private PlaceContents? Published()
    {
        try
        {
            return _store.Read(_path) is { } bytes && JsonSerializer.Deserialize<PlaceContents>(bytes, PlaceFileJson.Compact) is
            { SchemaVersion: ContractVersion.Current, Contents: not null, Sources: not null } file ? file : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
