using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace Locatrix.Tests.Sources.Osm;

/// <summary>
/// Writes small OSM PBF files for tests (the PBF format: length-prefixed BlobHeader + Blob, HeaderBlock, PrimitiveBlocks).
/// <see cref="Real"/> holds real elements copied from OpenStreetMap (© OpenStreetMap contributors, ODbL 1.0), as in
/// Geofabrik's Romania extract of 2026-12-01 and checked against api.openstreetmap.org on 2026-12-02.
/// </summary>
internal static class OsmPbfSample
{
    public sealed record Node(long Id, double Lat, double Lon, params (string Key, string Value)[] Tags);

    public sealed record Way(long Id, long[] Refs, params (string Key, string Value)[] Tags);

    public sealed record Member(int Type, long Id, string Role);

    public sealed record Relation(long Id, Member[] Members, params (string Key, string Value)[] Tags);

    /// <summary>2026-12-01T20:58:13Z, the replication timestamp of the extract the elements come from.</summary>
    public static readonly DateTimeOffset Timestamp = DateTimeOffset.Parse("2026-12-01T20:58:13Z", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>A Help Net pharmacy in Bucharest (node 286688343, v8).</summary>
    public static readonly Node HelpNet = new(286688343, 44.4227211, 26.034874,
        ("amenity", "pharmacy"), ("brand", "Help Net"), ("name", "Help Net"), ("opening_hours", "24/7"));

    /// <summary>A tram stop in Bucharest, mapped on the track as a stop position (node 583423, v16).</summary>
    public static readonly Node TramStop = new(583423, 44.4516929, 26.1197408,
        ("name", "Șoseaua Ștefan cel Mare"), ("operator", "STB"), ("public_transport", "stop_position"), ("railway", "tram_stop"));

    /// <summary>The four corners of the Farmacia Dona building in Suceava (way 31602290).</summary>
    public static readonly Node[] DonaCorners =
    [
        new(353487800, 47.6383661, 26.2409499),
        new(353491040, 47.6384501, 26.2412049),
        new(353506928, 47.6383562, 26.2412722),
        new(353510808, 47.6382707, 26.2410194),
    ];

    /// <summary>Farmacia Dona in Suceava, mapped as a building (way 31602290, v5; phone and website as tagged).</summary>
    public static readonly Way Dona = new(31602290, [353491040, 353506928, 353510808, 353487800, 353491040],
        ("amenity", "pharmacy"), ("brand", "Farmacia Dona"), ("building", "yes"), ("name", "Farmacia Dona"),
        ("opening_hours", "24/7"), ("phone", "+40372407085"), ("website", "https://dona.ro/"));

    /// <summary>The real elements: dense nodes, a plain node, a building.</summary>
    public static byte[] Real(bool zlib = true) =>
        File(zlib, [TramStop], [HelpNet, .. DonaCorners], [Dona], []);

    /// <summary>A file with the given elements: one header block, then one primitive block per element kind.</summary>
    public static byte[] File(bool zlib, Node[] plainNodes, Node[] denseNodes, Way[] ways, Relation[] relations, string[]? requiredFeatures = null)
    {
        var strings = new StringTable();
        var groups = new List<byte[]>();
        foreach (var node in plainNodes)
        {
            groups.Add(Message(w => w.Bytes(1, PlainNode(node, strings))));
        }

        if (denseNodes.Length > 0)
        {
            groups.Add(Message(w => w.Bytes(2, Dense(denseNodes, strings))));
        }

        if (ways.Length > 0)
        {
            groups.Add(Message(w =>
            {
                foreach (var way in ways)
                {
                    w.Bytes(3, WayBytes(way, strings));
                }
            }));
        }

        if (relations.Length > 0)
        {
            groups.Add(Message(w =>
            {
                foreach (var relation in relations)
                {
                    w.Bytes(4, RelationBytes(relation, strings));
                }
            }));
        }

        var block = Message(w =>
        {
            w.Bytes(1, Message(t =>
            {
                foreach (var s in strings.All)
                {
                    t.Bytes(1, Encoding.UTF8.GetBytes(s));
                }
            }));
            foreach (var g in groups)
            {
                w.Bytes(2, g);
            }
        });

        var header = Message(w =>
        {
            w.Bytes(1, Message(b =>
            {
                b.Varint(1, Zigzag(20_241_810_000));
                b.Varint(2, Zigzag(30_278_960_000));
                b.Varint(3, Zigzag(48_269_483_000));
                b.Varint(4, Zigzag(43_612_466_000));
            }));
            foreach (var feature in requiredFeatures ?? ["OsmSchema-V0.6", "DenseNodes"])
            {
                w.Bytes(4, Encoding.UTF8.GetBytes(feature));
            }

            w.Bytes(16, Encoding.UTF8.GetBytes("osmium/1.16.0"));
            w.Varint(32, (ulong)Timestamp.ToUnixTimeSeconds());
            w.Varint(33, 4985);
            w.Bytes(34, Encoding.UTF8.GetBytes("https://download.geofabrik.de/europe/romania/updates"));
        });

        using var file = new MemoryStream();
        WriteBlob(file, "OSMHeader", header, zlib);
        WriteBlob(file, "OSMData", block, zlib);
        return file.ToArray();
    }

    /// <summary>A blob compressed with a method the reader does not support (lzma, field 4).</summary>
    public static byte[] WithBlob(int field)
    {
        using var file = new MemoryStream();
        var header = Message(w => w.Bytes(4, "OsmSchema-V0.6"u8.ToArray()));
        WriteBlob(file, "OSMHeader", header, zlib: false);
        var blob = Message(w =>
        {
            w.Varint(2, 10);
            w.Bytes(field, [1, 2, 3]);
        });
        WriteFramed(file, "OSMData", blob);
        return file.ToArray();
    }

    private static long Units(double degrees) => (long)Math.Round(degrees * 1e7); // granularity 100 nanodegrees

    private static byte[] PlainNode(Node node, StringTable strings) => Message(w =>
    {
        w.Varint(1, Zigzag(node.Id));
        w.Packed(2, node.Tags.Select(t => (ulong)strings.Index(t.Key)));
        w.Packed(3, node.Tags.Select(t => (ulong)strings.Index(t.Value)));
        w.Varint(8, Zigzag(Units(node.Lat)));
        w.Varint(9, Zigzag(Units(node.Lon)));
    });

    private static byte[] Dense(Node[] nodes, StringTable strings) => Message(w =>
    {
        w.Packed(1, Deltas(nodes.Select(n => n.Id)).Select(Zigzag));
        w.Packed(8, Deltas(nodes.Select(n => Units(n.Lat))).Select(Zigzag));
        w.Packed(9, Deltas(nodes.Select(n => Units(n.Lon))).Select(Zigzag));
        var keysVals = new List<ulong>();
        foreach (var node in nodes)
        {
            foreach (var (key, value) in node.Tags)
            {
                keysVals.Add((ulong)strings.Index(key));
                keysVals.Add((ulong)strings.Index(value));
            }

            keysVals.Add(0);
        }

        w.Packed(10, keysVals);
    });

    private static byte[] WayBytes(Way way, StringTable strings) => Message(w =>
    {
        w.Varint(1, (ulong)way.Id);
        w.Packed(2, way.Tags.Select(t => (ulong)strings.Index(t.Key)));
        w.Packed(3, way.Tags.Select(t => (ulong)strings.Index(t.Value)));
        w.Packed(8, Deltas(way.Refs).Select(Zigzag));
    });

    private static byte[] RelationBytes(Relation relation, StringTable strings) => Message(w =>
    {
        w.Varint(1, (ulong)relation.Id);
        w.Packed(2, relation.Tags.Select(t => (ulong)strings.Index(t.Key)));
        w.Packed(3, relation.Tags.Select(t => (ulong)strings.Index(t.Value)));
        w.Packed(8, relation.Members.Select(m => (ulong)strings.Index(m.Role)));
        w.Packed(9, Deltas(relation.Members.Select(m => m.Id)).Select(Zigzag));
        w.Packed(10, relation.Members.Select(m => (ulong)m.Type));
    });

    private static IEnumerable<long> Deltas(IEnumerable<long> values)
    {
        long previous = 0;
        foreach (var v in values)
        {
            yield return v - previous;
            previous = v;
        }
    }

    private static ulong Zigzag(long v) => (ulong)((v << 1) ^ (v >> 63));

    private static void WriteBlob(Stream file, string type, byte[] data, bool zlib)
    {
        byte[] blob;
        if (zlib)
        {
            using var compressed = new MemoryStream();
            using (var z = new ZLibStream(compressed, CompressionLevel.Optimal, leaveOpen: true))
            {
                z.Write(data);
            }

            var bytes = compressed.ToArray();
            blob = Message(w =>
            {
                w.Varint(2, (ulong)data.Length);
                w.Bytes(3, bytes);
            });
        }
        else
        {
            blob = Message(w => w.Bytes(1, data));
        }

        WriteFramed(file, type, blob);
    }

    private static void WriteFramed(Stream file, string type, byte[] blob)
    {
        var header = Message(w =>
        {
            w.Bytes(1, Encoding.UTF8.GetBytes(type));
            w.Varint(3, (ulong)blob.Length);
        });
        Span<byte> length = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(length, header.Length);
        file.Write(length);
        file.Write(header);
        file.Write(blob);
    }

    private static byte[] Message(Action<ProtoWriter> write)
    {
        var writer = new ProtoWriter();
        write(writer);
        return writer.Buffer.ToArray();
    }

    private sealed class StringTable
    {
        private readonly List<string> all = [""]; // index 0 is reserved (the DenseNodes delimiter)

        public IReadOnlyList<string> All => all;

        public int Index(string s)
        {
            var i = all.IndexOf(s);
            if (i < 0)
            {
                all.Add(s);
                i = all.Count - 1;
            }

            return i;
        }
    }

    private sealed class ProtoWriter
    {
        public MemoryStream Buffer { get; } = new();

        public void Varint(int field, ulong value)
        {
            Raw(((ulong)field << 3) | 0);
            Raw(value);
        }

        public void Bytes(int field, byte[] value)
        {
            Raw(((ulong)field << 3) | 2);
            Raw((ulong)value.Length);
            Buffer.Write(value);
        }

        public void Packed(int field, IEnumerable<ulong> values)
        {
            var inner = new ProtoWriter();
            foreach (var v in values)
            {
                inner.Raw(v);
            }

            Bytes(field, inner.Buffer.ToArray());
        }

        private void Raw(ulong value)
        {
            while (value >= 0x80)
            {
                Buffer.WriteByte((byte)(value | 0x80));
                value >>= 7;
            }

            Buffer.WriteByte((byte)value);
        }
    }
}
