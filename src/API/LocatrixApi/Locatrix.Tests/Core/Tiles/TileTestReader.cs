using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Tiles;
namespace Locatrix.Tests.Core.Tiles;

/// <summary>A decoded MVT feature: type, properties and the command integers of its geometry.</summary>
internal sealed record DecodedFeature(int Type, Dictionary<string, object> Properties, List<uint> Geometry)
{
    /// <summary>Rings (or points) in tile units, decoded from the commands.</summary>
    public List<List<(long X, long Y)>> Parts()
    {
        var parts = new List<List<(long X, long Y)>>();
        long x = 0, y = 0;
        for (var i = 0; i < Geometry.Count;)
        {
            var command = Geometry[i] & 7;
            var count = (int)(Geometry[i] >> 3);
            i++;
            if (command == 7)
            {
                continue;
            }

            for (var k = 0; k < count; k++, i += 2)
            {
                x += ZigZag(Geometry[i]);
                y += ZigZag(Geometry[i + 1]);
                if (command == 1)
                {
                    parts.Add([]);
                }

                parts[^1].Add((x, y));
            }
        }

        return parts;
    }

    private static long ZigZag(uint v) => (long)(v >> 1) ^ -(long)(v & 1);
}

/// <summary>Reads PMTiles archives and MVT tiles from the specifications, independently of the writers.</summary>
internal static class TileTestReader
{
    public static ulong Varint(byte[] data, ref int pos)
    {
        ulong value = 0;
        for (var shift = 0; ; shift += 7)
        {
            var b = data[pos++];
            value |= (ulong)(b & 0x7F) << shift;
            if (b < 0x80)
            {
                return value;
            }
        }
    }

    /// <summary>PMTiles spec Appendix A.2.</summary>
    public static List<PmTilesEntry> DecodeDirectory(byte[] data)
    {
        var pos = 0;
        var n = (int)Varint(data, ref pos);
        var ids = new ulong[n];
        ulong last = 0;
        for (var i = 0; i < n; i++)
        {
            last += Varint(data, ref pos);
            ids[i] = last;
        }

        var runs = Enumerable.Range(0, n).Select(_ => (uint)Varint(data, ref pos)).ToArray();
        var lengths = Enumerable.Range(0, n).Select(_ => (uint)Varint(data, ref pos)).ToArray();
        var entries = new List<PmTilesEntry>();
        for (var i = 0; i < n; i++)
        {
            var v = Varint(data, ref pos);
            var offset = v == 0 && i > 0 ? entries[i - 1].Offset + entries[i - 1].Length : v - 1;
            entries.Add(new PmTilesEntry(ids[i], offset, lengths[i], runs[i]));
        }

        return entries;
    }

    public static byte[] Gunzip(byte[] data)
    {
        using var input = new GZipStream(new MemoryStream(data), CompressionMode.Decompress);
        using var output = new MemoryStream();
        input.CopyTo(output);
        return output.ToArray();
    }

    public static ulong U64(byte[] archive, int offset) => BinaryPrimitives.ReadUInt64LittleEndian(archive.AsSpan(offset));

    /// <summary>All tile entries of an archive, leaf directories resolved.</summary>
    public static List<PmTilesEntry> Entries(byte[] archive)
    {
        var root = DecodeDirectory(Gunzip(archive[(int)U64(archive, 8)..(int)(U64(archive, 8) + U64(archive, 16))]));
        var leavesOffset = U64(archive, 40);
        return root.SelectMany(e => e.RunLength > 0
            ? [e]
            : DecodeDirectory(Gunzip(archive[(int)(leavesOffset + e.Offset)..(int)(leavesOffset + e.Offset + e.Length)]))).ToList();
    }

    /// <summary>The uncompressed tile with this id, or null.</summary>
    public static byte[]? Tile(byte[] archive, ulong tileId)
    {
        var entry = Entries(archive).FirstOrDefault(e => tileId >= e.TileId && tileId < e.TileId + e.RunLength);
        if (entry.RunLength == 0)
        {
            return null;
        }

        var start = (int)(U64(archive, 56) + entry.Offset);
        return Gunzip(archive[start..(start + (int)entry.Length)]);
    }

    /// <summary>The features of a tile's first layer, with its name and extent.</summary>
    public static (string Name, uint Extent, List<DecodedFeature> Features) DecodeLayer(byte[] tile)
    {
        var pos = 0;
        var key = Varint(tile, ref pos);
        Assert.Equal(3UL << 3 | 2, key);
        var layer = Bytes(tile, ref pos);

        string name = "";
        uint extent = 4096;
        var keys = new List<string>();
        var values = new List<object>();
        var rawFeatures = new List<byte[]>();
        pos = 0;
        while (pos < layer.Length)
        {
            var tag = Varint(layer, ref pos);
            switch (tag >> 3)
            {
                case 1: name = Encoding.UTF8.GetString(Bytes(layer, ref pos)); break;
                case 2: rawFeatures.Add(Bytes(layer, ref pos)); break;
                case 3: keys.Add(Encoding.UTF8.GetString(Bytes(layer, ref pos))); break;
                case 4: values.Add(Value(Bytes(layer, ref pos))); break;
                case 5: extent = (uint)Varint(layer, ref pos); break;
                case 15: Assert.Equal(2UL, Varint(layer, ref pos)); break;
                default: throw new InvalidDataException($"layer field {tag >> 3}");
            }
        }

        var features = rawFeatures.Select(raw =>
        {
            int type = 0, p = 0;
            var tags = new List<uint>();
            var geometry = new List<uint>();
            while (p < raw.Length)
            {
                var tag = Varint(raw, ref p);
                switch (tag >> 3)
                {
                    case 2: tags.AddRange(Packed(Bytes(raw, ref p))); break;
                    case 3: type = (int)Varint(raw, ref p); break;
                    case 4: geometry.AddRange(Packed(Bytes(raw, ref p))); break;
                    default: throw new InvalidDataException($"feature field {tag >> 3}");
                }
            }

            var properties = new Dictionary<string, object>();
            for (var i = 0; i < tags.Count; i += 2)
            {
                properties[keys[(int)tags[i]]] = values[(int)tags[i + 1]];
            }

            return new DecodedFeature(type, properties, geometry);
        }).ToList();
        return (name, extent, features);
    }

    private static byte[] Bytes(byte[] data, ref int pos)
    {
        var length = (int)Varint(data, ref pos);
        var bytes = data[pos..(pos + length)];
        pos += length;
        return bytes;
    }

    private static long Sint(ulong v) => (long)(v >> 1) ^ -(long)(v & 1);

    private static List<uint> Packed(byte[] data)
    {
        var list = new List<uint>();
        var pos = 0;
        while (pos < data.Length)
        {
            list.Add((uint)Varint(data, ref pos));
        }

        return list;
    }

    private static object Value(byte[] data)
    {
        var pos = 0;
        var tag = Varint(data, ref pos);
        return (tag >> 3) switch
        {
            1 => Encoding.UTF8.GetString(Bytes(data, ref pos)),
            3 => BinaryPrimitives.ReadDoubleLittleEndian(data.AsSpan(pos)),
            6 => Sint(Varint(data, ref pos)),
            _ => throw new InvalidDataException($"value field {tag >> 3}"),
        };
    }
}
