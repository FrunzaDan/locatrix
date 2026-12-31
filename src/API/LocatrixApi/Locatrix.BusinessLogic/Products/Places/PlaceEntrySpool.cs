using Microsoft.Win32.SafeHandles;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The dataset entries a run computes, kept on disk until the place files are composed: together they are as large as the
/// place files (1.2 GB). One file in the system's temporary folder, written a dataset at a time in the places' order and
/// read back for a range of places at a time. Its name is removed as soon as it is open, so nothing stays behind however
/// the run ends.
/// </summary>
public sealed class PlaceEntrySpool : IDisposable
{
    private readonly string _path;
    private readonly Dictionary<string, Stored> _datasets = new(StringComparer.Ordinal);
    private SafeFileHandle? _file;
    private long _length;
    private byte[] _loaded = [];

    /// <param name="folder">Where the file goes; null: the system's temporary folder.</param>
    public PlaceEntrySpool(string? folder = null) => _path = Path.Combine(folder ?? Path.GetTempPath(), $"locatrix-places-{Guid.NewGuid():N}.tmp");

    /// <summary>Adds a dataset's entries, one per place in the places' order; null where the place has none.</summary>
    public void Append(string dataset, byte[]?[] entries)
    {
        ArgumentNullException.ThrowIfNull(entries);
        var offsets = new long[entries.Length + 1];
        offsets[0] = _length;
        for (var i = 0; i < entries.Length; i++)
        {
            offsets[i + 1] = offsets[i] + (entries[i]?.Length ?? 0);
        }

        _datasets.Add(dataset, new Stored(offsets));
        if (offsets[^1] > _length)
        {
            RandomAccess.Write(_file ??= Open(), [.. entries.Where(e => e is not null).Select(e => (ReadOnlyMemory<byte>)e)], _length);
            _length = offsets[^1];
        }
    }

    /// <summary>Reads every dataset's entries of the places from <paramref name="from"/> up to <paramref name="to"/>, in place of those read before.</summary>
    public void Load(int from, int to)
    {
        var size = checked((int)_datasets.Values.Sum(d => d.Offsets[to] - d.Offsets[from]));
        if (_loaded.Length < size)
        {
            _loaded = new byte[size];
        }

        var at = 0;
        foreach (var dataset in _datasets.Values)
        {
            var start = dataset.Offsets[from];
            var length = (int)(dataset.Offsets[to] - start);
            dataset.Shift = at - start;
            for (var read = 0; read < length;)
            {
                var count = RandomAccess.Read(_file!, _loaded.AsSpan(at + read, length - read), start + read);
                read += count > 0 ? count : throw new EndOfStreamException("The place entries kept on disk were cut short.");
            }

            at += length;
        }
    }

    /// <summary>A place's entry of a dataset; the place is one of those loaded, and the bytes are good until the next <see cref="Load"/>.</summary>
    public ReadOnlyMemory<byte> Entry(string dataset, int place)
    {
        var stored = _datasets[dataset];
        var start = stored.Offsets[place];
        return _loaded.AsMemory((int)(start + stored.Shift), (int)(stored.Offsets[place + 1] - start));
    }

    public void Dispose() => _file?.Dispose();

    private SafeFileHandle Open()
    {
        var file = File.OpenHandle(_path, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.Delete);
        try
        {
            File.Delete(_path);
            return file;
        }
        catch
        {
            file.Dispose();
            throw;
        }
    }

    /// <param name="Offsets">Where each place's entry starts in the file, and where the last one ends.</param>
    private sealed record Stored(long[] Offsets)
    {
        /// <summary>From an offset in the file to one in the loaded bytes.</summary>
        public long Shift { get; set; }
    }
}
