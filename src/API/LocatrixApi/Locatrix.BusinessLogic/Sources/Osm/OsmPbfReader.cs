using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>The file header of an OSM PBF file (HeaderBlock). Geofabrik writes the snapshot time as the replication timestamp.</summary>
/// <param name="Bbox">[west, south, east, north] in degrees, when the file states it.</param>
public sealed record OsmPbfHeader(
    IReadOnlyList<string> RequiredFeatures,
    IReadOnlyList<string> OptionalFeatures,
    string? WritingProgram,
    string? Source,
    DateTimeOffset? ReplicationTimestamp,
    long? ReplicationSequence,
    string? ReplicationBaseUrl,
    double[]? Bbox);

/// <summary>Elements read by one pass over a file.</summary>
public sealed record OsmPbfSummary(OsmPbfHeader Header, int Blocks, long Nodes, long Ways, long Relations);

public enum OsmElementType
{
    Node = 0,
    Way = 1,
    Relation = 2,
}

public sealed record OsmMember(OsmElementType Type, long Id, string Role);

/// <summary>
/// The tags of the element being read. The reader reuses one instance: copy what you need during the call.
/// </summary>
public sealed class OsmTags
{
    private readonly List<KeyValuePair<string, string>> tags = [];

    public int Count => tags.Count;

    public string? this[string key]
    {
        get
        {
            foreach (var (k, v) in tags)
            {
                if (k == key)
                {
                    return v;
                }
            }

            return null;
        }
    }

    public bool Is(string key, string value) => this[key] == value;

    public IReadOnlyDictionary<string, string> ToDictionary()
    {
        var copy = new Dictionary<string, string>(tags.Count, StringComparer.Ordinal);
        foreach (var (k, v) in tags)
        {
            copy[k] = v;
        }

        return copy;
    }

    internal void Clear() => tags.Clear();

    internal void Add(string key, string value) => tags.Add(new(key, value));
}

/// <summary>Receives the elements of a pass. Elements a handler does not want are not decoded.</summary>
public abstract class OsmHandler
{
    public virtual bool WantsNodes => true;

    public virtual bool WantsWays => true;

    public virtual bool WantsRelations => true;

    /// <param name="latitude">Degrees, rounded to the file's granularity (100 nanodegrees by default).</param>
    public virtual void Node(long id, double latitude, double longitude, OsmTags tags)
    {
    }

    /// <param name="nodeIds">The way's node ids, in order; reused by the reader, copy them to keep them.</param>
    public virtual void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags)
    {
    }

    public virtual void Relation(long id, IReadOnlyList<OsmMember> members, OsmTags tags)
    {
    }
}

/// <summary>
/// Reads OpenStreetMap PBF files (wiki.openstreetmap.org/wiki/PBF_Format; schema in osmosis' fileformat.proto and
/// osmformat.proto): a sequence of length-prefixed BlobHeader + Blob pairs, raw or zlib-compressed, holding one
/// HeaderBlock and then PrimitiveBlocks of nodes (plain or dense), ways and relations. Author metadata (Info,
/// DenseInfo) is skipped. Only the features this reader understands are accepted (<see cref="SupportedFeatures"/>).
/// </summary>
public static class OsmPbfReader
{
    /// <summary>Required features this reader implements; a file requiring anything else is rejected.</summary>
    public static readonly IReadOnlySet<string> SupportedFeatures = new HashSet<string>(StringComparer.Ordinal) { "OsmSchema-V0.6", "DenseNodes" };

    private const int MaxBlobHeaderSize = 64 * 1024;
    private const int MaxBlobSize = 32 * 1024 * 1024;

    /// <summary>Reads the header only.</summary>
    public static OsmPbfHeader ReadHeader(Stream stream)
    {
        var (type, data) = ReadBlob(stream) ?? throw new InvalidDataException("Empty PBF file.");
        return type == "OSMHeader" ? ParseHeader(data) : throw new InvalidDataException($"The first PBF block is '{type}', not OSMHeader.");
    }

    /// <summary>Reads the whole file, passing every element the handler wants to it.</summary>
    public static OsmPbfSummary Read(Stream stream, OsmHandler handler)
    {
        var header = ReadHeader(stream);
        var state = new BlockState();
        var blocks = 0;
        while (ReadBlob(stream) is var (type, data))
        {
            if (type != "OSMData")
            {
                continue; // Unknown block types are skipped, as the format allows.
            }

            blocks++;
            ParsePrimitiveBlock(data, handler, state);
        }

        return new OsmPbfSummary(header, blocks, state.Nodes, state.Ways, state.Relations);
    }

    /// <returns>The block type and its uncompressed bytes, or null at the end of the file.</returns>
    private static (string Type, byte[] Data)? ReadBlob(Stream stream)
    {
        Span<byte> lengthBytes = stackalloc byte[4];
        var read = stream.ReadAtLeast(lengthBytes, 4, throwOnEndOfStream: false);
        if (read == 0)
        {
            return null;
        }

        if (read < 4)
        {
            throw new InvalidDataException("Truncated PBF block length.");
        }

        var headerLength = BinaryPrimitives.ReadInt32BigEndian(lengthBytes);
        if (headerLength is <= 0 or > MaxBlobHeaderSize)
        {
            throw new InvalidDataException($"PBF BlobHeader of {headerLength} bytes.");
        }

        var headerBytes = new byte[headerLength];
        stream.ReadExactly(headerBytes);
        string? type = null;
        var dataSize = -1;
        var reader = new ProtoReader(headerBytes);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    type = Encoding.UTF8.GetString(reader.ReadBytes());
                    break;
                case 3:
                    dataSize = (int)reader.ReadVarint();
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        if (type is null || dataSize is < 0 or > MaxBlobSize)
        {
            throw new InvalidDataException($"PBF BlobHeader without a type or with a blob of {dataSize} bytes.");
        }

        var blob = new byte[dataSize];
        stream.ReadExactly(blob);
        return (type, Decompress(blob));
    }

    private static byte[] Decompress(byte[] blob)
    {
        var reader = new ProtoReader(blob);
        var rawSize = -1;
        byte[]? raw = null;
        byte[]? zlib = null;
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    raw = reader.ReadBytes().ToArray();
                    break;
                case 2:
                    rawSize = (int)reader.ReadVarint();
                    break;
                case 3:
                    zlib = reader.ReadBytes().ToArray();
                    break;
                case 4 or 5 or 6 or 7:
                    throw new InvalidDataException($"PBF blob compression {(field switch { 4 => "lzma", 5 => "bzip2", 6 => "lz4", _ => "zstd" })} is not supported (only raw and zlib).");
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        if (raw is not null)
        {
            return raw;
        }

        if (zlib is null || rawSize is < 0 or > MaxBlobSize)
        {
            throw new InvalidDataException("PBF blob without data or with an invalid raw size.");
        }

        var output = new byte[rawSize];
        using var inflater = new ZLibStream(new MemoryStream(zlib), CompressionMode.Decompress);
        inflater.ReadExactly(output);
        if (inflater.ReadByte() != -1)
        {
            throw new InvalidDataException("PBF blob is longer than its stated raw size.");
        }

        return output;
    }

    private static OsmPbfHeader ParseHeader(byte[] data)
    {
        var required = new List<string>();
        var optional = new List<string>();
        string? program = null, source = null, baseUrl = null;
        long? timestamp = null, sequence = null;
        double[]? bbox = null;
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    bbox = ParseBbox(reader.ReadBytes());
                    break;
                case 4:
                    required.Add(Encoding.UTF8.GetString(reader.ReadBytes()));
                    break;
                case 5:
                    optional.Add(Encoding.UTF8.GetString(reader.ReadBytes()));
                    break;
                case 16:
                    program = Encoding.UTF8.GetString(reader.ReadBytes());
                    break;
                case 17:
                    source = Encoding.UTF8.GetString(reader.ReadBytes());
                    break;
                case 32:
                    timestamp = reader.ReadInt64();
                    break;
                case 33:
                    sequence = reader.ReadInt64();
                    break;
                case 34:
                    baseUrl = Encoding.UTF8.GetString(reader.ReadBytes());
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        var unsupported = required.Where(f => !SupportedFeatures.Contains(f)).ToList();
        if (unsupported.Count > 0)
        {
            throw new InvalidDataException($"The PBF file requires features this reader does not support: {string.Join(", ", unsupported)}.");
        }

        return new OsmPbfHeader(required, optional, program, source,
            timestamp is { } t ? DateTimeOffset.FromUnixTimeSeconds(t) : null, sequence, baseUrl, bbox);
    }

    private static double[] ParseBbox(ReadOnlySpan<byte> data)
    {
        long left = 0, right = 0, top = 0, bottom = 0;
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    left = reader.ReadSInt64();
                    break;
                case 2:
                    right = reader.ReadSInt64();
                    break;
                case 3:
                    top = reader.ReadSInt64();
                    break;
                case 4:
                    bottom = reader.ReadSInt64();
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        return [left / 1e9, bottom / 1e9, right / 1e9, top / 1e9];
    }

    /// <summary>Buffers reused across blocks, and element counts.</summary>
    private sealed class BlockState
    {
        public readonly List<string> Strings = [];
        public readonly List<long> Ids = [];
        public readonly List<long> Lats = [];
        public readonly List<long> Lons = [];
        public readonly List<long> Keys = [];
        public readonly List<long> Values = [];
        public readonly List<long> Refs = [];
        public readonly List<long> Roles = [];
        public readonly List<long> Types = [];
        public readonly List<OsmMember> Members = [];
        public readonly OsmTags Tags = new();
        public long Nodes;
        public long Ways;
        public long Relations;
    }

    private static void ParsePrimitiveBlock(byte[] data, OsmHandler handler, BlockState state)
    {
        // Pass 1: block-level fields (the string table and the coordinate transform may follow the groups).
        long granularity = 100, latOffset = 0, lonOffset = 0;
        var strings = state.Strings;
        strings.Clear();
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    var table = new ProtoReader(reader.ReadBytes());
                    while (table.Next(out var f, out var w))
                    {
                        if (f == 1)
                        {
                            strings.Add(Encoding.UTF8.GetString(table.ReadBytes()));
                        }
                        else
                        {
                            table.Skip(w);
                        }
                    }

                    break;
                case 17:
                    granularity = reader.ReadInt64();
                    break;
                case 19:
                    latOffset = reader.ReadInt64();
                    break;
                case 20:
                    lonOffset = reader.ReadInt64();
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        var transform = new Transform(granularity, latOffset, lonOffset);
        reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            if (field != 2)
            {
                reader.Skip(wire);
                continue;
            }

            var group = new ProtoReader(reader.ReadBytes());
            while (group.Next(out var f, out var w))
            {
                switch (f)
                {
                    case 1 when handler.WantsNodes:
                        ParseNode(group.ReadBytes(), handler, state, transform);
                        break;
                    case 2 when handler.WantsNodes:
                        ParseDenseNodes(group.ReadBytes(), handler, state, transform);
                        break;
                    case 3 when handler.WantsWays:
                        ParseWay(group.ReadBytes(), handler, state);
                        break;
                    case 4 when handler.WantsRelations:
                        ParseRelation(group.ReadBytes(), handler, state);
                        break;
                    default:
                        group.Skip(w);
                        break;
                }
            }
        }
    }

    private readonly record struct Transform(long Granularity, long LatOffset, long LonOffset)
    {
        public double Lat(long value) => (LatOffset + (Granularity * value)) / 1e9;

        public double Lon(long value) => (LonOffset + (Granularity * value)) / 1e9;
    }

    private static string String(BlockState state, long index) =>
        index >= 0 && index < state.Strings.Count ? state.Strings[(int)index] : throw new InvalidDataException($"PBF string index {index} is outside the string table.");

    private static void FillTags(BlockState state, List<long> keys, List<long> values)
    {
        if (keys.Count != values.Count)
        {
            throw new InvalidDataException("PBF element with different numbers of tag keys and values.");
        }

        state.Tags.Clear();
        for (var i = 0; i < keys.Count; i++)
        {
            state.Tags.Add(String(state, keys[i]), String(state, values[i]));
        }
    }

    private static void ParseNode(ReadOnlySpan<byte> data, OsmHandler handler, BlockState state, Transform transform)
    {
        long id = 0, lat = 0, lon = 0;
        state.Keys.Clear();
        state.Values.Clear();
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    id = reader.ReadSInt64();
                    break;
                case 2:
                    reader.ReadRepeated(wire, state.Keys, zigzag: false);
                    break;
                case 3:
                    reader.ReadRepeated(wire, state.Values, zigzag: false);
                    break;
                case 8:
                    lat = reader.ReadSInt64();
                    break;
                case 9:
                    lon = reader.ReadSInt64();
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        FillTags(state, state.Keys, state.Values);
        state.Nodes++;
        handler.Node(id, transform.Lat(lat), transform.Lon(lon), state.Tags);
    }

    private static void ParseDenseNodes(ReadOnlySpan<byte> data, OsmHandler handler, BlockState state, Transform transform)
    {
        var ids = state.Ids;
        var lats = state.Lats;
        var lons = state.Lons;
        var keysVals = state.Keys;
        ids.Clear();
        lats.Clear();
        lons.Clear();
        keysVals.Clear();
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    reader.ReadRepeated(wire, ids, zigzag: true);
                    break;
                case 8:
                    reader.ReadRepeated(wire, lats, zigzag: true);
                    break;
                case 9:
                    reader.ReadRepeated(wire, lons, zigzag: true);
                    break;
                case 10:
                    reader.ReadRepeated(wire, keysVals, zigzag: false);
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        if (lats.Count != ids.Count || lons.Count != ids.Count)
        {
            throw new InvalidDataException("PBF DenseNodes with different numbers of ids and coordinates.");
        }

        long id = 0, lat = 0, lon = 0;
        var kv = 0;
        for (var i = 0; i < ids.Count; i++)
        {
            id += ids[i];
            lat += lats[i];
            lon += lons[i];
            state.Tags.Clear();

            // keys_vals: key, value pairs per node, each node ended by 0; empty when no node in the block has tags.
            while (kv < keysVals.Count && keysVals[kv] != 0)
            {
                if (kv + 1 >= keysVals.Count)
                {
                    throw new InvalidDataException("PBF DenseNodes keys_vals ends inside a tag.");
                }

                state.Tags.Add(String(state, keysVals[kv]), String(state, keysVals[kv + 1]));
                kv += 2;
            }

            kv++;
            state.Nodes++;
            handler.Node(id, transform.Lat(lat), transform.Lon(lon), state.Tags);
        }
    }

    private static void ParseWay(ReadOnlySpan<byte> data, OsmHandler handler, BlockState state)
    {
        long id = 0;
        state.Keys.Clear();
        state.Values.Clear();
        state.Refs.Clear();
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    id = reader.ReadInt64();
                    break;
                case 2:
                    reader.ReadRepeated(wire, state.Keys, zigzag: false);
                    break;
                case 3:
                    reader.ReadRepeated(wire, state.Values, zigzag: false);
                    break;
                case 8:
                    reader.ReadRepeated(wire, state.Refs, zigzag: true);
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        // refs are delta-coded.
        long node = 0;
        for (var i = 0; i < state.Refs.Count; i++)
        {
            node += state.Refs[i];
            state.Refs[i] = node;
        }

        FillTags(state, state.Keys, state.Values);
        state.Ways++;
        handler.Way(id, state.Refs, state.Tags);
    }

    private static void ParseRelation(ReadOnlySpan<byte> data, OsmHandler handler, BlockState state)
    {
        long id = 0;
        state.Keys.Clear();
        state.Values.Clear();
        state.Roles.Clear();
        state.Refs.Clear();
        state.Types.Clear();
        var reader = new ProtoReader(data);
        while (reader.Next(out var field, out var wire))
        {
            switch (field)
            {
                case 1:
                    id = reader.ReadInt64();
                    break;
                case 2:
                    reader.ReadRepeated(wire, state.Keys, zigzag: false);
                    break;
                case 3:
                    reader.ReadRepeated(wire, state.Values, zigzag: false);
                    break;
                case 8:
                    reader.ReadRepeated(wire, state.Roles, zigzag: false);
                    break;
                case 9:
                    reader.ReadRepeated(wire, state.Refs, zigzag: true);
                    break;
                case 10:
                    reader.ReadRepeated(wire, state.Types, zigzag: false);
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        if (state.Roles.Count != state.Refs.Count || state.Types.Count != state.Refs.Count)
        {
            throw new InvalidDataException("PBF relation with different numbers of member roles, ids and types.");
        }

        state.Members.Clear();
        long member = 0;
        for (var i = 0; i < state.Refs.Count; i++)
        {
            member += state.Refs[i];
            var type = state.Types[i] switch
            {
                0 => OsmElementType.Node,
                1 => OsmElementType.Way,
                2 => OsmElementType.Relation,
                var t => throw new InvalidDataException($"PBF relation member type {t}."),
            };
            state.Members.Add(new OsmMember(type, member, String(state, state.Roles[i])));
        }

        FillTags(state, state.Keys, state.Values);
        state.Relations++;
        handler.Relation(id, state.Members, state.Tags);
    }
}
