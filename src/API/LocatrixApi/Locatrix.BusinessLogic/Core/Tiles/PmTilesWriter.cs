using System.Buffers.Binary;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Tiles;

/// <summary>A PMTiles directory entry (spec §4.1). RunLength 0 marks a leaf directory.</summary>
public readonly record struct PmTilesEntry(ulong TileId, ulong Offset, uint Length, uint RunLength);

/// <summary>Header facts that are not derived from the tiles.</summary>
/// <param name="Bounds">[west, south, east, north] in degrees.</param>
public sealed record PmTilesInfo(int MinZoom, int MaxZoom, double[] Bounds, string MetadataJson);

/// <summary>
/// Writes a PMTiles version 3 archive (github.com/protomaps/PMTiles spec/v3, public domain) of gzip-compressed MVT
/// tiles: header, root directory, metadata, leaf directories, tile data, in that order. Tiles are clustered (sorted by
/// tile id); identical tiles are stored once, and runs of consecutive identical tiles share one entry.
/// </summary>
public static class PmTilesWriter
{
    public const int HeaderLength = 127;

    /// <summary>The header plus the compressed root directory must fit in the first 16 KiB (spec §4).</summary>
    public const int MaxRootLength = 16384 - HeaderLength;

    /// <param name="tiles">Uncompressed MVT bytes by (z, x, y); empty tiles must be left out.</param>
    public static byte[] Write(IReadOnlyDictionary<(int Z, int X, int Y), byte[]> tiles, PmTilesInfo info)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(info.MaxZoom, info.MinZoom);
        if (tiles.Count == 0)
        {
            throw new ArgumentException("A PMTiles archive needs at least one tile.", nameof(tiles));
        }

        var entries = new List<PmTilesEntry>();
        var offsets = new Dictionary<string, (ulong Offset, uint Length)>(StringComparer.Ordinal);
        using var data = new MemoryStream();
        foreach (var (id, bytes) in tiles.Select(t => (Id: TileMath.TileId(t.Key.Z, t.Key.X, t.Key.Y), t.Value)).OrderBy(t => t.Id))
        {
            if (bytes.Length == 0)
            {
                throw new ArgumentException("Empty tiles must be left out.", nameof(tiles));
            }

            var compressed = Gzip(bytes);
            var hash = Convert.ToHexString(SHA256.HashData(compressed));
            if (entries.Count > 0 && entries[^1] is var last
                && last.TileId + last.RunLength == id
                && offsets.TryGetValue(hash, out var same) && same.Offset == last.Offset)
            {
                entries[^1] = last with { RunLength = last.RunLength + 1 };
                continue;
            }

            if (!offsets.TryGetValue(hash, out var stored))
            {
                stored = ((ulong)data.Length, (uint)compressed.Length);
                data.Write(compressed);
                offsets[hash] = stored;
            }

            entries.Add(new PmTilesEntry(id, stored.Offset, stored.Length, 1));
        }

        var (root, leaves) = BuildDirectories(entries);
        var metadata = Gzip(Encoding.UTF8.GetBytes(info.MetadataJson));

        var rootOffset = (ulong)HeaderLength;
        var metadataOffset = rootOffset + (ulong)root.Length;
        var leavesOffset = metadataOffset + (ulong)metadata.Length;
        var dataOffset = leavesOffset + (ulong)leaves.Length;

        var header = new byte[HeaderLength];
        Encoding.ASCII.GetBytes("PMTiles").CopyTo(header, 0);
        header[7] = 3;
        var h = header.AsSpan();
        BinaryPrimitives.WriteUInt64LittleEndian(h[8..], rootOffset);
        BinaryPrimitives.WriteUInt64LittleEndian(h[16..], (ulong)root.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(h[24..], metadataOffset);
        BinaryPrimitives.WriteUInt64LittleEndian(h[32..], (ulong)metadata.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(h[40..], leavesOffset);
        BinaryPrimitives.WriteUInt64LittleEndian(h[48..], (ulong)leaves.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(h[56..], dataOffset);
        BinaryPrimitives.WriteUInt64LittleEndian(h[64..], (ulong)data.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(h[72..], (ulong)tiles.Count);
        BinaryPrimitives.WriteUInt64LittleEndian(h[80..], (ulong)entries.Count);
        BinaryPrimitives.WriteUInt64LittleEndian(h[88..], (ulong)offsets.Count);
        header[96] = 1; // clustered
        header[97] = 2; // internal compression: gzip
        header[98] = 2; // tile compression: gzip
        header[99] = 1; // tile type: MVT
        header[100] = (byte)info.MinZoom;
        header[101] = (byte)info.MaxZoom;
        WritePosition(h[102..], info.Bounds[0], info.Bounds[1]);
        WritePosition(h[110..], info.Bounds[2], info.Bounds[3]);
        header[118] = (byte)info.MinZoom;
        WritePosition(h[119..], (info.Bounds[0] + info.Bounds[2]) / 2, (info.Bounds[1] + info.Bounds[3]) / 2);

        using var archive = new MemoryStream();
        archive.Write(header);
        archive.Write(root);
        archive.Write(metadata);
        archive.Write(leaves);
        data.Position = 0;
        data.CopyTo(archive);
        return archive.ToArray();
    }

    /// <summary>
    /// Everything before the tile data of an archive whose tiles are written separately (tiles copied, already
    /// compressed, from another archive): header, root directory, metadata and leaf directories, gzip-compressed.
    /// The tile data must follow directly, <paramref name="facts"/>.DataLength bytes laid out as the entries say.
    /// Offsets in <paramref name="facts"/> are ignored; counts, compression, zooms, bounds and center are kept.
    /// </summary>
    /// <param name="entries">Sorted by tile id; offsets relative to the start of the tile data.</param>
    public static byte[] WriteHead(IReadOnlyList<PmTilesEntry> entries, string metadataJson, PmTilesHeader facts)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(facts.MaxZoom, facts.MinZoom);
        if (entries.Count == 0)
        {
            throw new ArgumentException("A PMTiles archive needs at least one tile.", nameof(entries));
        }

        for (var i = 1; i < entries.Count; i++)
        {
            if (entries[i].TileId < entries[i - 1].TileId + entries[i - 1].RunLength)
            {
                throw new ArgumentException("Entries must be sorted by tile id and must not overlap.", nameof(entries));
            }
        }

        var (root, leaves) = BuildDirectories([.. entries]);
        var metadata = Gzip(Encoding.UTF8.GetBytes(metadataJson));
        var rootOffset = (ulong)HeaderLength;
        var header = facts with
        {
            RootOffset = rootOffset,
            RootLength = (ulong)root.Length,
            MetadataOffset = rootOffset + (ulong)root.Length,
            MetadataLength = (ulong)metadata.Length,
            LeavesOffset = rootOffset + (ulong)root.Length + (ulong)metadata.Length,
            LeavesLength = (ulong)leaves.Length,
            DataOffset = rootOffset + (ulong)root.Length + (ulong)metadata.Length + (ulong)leaves.Length,
            TileEntries = (ulong)entries.Count,
            Clustered = true,
            InternalCompression = PmTilesReader.CompressionGzip,
        };

        using var head = new MemoryStream();
        head.Write(EncodeHeader(header));
        head.Write(root);
        head.Write(metadata);
        head.Write(leaves);
        return head.ToArray();
    }

    /// <summary>The 127 header bytes (spec §3).</summary>
    public static byte[] EncodeHeader(PmTilesHeader header)
    {
        var bytes = new byte[HeaderLength];
        Encoding.ASCII.GetBytes("PMTiles").CopyTo(bytes, 0);
        bytes[7] = 3;
        var h = bytes.AsSpan();
        ulong[] fields =
        [
            header.RootOffset, header.RootLength, header.MetadataOffset, header.MetadataLength, header.LeavesOffset,
            header.LeavesLength, header.DataOffset, header.DataLength, header.AddressedTiles, header.TileEntries,
            header.TileContents,
        ];
        for (var i = 0; i < fields.Length; i++)
        {
            BinaryPrimitives.WriteUInt64LittleEndian(h[(8 + (8 * i))..], fields[i]);
        }

        bytes[96] = header.Clustered ? (byte)1 : (byte)0;
        bytes[97] = header.InternalCompression;
        bytes[98] = header.TileCompression;
        bytes[99] = header.TileType;
        bytes[100] = checked((byte)header.MinZoom);
        bytes[101] = checked((byte)header.MaxZoom);
        WritePosition(h[102..], header.MinLongitude, header.MinLatitude);
        WritePosition(h[110..], header.MaxLongitude, header.MaxLatitude);
        bytes[118] = checked((byte)header.CenterZoom);
        WritePosition(h[119..], header.CenterLongitude, header.CenterLatitude);
        return bytes;
    }

    /// <summary>
    /// The compressed root directory, and the leaf directories when every entry does not fit in the root: leaves of
    /// 4,096 entries, doubled until the root (one entry per leaf) is small enough.
    /// </summary>
    private static (byte[] Root, byte[] Leaves) BuildDirectories(List<PmTilesEntry> entries)
    {
        var root = Gzip(EncodeDirectory(entries));
        if (root.Length <= MaxRootLength)
        {
            return (root, []);
        }

        for (var leafSize = 4096; ; leafSize *= 2)
        {
            using var leaves = new MemoryStream();
            var rootEntries = new List<PmTilesEntry>();
            for (var i = 0; i < entries.Count; i += leafSize)
            {
                var chunk = entries.GetRange(i, Math.Min(leafSize, entries.Count - i));
                var leaf = Gzip(EncodeDirectory(chunk));
                rootEntries.Add(new PmTilesEntry(chunk[0].TileId, (ulong)leaves.Length, (uint)leaf.Length, 0));
                leaves.Write(leaf);
            }

            root = Gzip(EncodeDirectory(rootEntries));
            if (root.Length <= MaxRootLength)
            {
                return (root, leaves.ToArray());
            }
        }
    }

    /// <summary>A directory, uncompressed (spec §4.2 and Appendix A.1).</summary>
    public static byte[] EncodeDirectory(IReadOnlyList<PmTilesEntry> entries)
    {
        using var buffer = new MemoryStream();
        MvtEncoder.Varint(buffer, (ulong)entries.Count);
        ulong lastId = 0;
        foreach (var e in entries)
        {
            MvtEncoder.Varint(buffer, e.TileId - lastId);
            lastId = e.TileId;
        }

        foreach (var e in entries)
        {
            MvtEncoder.Varint(buffer, e.RunLength);
        }

        foreach (var e in entries)
        {
            MvtEncoder.Varint(buffer, e.Length);
        }

        ulong next = 0;
        for (var i = 0; i < entries.Count; i++)
        {
            var e = entries[i];
            MvtEncoder.Varint(buffer, i > 0 && e.Offset == next ? 0 : e.Offset + 1);
            next = e.Offset + e.Length;
        }

        return buffer.ToArray();
    }

    public static byte[] Gzip(byte[] bytes)
    {
        using var output = new MemoryStream();
        using (var gzip = new GZipStream(output, CompressionLevel.SmallestSize, leaveOpen: true))
        {
            gzip.Write(bytes);
        }

        return output.ToArray();
    }

    private static void WritePosition(Span<byte> target, double longitude, double latitude)
    {
        BinaryPrimitives.WriteInt32LittleEndian(target, (int)Math.Round(longitude * 10_000_000));
        BinaryPrimitives.WriteInt32LittleEndian(target[4..], (int)Math.Round(latitude * 10_000_000));
    }
}
