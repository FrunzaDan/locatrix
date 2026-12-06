using System.Buffers.Binary;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Formats.FileGdb;

/// <summary>
/// One FileGDB v10 table (<c>aXXXXXXXX.gdbtable</c> + <c>.gdbtablx</c>), read from a forward-only stream as ADR-0017
/// decided: the field descriptions from the start of the table, then every row in file order, located through the
/// row offsets of the <c>.gdbtablx</c> file. Written from the reverse-engineered specification
/// (github.com/rouault/dump_gdbtable/wiki/FGDB-Spec); only what the IGSU risk-zone file uses is supported: uncompressed
/// tables with 32-bit object ids, UTF-8 strings, 2D geometry, and the field types listed in <see cref="Supported"/>.
/// Anything else throws <see cref="FileGdbNotSupportedException"/>; inconsistencies throw <see cref="InvalidDataException"/>.
/// </summary>
public sealed class GdbTable
{
    private const int HeaderLength = 40;

    /// <summary>The field types of the file (checked on 2026-12-02 over all 345 tables); float32, int64 and others fail.</summary>
    private static readonly HashSet<GdbFieldType> Supported =
    [
        GdbFieldType.SmallInteger, GdbFieldType.LongInteger, GdbFieldType.Double64, GdbFieldType.Text, GdbFieldType.Date,
        GdbFieldType.ObjectId, GdbFieldType.Geometry, GdbFieldType.Blob, GdbFieldType.Uuid, GdbFieldType.GlobalUuid,
        GdbFieldType.Xml,
    ];

    private readonly Func<Stream> _open;
    private readonly (int Fid, long Offset)[] _rows;
    private readonly Dictionary<string, int> _index;

    private GdbTable(string name, int validRows, int layerGeometryType, IReadOnlyList<GdbField> fields, (int, long)[] rows, Func<Stream> open)
    {
        Name = name;
        ValidRows = validRows;
        LayerGeometryType = layerGeometryType;
        Fields = fields;
        _rows = rows;
        _open = open;
        _index = fields.Select((f, i) => (f.Name, i)).ToDictionary(p => p.Name, p => p.i, StringComparer.OrdinalIgnoreCase);
    }

    public string Name { get; }

    /// <summary>Rows that are not deleted, as stated in the table header (and checked against the offsets).</summary>
    public int ValidRows { get; }

    /// <summary>The layer's geometry type from the header: 0 none, 1 point, 2 multipoint, 3 polyline, 4 polygon.</summary>
    public int LayerGeometryType { get; }

    public IReadOnlyList<GdbField> Fields { get; }

    /// <summary>The field's position in <see cref="Fields"/> (names compare case-insensitively, as in ArcGIS).</summary>
    public int FieldIndex(string name) =>
        _index.TryGetValue(name, out var i) ? i : throw new InvalidDataException($"FileGDB table {Name} has no field '{name}'.");

    /// <summary>Reads the table description. <paramref name="open"/> opens the <c>.gdbtable</c> bytes from the start.</summary>
    public static GdbTable Open(string name, Func<Stream> open, byte[] tablx)
    {
        int validRows;
        uint layerFlags;
        List<GdbField> fields;
        using (var reader = new ForwardReader(open()))
        {
            var version = reader.ReadInt32();
            if (version != 3)
            {
                throw new FileGdbNotSupportedException($"FileGDB table {name}: format version {version} (4 = 64-bit object ids) is not supported.");
            }

            validRows = reader.ReadInt32();
            reader.SkipTo(32);
            var fieldsOffset = reader.ReadInt64();
            reader.SkipTo(fieldsOffset);
            reader.ReadInt32(); // size of the field section
            var fieldsVersion = reader.ReadInt32();
            if (fieldsVersion != 4)
            {
                throw new FileGdbNotSupportedException($"FileGDB table {name}: field section version {fieldsVersion}; only FileGDB 10 (4) is supported.");
            }

            layerFlags = reader.ReadUInt32();
            var count = reader.ReadInt16();
            fields = new List<GdbField>(count);
            for (var i = 0; i < count; i++)
            {
                fields.Add(ReadField(name, reader, layerFlags));
            }
        }

        var utf8 = (layerFlags & (1u << 8)) != 0;
        if (!utf8 && fields.Any(f => f.Type is GdbFieldType.Text or GdbFieldType.Xml))
        {
            throw new FileGdbNotSupportedException($"FileGDB table {name}: UTF-16 strings are not supported.");
        }

        var rows = ReadOffsets(name, tablx);
        if (rows.Length != validRows)
        {
            throw new InvalidDataException($"FileGDB table {name}: the header counts {validRows} rows, the offsets file {rows.Length}.");
        }

        Array.Sort(rows, (a, b) => a.Offset.CompareTo(b.Offset));
        return new GdbTable(name, validRows, (int)(layerFlags & 0xff), fields, rows, open);
    }

    /// <summary>
    /// Every row in file order (not necessarily object-id order). Only the <paramref name="columns"/> named are decoded
    /// (all when none are given); reading another column of the row throws.
    /// </summary>
    public IEnumerable<GdbRow> Rows(params string[] columns)
    {
        var wanted = new bool[Fields.Count];
        if (columns.Length == 0)
        {
            Array.Fill(wanted, true);
        }

        foreach (var column in columns)
        {
            wanted[FieldIndex(column)] = true;
        }

        var nullableCount = Fields.Count(f => f.Nullable);
        var nullBytes = (nullableCount + 7) / 8;
        using var reader = new ForwardReader(_open());
        reader.SkipTo(HeaderLength);
        foreach (var (fid, offset) in _rows)
        {
            reader.SkipTo(offset);
            var length = reader.ReadInt32();
            if (length < nullBytes)
            {
                throw new InvalidDataException($"FileGDB table {Name}: row {fid} is {length} bytes long.");
            }

            var blob = reader.ReadBytes(length);
            yield return DecodeRow(fid, blob, nullBytes, wanted);
        }
    }

    private GdbRow DecodeRow(int fid, byte[] blob, int nullBytes, bool[] wanted)
    {
        var values = new object?[Fields.Count];
        var p = nullBytes;
        var nullable = 0;
        for (var i = 0; i < Fields.Count; i++)
        {
            var field = Fields[i];
            if (field.Type == GdbFieldType.ObjectId)
            {
                values[i] = fid;
                continue;
            }

            if (field.Nullable)
            {
                var isNull = (blob[nullable / 8] & (1 << (nullable % 8))) != 0;
                nullable++;
                if (isNull)
                {
                    continue;
                }
            }

            values[i] = ReadValue(field, blob, ref p, wanted[i]);
        }

        if (p != blob.Length)
        {
            throw new InvalidDataException($"FileGDB table {Name}: row {fid} has {blob.Length - p} bytes left after its fields.");
        }

        return new GdbRow(this, fid, values, wanted);
    }

    private object? ReadValue(GdbField field, byte[] b, ref int p, bool decode)
    {
        switch (field.Type)
        {
            case GdbFieldType.SmallInteger:
                p += 2;
                return decode ? BinaryPrimitives.ReadInt16LittleEndian(b.AsSpan(p - 2)) : null;
            case GdbFieldType.LongInteger:
                p += 4;
                return decode ? BinaryPrimitives.ReadInt32LittleEndian(b.AsSpan(p - 4)) : null;
            case GdbFieldType.Double64:
                p += 8;
                return decode ? BinaryPrimitives.ReadDoubleLittleEndian(b.AsSpan(p - 8)) : null;
            case GdbFieldType.Date:
                p += 8;
                return decode ? DateTime.FromOADate(BinaryPrimitives.ReadDoubleLittleEndian(b.AsSpan(p - 8))) : null;
            case GdbFieldType.Text or GdbFieldType.Xml:
                {
                    var length = (int)VarUInt(b, ref p);
                    p += length;
                    return decode ? Encoding.UTF8.GetString(b, p - length, length) : null;
                }

            case GdbFieldType.Uuid or GdbFieldType.GlobalUuid:
                p += 16;
                return decode ? new Guid(b.AsSpan(p - 16, 16)) : null;
            case GdbFieldType.Blob:
                {
                    var length = (int)VarUInt(b, ref p);
                    p += length;
                    return decode ? b.AsSpan(p - length, length).ToArray() : null;
                }

            case GdbFieldType.Geometry:
                {
                    var length = (int)VarUInt(b, ref p);
                    p += length;
                    return decode ? new GdbShape(b.AsMemory(p - length, length), field.Geometry!) : null;
                }

            default:
                throw new FileGdbNotSupportedException($"FileGDB table {Name}: field type {field.Type} is not supported.");
        }
    }

    internal static ulong VarUInt(byte[] b, ref int p)
    {
        ulong value = 0;
        for (var shift = 0; ; shift += 7)
        {
            var x = b[p++];
            value |= (ulong)(x & 0x7f) << shift;
            if ((x & 0x80) == 0)
            {
                return value;
            }
        }
    }

    private static GdbField ReadField(string table, ForwardReader r, uint layerFlags)
    {
        var name = Utf16(r, r.ReadByte());
        var alias = Utf16(r, r.ReadByte());
        var type = (GdbFieldType)r.ReadByte();
        if (!Supported.Contains(type))
        {
            throw new FileGdbNotSupportedException($"FileGDB table {table}: field '{name}' has type {type}, which is not supported.");
        }

        switch (type)
        {
            case GdbFieldType.Text:
                {
                    r.ReadInt32(); // maximum length
                    var flag = r.ReadByte();
                    if ((flag & 4) != 0)
                    {
                        r.ReadBytes((int)r.ReadVarUInt()); // default value
                    }

                    return new GdbField(name, alias, type, (flag & 1) != 0);
                }

            case GdbFieldType.ObjectId:
                {
                    var width = r.ReadByte();
                    if (width != 4)
                    {
                        throw new FileGdbNotSupportedException($"FileGDB table {table}: {width * 8}-bit object ids are not supported.");
                    }

                    r.ReadByte();
                    return new GdbField(name, alias, type, false);
                }

            case GdbFieldType.Geometry:
                return ReadGeometryField(table, r, name, alias, layerFlags);
            case GdbFieldType.Blob or GdbFieldType.Uuid or GdbFieldType.GlobalUuid or GdbFieldType.Xml:
                {
                    r.ReadByte(); // width
                    var flag = r.ReadByte();
                    return new GdbField(name, alias, type, (flag & 1) != 0);
                }

            default:
                {
                    r.ReadByte(); // width
                    var flag = r.ReadByte();
                    var defaultLength = r.ReadByte(); // present even without a default (seen in this file)
                    if ((flag & 4) != 0)
                    {
                        r.ReadBytes(defaultLength);
                    }

                    return new GdbField(name, alias, type, (flag & 1) != 0);
                }
        }
    }

    private static GdbField ReadGeometryField(string table, ForwardReader r, string name, string alias, uint layerFlags)
    {
        r.ReadByte();
        var flag = r.ReadByte();
        var wkt = Encoding.Unicode.GetString(r.ReadBytes(r.ReadInt16()));
        // The spatial reference may define Z and M ranges (flags 2 and 4) for features that have neither: only the
        // layer flags say whether the shapes carry Z or M values.
        var srsFlags = r.ReadByte();
        var srsZ = (srsFlags & 2) != 0;
        var srsM = (srsFlags & 4) != 0;
        if ((layerFlags & (3u << 30)) != 0)
        {
            throw new FileGdbNotSupportedException($"FileGDB table {table}: geometry with Z or M values is not supported.");
        }

        var definition = new GdbGeometryDefinition(wkt, r.ReadDouble(), r.ReadDouble(), r.ReadDouble());
        if (!(definition.XyScale > 0) || !double.IsFinite(definition.XyScale))
        {
            throw new InvalidDataException($"FileGDB table {table}: geometry scale {definition.XyScale}.");
        }

        // M origin and scale, Z origin and scale, the xy tolerance, M and Z tolerances, the layer extent.
        var skip = (srsM ? 2 : 0) + (srsZ ? 2 : 0) + 1 + (srsM ? 1 : 0) + (srsZ ? 1 : 0) + 4;
        for (var i = 0; i < skip; i++)
        {
            r.ReadDouble();
        }

        r.ReadByte();
        var grids = r.ReadUInt32();
        if (grids > 3)
        {
            throw new InvalidDataException($"FileGDB table {table}: {grids} spatial index grid sizes (at most 3 expected).");
        }

        for (var i = 0; i < grids; i++)
        {
            r.ReadDouble();
        }

        return new GdbField(name, alias, GdbFieldType.Geometry, (flag & 1) != 0, definition);
    }

    private static string Utf16(ForwardReader r, int chars) => chars == 0 ? "" : Encoding.Unicode.GetString(r.ReadBytes(chars * 2));

    /// <summary>(object id, row offset) of every row that is not deleted, from a <c>.gdbtablx</c> file (version 3).</summary>
    public static (int Fid, long Offset)[] ReadOffsets(string table, byte[] x)
    {
        var span = x.AsSpan();
        var version = BinaryPrimitives.ReadInt32LittleEndian(span);
        if (version != 3)
        {
            throw new FileGdbNotSupportedException($"FileGDB table {table}: offsets file version {version} is not supported.");
        }

        var blocksPresent = BinaryPrimitives.ReadInt32LittleEndian(span[4..]);
        var rowCount = BinaryPrimitives.ReadInt32LittleEndian(span[8..]);
        var size = BinaryPrimitives.ReadInt32LittleEndian(span[12..]);
        if (size is < 4 or > 6)
        {
            throw new InvalidDataException($"FileGDB table {table}: offsets of {size} bytes.");
        }

        var trailer = 16 + ((long)size * blocksPresent * 1024);
        var bitmapWords = BinaryPrimitives.ReadInt32LittleEndian(span[(int)trailer..]);
        int[]? blockIndex = null;
        if (bitmapWords > 0)
        {
            // Sparse offsets: a bitmap says which blocks of 1,024 rows are stored; the n-th stored block is block n.
            var bitmap = span.Slice((int)trailer + 16, bitmapWords * 4);
            var blocks = (rowCount + 1023) / 1024;
            blockIndex = new int[blocks];
            var stored = 0;
            for (var b = 0; b < blocks; b++)
            {
                blockIndex[b] = (bitmap[b / 8] & (1 << (b % 8))) != 0 ? stored++ : -1;
            }

            if (stored != blocksPresent)
            {
                throw new InvalidDataException($"FileGDB table {table}: the offsets bitmap marks {stored} blocks, the header {blocksPresent}.");
            }
        }
        else if ((long)blocksPresent * 1024 < rowCount)
        {
            throw new InvalidDataException($"FileGDB table {table}: {rowCount} rows but offsets for {blocksPresent * 1024}.");
        }

        var rows = new List<(int, long)>(rowCount);
        for (var i = 0; i < rowCount; i++)
        {
            long slot = i;
            if (blockIndex is not null)
            {
                var block = blockIndex[i / 1024];
                if (block < 0)
                {
                    continue;
                }

                slot = ((long)block * 1024) + (i % 1024);
            }

            var at = (int)(16 + (slot * size));
            long offset = 0;
            for (var k = size - 1; k >= 0; k--)
            {
                offset = (offset << 8) | x[at + k];
            }

            if (offset != 0)
            {
                rows.Add((i + 1, offset));
            }
        }

        return [.. rows];
    }
}

/// <summary>One row of a <see cref="GdbTable"/>: values by field position, decoded only for the requested columns.</summary>
public sealed class GdbRow
{
    private readonly GdbTable _table;
    private readonly object?[] _values;
    private readonly bool[] _decoded;

    internal GdbRow(GdbTable table, int fid, object?[] values, bool[] decoded)
    {
        _table = table;
        Fid = fid;
        _values = values;
        _decoded = decoded;
    }

    /// <summary>The object id (1-based).</summary>
    public int Fid { get; }

    public object? this[string field]
    {
        get
        {
            var i = _table.FieldIndex(field);
            return _decoded[i] || _table.Fields[i].Type == GdbFieldType.ObjectId
                ? _values[i]
                : throw new InvalidOperationException($"Field '{field}' of {_table.Name} was not requested.");
        }
    }

    public short? SmallInteger(string field) => (short?)this[field];

    public int? LongInteger(string field) => (int?)this[field];

    public double? Double64(string field) => (double?)this[field];

    public string? Text(string field) => (string?)this[field];

    public DateTime? Date(string field) => (DateTime?)this[field];

    public GdbShape? Shape(string field) => (GdbShape?)this[field];
}
