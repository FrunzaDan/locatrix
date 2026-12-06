using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>The published folder: a file is written to a temporary file and moved into place, never written in place.</summary>
public sealed class ArtifactFileStoreTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-artifact-store-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void A_write_replaces_the_file_whole_and_leaves_no_temporary_file()
    {
        var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = _dir });

        store.Write("datasets/people/observations.json", [1, 2, 3, 4, 5, 6]);
        store.Write("datasets/people/observations.json", [7, 8]);

        Assert.Equal([7, 8], store.Read("datasets/people/observations.json"));
        Assert.Equal(["datasets/people/observations.json"], store.List("datasets/people"));
    }

    [Fact]
    public void A_write_never_rewrites_the_published_file_in_place()
    {
        var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = _dir });
        store.Write("catalog.json", [1, 2, 3, 4, 5, 6]);
        using var reader = new FileStream(Path.Combine(_dir, "catalog.json"), FileMode.Open, FileAccess.Read,
            FileShare.ReadWrite | FileShare.Delete);

        store.Write("catalog.json", [7, 8]);

        // A reader of the old file still sees all of it: the new bytes went to a new file, moved over the old name. Written
        // in place, the old file is truncated first, and a run killed then leaves half a file published.
        var old = new byte[16];
        Assert.Equal(6, reader.Read(old));
        Assert.Equal([7, 8], store.Read("catalog.json"));
    }

    [Fact]
    public void A_write_that_fails_leaves_no_temporary_file()
    {
        var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = _dir });
        Directory.CreateDirectory(Path.Combine(_dir, "datasets", "people", "observations.json"));

        // The move onto a folder fails; the bytes were already written to the temporary file next to it.
        Assert.ThrowsAny<Exception>(() => store.Write("datasets/people/observations.json", [1, 2, 3]));
        Assert.Empty(store.List("datasets/people"));
    }

    [Fact]
    public void A_delete_takes_the_folders_it_empties_but_never_the_root_or_a_folder_with_files()
    {
        var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = _dir });
        store.Write("overlays/quakes/features.geojson", [1]);
        store.Write("overlays/quakes/tiles.pmtiles", [2]);
        store.Write("overlays/rivers/features.geojson", [3]);

        store.Delete("overlays/quakes/features.geojson");
        Assert.True(Directory.Exists(Path.Combine(_dir, "overlays", "quakes")));
        store.Delete("overlays/quakes/tiles.pmtiles");
        store.Delete("overlays/missing/features.geojson");

        Assert.False(Directory.Exists(Path.Combine(_dir, "overlays", "quakes")));
        Assert.Equal(["overlays/rivers/features.geojson"], store.List("overlays/rivers"));
        store.Delete("overlays/rivers/features.geojson");
        Assert.False(Directory.Exists(Path.Combine(_dir, "overlays")));
        Assert.True(Directory.Exists(_dir));
    }
}
