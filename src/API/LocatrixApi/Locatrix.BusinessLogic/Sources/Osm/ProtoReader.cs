namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// A minimal protocol-buffers reader over one message (protobuf.dev/programming-guides/encoding): varints, zigzag,
/// length-delimited fields and packed repeated fields. Unknown fields are skipped by the caller with <see cref="Skip"/>.
/// </summary>
internal ref struct ProtoReader(ReadOnlySpan<byte> data)
{
    private readonly ReadOnlySpan<byte> data = data;
    private int position;

    public const int Varint = 0;
    public const int Fixed64 = 1;
    public const int LengthDelimited = 2;
    public const int Fixed32 = 5;

    public readonly bool End => position >= data.Length;

    /// <summary>Reads the next field key: returns false at the end of the message.</summary>
    public bool Next(out int field, out int wireType)
    {
        if (End)
        {
            field = 0;
            wireType = 0;
            return false;
        }

        var key = ReadVarint();
        field = (int)(key >> 3);
        wireType = (int)(key & 7);
        if (field == 0)
        {
            throw new InvalidDataException("Protobuf field number 0.");
        }

        return true;
    }

    public ulong ReadVarint()
    {
        ulong result = 0;
        for (var shift = 0; shift < 64; shift += 7)
        {
            if (position >= data.Length)
            {
                throw new InvalidDataException("Truncated protobuf varint.");
            }

            var b = data[position++];
            result |= (ulong)(b & 0x7F) << shift;
            if (b < 0x80)
            {
                return result;
            }
        }

        throw new InvalidDataException("Protobuf varint longer than 10 bytes.");
    }

    public long ReadInt64() => (long)ReadVarint();

    public long ReadSInt64() => Unzigzag(ReadVarint());

    public static long Unzigzag(ulong value) => (long)(value >> 1) ^ -(long)(value & 1);

    public ReadOnlySpan<byte> ReadBytes()
    {
        var length = ReadVarint();
        if (length > (ulong)(data.Length - position))
        {
            throw new InvalidDataException("Truncated protobuf field.");
        }

        var slice = data.Slice(position, (int)length);
        position += (int)length;
        return slice;
    }

    public void Skip(int wireType)
    {
        switch (wireType)
        {
            case Varint:
                ReadVarint();
                break;
            case Fixed64:
                Advance(8);
                break;
            case LengthDelimited:
                ReadBytes();
                break;
            case Fixed32:
                Advance(4);
                break;
            default:
                throw new InvalidDataException($"Unsupported protobuf wire type {wireType}.");
        }
    }

    /// <summary>
    /// Appends a repeated varint field to <paramref name="values"/>: packed (wire type 2), or one unpacked value
    /// (wire type 0), as proto2 readers must accept both. <paramref name="zigzag"/> decodes sint32/sint64.
    /// </summary>
    public void ReadRepeated(int wireType, List<long> values, bool zigzag)
    {
        if (wireType == Varint)
        {
            var v = ReadVarint();
            values.Add(zigzag ? Unzigzag(v) : (long)v);
            return;
        }

        if (wireType != LengthDelimited)
        {
            throw new InvalidDataException($"Repeated varint field with wire type {wireType}.");
        }

        var packed = new ProtoReader(ReadBytes());
        while (!packed.End)
        {
            var v = packed.ReadVarint();
            values.Add(zigzag ? Unzigzag(v) : (long)v);
        }
    }

    private void Advance(int count)
    {
        if (count > data.Length - position)
        {
            throw new InvalidDataException("Truncated protobuf field.");
        }

        position += count;
    }
}
