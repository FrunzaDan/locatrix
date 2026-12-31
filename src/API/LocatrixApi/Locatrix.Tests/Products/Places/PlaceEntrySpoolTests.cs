using System.Text;
using Locatrix.BusinessLogic.Products.Places;

namespace Locatrix.Tests.Products.Places;

/// <summary>The entries kept on disk until the place files are composed: what goes in comes back, and no file stays behind.</summary>
public sealed class PlaceEntrySpoolTests : IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("lx-place-spool-").FullName;

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    [Fact]
    public void Every_entry_comes_back_whatever_range_of_places_is_loaded()
    {
        const int places = 10;
        // Lengths that differ by dataset and place, a dataset without any entry and places without one.
        static byte[]? Entry(int dataset, int place) =>
            dataset == 1 || (dataset + place) % 4 == 0 ? null : Encoding.UTF8.GetBytes($"{dataset}:{place}:{new string('x', (dataset * 7) + (place * 13))}");
        using var spool = new PlaceEntrySpool(_folder);
        for (var d = 0; d < 5; d++)
        {
            spool.Append($"d{d}", [.. Enumerable.Range(0, places).Select(p => Entry(d, p))]);
        }

        foreach (var (from, to) in new[] { (0, 3), (3, 6), (6, 9), (9, 10), (0, 10), (4, 5) })
        {
            spool.Load(from, to);
            for (var p = from; p < to; p++)
            {
                for (var d = 0; d < 5; d++)
                {
                    Assert.Equal(Entry(d, p) ?? [], spool.Entry($"d{d}", p).ToArray());
                }
            }
        }
    }

    [Fact]
    public void The_file_has_no_name_while_it_is_used_so_none_stays_behind()
    {
        using var spool = new PlaceEntrySpool(_folder);
        spool.Append("d", ["one"u8.ToArray(), null, "three"u8.ToArray()]);

        Assert.Empty(Directory.EnumerateFileSystemEntries(_folder));
        spool.Load(0, 3);
        Assert.Equal("three"u8.ToArray(), spool.Entry("d", 2).ToArray());
    }

    [Fact]
    public void Without_entries_there_is_nothing_to_read()
    {
        using var spool = new PlaceEntrySpool(Path.Combine(_folder, "missing"));
        spool.Append("d", [null, null]);

        spool.Load(0, 2);

        Assert.True(spool.Entry("d", 1).IsEmpty);
    }
}
