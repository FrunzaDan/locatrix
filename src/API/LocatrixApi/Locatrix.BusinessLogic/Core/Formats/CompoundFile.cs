using System.Buffers.Binary;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Just enough of the OLE2 compound document (MS-CFB) to read the BIFF workbook stream out of an .xls: the header, the
/// sector chains, the directory, the mini stream. Returns null for anything that is not a compound document or has no
/// "Workbook"/"Book" stream ("Workbook" wins when it has both), and throws an <see cref="InvalidDataException"/> when a chain runs out of the file. The file is
/// read through a seekable <see cref="Stream"/> (sector by sector), and a workbook stream of normal size is handed back as
/// a lazy stream over its sector chain, so a large file is never held whole: only the FAT (4 bytes per sector), the
/// directory and the chain's sector list are kept.
/// </summary>
internal static class CompoundFile
{
    private static readonly byte[] Signature = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    private const uint EndOfChain = 0xFFFFFFFE;

    public static byte[]? ReadWorkbookStream(byte[] file)
    {
        using var source = new MemoryStream(file, writable: false);
        using var workbook = OpenWorkbookStream(source);
        if (workbook is null)
        {
            return null;
        }

        var bytes = new byte[workbook.Length];
        workbook.ReadExactly(bytes);
        return bytes;
    }

    /// <summary>The workbook stream of the compound document in <paramref name="file"/> (read lazily from it, so keep it open), or null.</summary>
    public static Stream? OpenWorkbookStream(Stream file)
    {
        var length = file.Length;
        if (length < 512)
        {
            return null;
        }

        var header = ReadAt(file, 0, 512);
        if (!header.AsSpan(0, 8).SequenceEqual(Signature))
        {
            return null;
        }

        var sectorSize = 1 << BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(30));
        var miniSize = 1 << BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(32));
        var firstDirectory = BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(48));
        var miniCutoff = BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(56));
        var firstMiniFat = BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(60));
        var firstDifat = BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(68));
        var difatCount = BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(72));

        long Offset(uint sector) => (sector + 1L) * sectorSize;

        // The FAT: the sector numbers listed in the header's DIFAT (109) and in the DIFAT sectors after it.
        var fatSectors = new List<uint>();
        for (var i = 0; i < 109; i++)
        {
            fatSectors.Add(BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(76 + (i * 4))));
        }

        var difat = firstDifat;
        for (var n = 0; n < difatCount && difat < EndOfChain; n++)
        {
            var at = Offset(difat);
            if (at + sectorSize > length)
            {
                throw Truncated("a DIFAT sector lies past the end of the file");
            }

            var block = ReadAt(file, at, sectorSize);
            for (var i = 0; i < (sectorSize / 4) - 1; i++)
            {
                fatSectors.Add(BinaryPrimitives.ReadUInt32LittleEndian(block.AsSpan(i * 4)));
            }

            difat = BinaryPrimitives.ReadUInt32LittleEndian(block.AsSpan(sectorSize - 4));
        }

        var fat = new List<uint>();
        foreach (var sector in fatSectors.Where(s => s < EndOfChain))
        {
            var at = Offset(sector);
            if (at + sectorSize > length)
            {
                throw Truncated("a FAT sector lies past the end of the file");
            }

            var block = ReadAt(file, at, sectorSize);
            for (var i = 0; i < sectorSize / 4; i++)
            {
                fat.Add(BinaryPrimitives.ReadUInt32LittleEndian(block.AsSpan(i * 4)));
            }
        }

        uint FatNext(uint s) => s < fat.Count ? fat[(int)s] : throw Truncated($"sector {s} has no FAT entry");

        // The sectors of a chain (the loop and past-the-end checks happen here, before a byte is read); size < 0 follows the whole chain.
        // The last sector of a file may be cut short (writers drop the zero padding): what is there counts, and a stream
        // that needs more bytes than the chain gives is reported by its size check.
        List<uint> Sectors(uint start, long size, Func<uint, uint> next, Func<uint, long> available)
        {
            var list = new List<uint>();
            var have = 0L;
            for (var s = start; s < EndOfChain && (size < 0 || have < size); s = next(s))
            {
                if (list.Count > length)
                {
                    throw Truncated("a sector chain loops");
                }

                list.Add(s);
                have += available(s);
            }

            if (size >= 0 && have < size)
            {
                throw Truncated($"a stream of {size} byte(s) has only {have} in its sector chain");
            }

            return list;
        }

        long FileAvailable(uint s)
        {
            var at = Offset(s);
            return at >= length ? throw Truncated($"sector {s} lies past the end of the file") : Math.Min(sectorSize, length - at);
        }

        Stream FileChain(uint start, long size)
        {
            var sectors = Sectors(start, size, FatNext, FileAvailable);
            var total = size >= 0 ? size : sectors.Sum(FileAvailable);
            return new ChainStream(file, sectors, sectorSize, total, Offset);
        }

        byte[] FileChainBytes(uint start, long size)
        {
            using var chain = FileChain(start, size);
            var bytes = new byte[chain.Length];
            chain.ReadExactly(bytes);
            return bytes;
        }

        var directory = FileChainBytes(firstDirectory, -1);
        (string Name, byte Kind, uint Start, long Size)? workbook = null;
        (string Name, byte Kind, uint Start, long Size)? root = null;
        for (var at = 0; at + 128 <= directory.Length; at += 128)
        {
            var nameBytes = Math.Min((int)BinaryPrimitives.ReadUInt16LittleEndian(directory.AsSpan(at + 64)), 64);
            var name = System.Text.Encoding.Unicode.GetString(directory, at, Math.Max(0, nameBytes - 2));
            var kind = directory[at + 66];
            var start = BinaryPrimitives.ReadUInt32LittleEndian(directory.AsSpan(at + 116));
            var size = BinaryPrimitives.ReadUInt32LittleEndian(directory.AsSpan(at + 120));
            if (kind == 5)
            {
                root = (name, kind, start, size);
            }
            else if (kind == 2 && (name is "Workbook" || (name is "Book" && workbook is null)))
            {
                // A file saved as "Excel 97–2003 & 5.0/95" holds both: "Book" is the Excel 95 copy, cut at 16,384 rows.
                workbook = (name, kind, start, size);
            }
        }

        if (workbook is not { } entry)
        {
            return null;
        }

        if (entry.Size >= miniCutoff)
        {
            return FileChain(entry.Start, entry.Size);
        }

        if (root is not { } rootEntry)
        {
            return null;
        }

        var miniFat = new List<uint>();
        foreach (var chunk in Chunks(FileChainBytes(firstMiniFat, -1)))
        {
            miniFat.Add(chunk);
        }

        var miniStream = FileChainBytes(rootEntry.Start, rootEntry.Size);
        uint MiniNext(uint s) => s < miniFat.Count ? miniFat[(int)s] : throw Truncated($"mini sector {s} has no mini-FAT entry");
        long MiniAvailable(uint s)
        {
            var at = (long)s * miniSize;
            return at + miniSize > miniStream.Length ? throw Truncated($"mini sector {s} lies past the end of the mini stream") : miniSize;
        }

        // The mini stream is small (the workbook is under the cutoff), so it is assembled in memory.
        var mini = Sectors(entry.Start, entry.Size, MiniNext, MiniAvailable);
        var result = new byte[entry.Size];
        for (var i = 0; i < mini.Count && i * (long)miniSize < entry.Size; i++)
        {
            var count = (int)Math.Min(miniSize, entry.Size - (i * (long)miniSize));
            miniStream.AsSpan((int)((long)mini[i] * miniSize), count).CopyTo(result.AsSpan(i * miniSize));
        }

        return new MemoryStream(result, writable: false);
    }

    /// <summary>
    /// The file with its Excel 95 copy hidden: a workbook saved as "Excel 97–2003 &amp; 5.0/95" holds the sheets twice, in
    /// the streams "Workbook" (whole) and "Book" (Excel 95, at most 16,384 rows a sheet), and ExcelDataReader reads
    /// whichever it finds first. The directory entry of "Book" is renamed in a copy; any other file is returned as is.
    /// </summary>
    public static byte[] WithoutExcel95Copy(byte[] file)
    {
        ArgumentNullException.ThrowIfNull(file);
        if (file.Length < 512 || !file.AsSpan(0, 8).SequenceEqual(Signature))
        {
            return file;
        }

        // Directory entries are 128 bytes, aligned in their sectors: the name (UTF-16), its size at 64, the kind at 66.
        var book = -1;
        var workbook = false;
        for (var at = 512; at + 128 <= file.Length; at += 128)
        {
            if (file[at + 66] != 2)
            {
                continue;
            }

            workbook |= IsNamed(file, at, "Workbook");
            if (IsNamed(file, at, "Book"))
            {
                book = at;
            }
        }

        if (book < 0 || !workbook)
        {
            return file;
        }

        var copy = file.ToArray();
        copy[book] = (byte)'X';
        return copy;
    }

    private static bool IsNamed(byte[] file, int entry, string name)
    {
        var size = (name.Length + 1) * 2;
        return BinaryPrimitives.ReadUInt16LittleEndian(file.AsSpan(entry + 64)) == size
            && file.AsSpan(entry, size).SequenceEqual(System.Text.Encoding.Unicode.GetBytes(name + "\0"));
    }

    private static byte[] ReadAt(Stream file, long at, int count)
    {
        var buffer = new byte[(int)Math.Min(count, Math.Max(0, file.Length - at))];
        file.Seek(at, SeekOrigin.Begin);
        file.ReadExactly(buffer);
        return buffer;
    }

    private static IEnumerable<uint> Chunks(byte[] bytes)
    {
        for (var i = 0; i + 4 <= bytes.Length; i += 4)
        {
            yield return BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(i));
        }
    }

    private static InvalidDataException Truncated(string what) => new($"Damaged .xls compound document: {what}");

    /// <summary>A read-only stream over the sectors of one chain, read from the file on demand. Does not own the file stream.</summary>
    private sealed class ChainStream(Stream file, List<uint> sectors, int sectorSize, long length, Func<uint, long> offset) : Stream
    {
        private long _position;

        public override bool CanRead => true;

        public override bool CanSeek => true;

        public override bool CanWrite => false;

        public override long Length => length;

        public override long Position
        {
            get => _position;
            set => _position = value;
        }

        public override int Read(byte[] buffer, int start, int count) => Read(buffer.AsSpan(start, count));

        public override int Read(Span<byte> buffer)
        {
            var done = 0;
            while (done < buffer.Length && _position < length)
            {
                var index = (int)(_position / sectorSize);
                var within = (int)(_position % sectorSize);
                var take = (int)Math.Min(Math.Min(buffer.Length - done, sectorSize - within), length - _position);
                file.Seek(offset(sectors[index]) + within, SeekOrigin.Begin);
                var got = file.Read(buffer.Slice(done, take));
                if (got == 0)
                {
                    break;
                }

                done += got;
                _position += got;
            }

            return done;
        }

        public override long Seek(long target, SeekOrigin origin)
        {
            _position = origin switch
            {
                SeekOrigin.Begin => target,
                SeekOrigin.Current => _position + target,
                _ => length + target,
            };
            return _position;
        }

        public override void Flush()
        {
        }

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int start, int count) => throw new NotSupportedException();
    }
}
