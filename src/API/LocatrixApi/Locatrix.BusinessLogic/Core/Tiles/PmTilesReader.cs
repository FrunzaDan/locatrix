using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Tiles;

/// <summary>
/// The 127-byte PMTiles v3 header (spec §3). Offsets are absolute in the archive; positions are degrees. Compression
/// codes: 1 none, 2 gzip, 3 brotli, 4 zstd; tile type 1 is MVT.
/// </summary>
public sealed record PmTilesHeader(
    ulong RootOffset,
    ulong RootLength,
    ulong MetadataOffset,
    ulong MetadataLength,
    ulong LeavesOffset,
    ulong LeavesLength,
    ulong DataOffset,
    ulong DataLength,
    ulong AddressedTiles,
    ulong TileEntries,
    ulong TileContents,
    bool Clustered,
    byte InternalCompression,
    byte TileCompression,
    byte TileType,
    int MinZoom,
    int MaxZoom,
    double MinLongitude,
    double MinLatitude,
    double MaxLongitude,
    double MaxLatitude,
    int CenterZoom,
    double CenterLongitude,
    double CenterLatitude);

/// <summary>
/// Reads PMTiles v3 headers and directories (github.com/protomaps/PMTiles spec/v3, public domain). Used to cut a
/// region out of a remote archive (the basemap extract); the bytes come from the caller, so nothing here does I/O.
/// </summary>
public static class PmTilesReader
{
    public const byte CompressionNone = 1;
    public const byte CompressionGzip = 2;
    public const byte TileTypeMvt = 1;

    public static PmTilesHeader ReadHeader(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length < PmTilesWriter.HeaderLength || !bytes[..7].SequenceEqual("PMTiles"u8))
        {
            throw new InvalidDataException("Not a PMTiles archive (magic number missing).");
        }

        if (bytes[7] != 3)
        {
            throw new InvalidDataException($"PMTiles version {bytes[7]} is not supported (expected 3).");
        }

        var h = bytes[..PmTilesWriter.HeaderLength].ToArray();
        ulong U64(int at) => BinaryPrimitives.ReadUInt64LittleEndian(h.AsSpan(at));
        double Coordinate(int at) => BinaryPrimitives.ReadInt32LittleEndian(h.AsSpan(at)) / 10_000_000.0;
        return new PmTilesHeader(
            U64(8), U64(16), U64(24), U64(32), U64(40), U64(48), U64(56), U64(64), U64(72), U64(80), U64(88),
            h[96] == 1, h[97], h[98], h[99], h[100], h[101],
            Coordinate(102), Coordinate(106), Coordinate(110), Coordinate(114),
            h[118], Coordinate(119), Coordinate(123));
    }

    /// <summary>A directory after decompression (spec §4.2, Appendix A.2).</summary>
    public static List<PmTilesEntry> DecodeDirectory(ReadOnlySpan<byte> data)
    {
        var pos = 0;
        var count = checked((int)Varint(data, ref pos));
        var ids = new ulong[count];
        ulong last = 0;
        for (var i = 0; i < count; i++)
        {
            last += Varint(data, ref pos);
            ids[i] = last;
        }

        var runs = new uint[count];
        for (var i = 0; i < count; i++)
        {
            runs[i] = checked((uint)Varint(data, ref pos));
        }

        var lengths = new uint[count];
        for (var i = 0; i < count; i++)
        {
            lengths[i] = checked((uint)Varint(data, ref pos));
        }

        var entries = new List<PmTilesEntry>(count);
        for (var i = 0; i < count; i++)
        {
            var value = Varint(data, ref pos);
            if (value == 0 && i == 0)
            {
                throw new InvalidDataException("The first directory entry cannot continue a previous one.");
            }

            var offset = value == 0 ? entries[i - 1].Offset + entries[i - 1].Length : value - 1;
            entries.Add(new PmTilesEntry(ids[i], offset, lengths[i], runs[i]));
        }

        if (pos != data.Length)
        {
            throw new InvalidDataException("Trailing bytes after a PMTiles directory.");
        }

        return entries;
    }

    /// <summary>Decompresses a directory or the metadata with the archive's internal compression.</summary>
    public static byte[] Decompress(byte[] bytes, byte compression)
    {
        switch (compression)
        {
            case CompressionNone:
                return bytes;
            case CompressionGzip:
                using (var input = new GZipStream(new MemoryStream(bytes), CompressionMode.Decompress))
                using (var output = new MemoryStream())
                {
                    input.CopyTo(output);
                    return output.ToArray();
                }

            default:
                throw new InvalidDataException($"PMTiles compression {compression} is not supported (only none and gzip).");
        }
    }

    /// <summary>The metadata JSON of an archive whose metadata bytes have been read.</summary>
    public static string Metadata(byte[] bytes, byte compression) => Encoding.UTF8.GetString(Decompress(bytes, compression));

    private static ulong Varint(ReadOnlySpan<byte> data, ref int pos)
    {
        ulong value = 0;
        for (var shift = 0; shift < 64; shift += 7)
        {
            if (pos >= data.Length)
            {
                throw new InvalidDataException("Truncated varint in a PMTiles directory.");
            }

            var b = data[pos++];
            value |= (ulong)(b & 0x7F) << shift;
            if (b < 0x80)
            {
                return value;
            }
        }

        throw new InvalidDataException("Varint longer than 64 bits in a PMTiles directory.");
    }
}
