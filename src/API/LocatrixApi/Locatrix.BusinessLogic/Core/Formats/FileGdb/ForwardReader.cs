using System.Buffers.Binary;

namespace Locatrix.BusinessLogic.Core.Formats.FileGdb;

/// <summary>
/// Little-endian reads from a forward-only stream (a zip entry: inflated on the fly, not seekable), with the position
/// counted so rows can be found by their offsets in ascending order.
/// </summary>
internal sealed class ForwardReader(Stream stream) : IDisposable
{
    private readonly byte[] _scratch = new byte[1 << 16];

    public long Position { get; private set; }

    public void ReadExactly(Span<byte> target)
    {
        stream.ReadExactly(target);
        Position += target.Length;
    }

    public byte[] ReadBytes(int count)
    {
        var bytes = new byte[count];
        ReadExactly(bytes);
        return bytes;
    }

    public byte ReadByte()
    {
        Span<byte> b = stackalloc byte[1];
        ReadExactly(b);
        return b[0];
    }

    public short ReadInt16()
    {
        Span<byte> b = stackalloc byte[2];
        ReadExactly(b);
        return BinaryPrimitives.ReadInt16LittleEndian(b);
    }

    public int ReadInt32()
    {
        Span<byte> b = stackalloc byte[4];
        ReadExactly(b);
        return BinaryPrimitives.ReadInt32LittleEndian(b);
    }

    public uint ReadUInt32()
    {
        Span<byte> b = stackalloc byte[4];
        ReadExactly(b);
        return BinaryPrimitives.ReadUInt32LittleEndian(b);
    }

    public long ReadInt64()
    {
        Span<byte> b = stackalloc byte[8];
        ReadExactly(b);
        return BinaryPrimitives.ReadInt64LittleEndian(b);
    }

    public double ReadDouble()
    {
        Span<byte> b = stackalloc byte[8];
        ReadExactly(b);
        return BinaryPrimitives.ReadDoubleLittleEndian(b);
    }

    public ulong ReadVarUInt()
    {
        ulong value = 0;
        for (var shift = 0; ; shift += 7)
        {
            var b = ReadByte();
            value |= (ulong)(b & 0x7f) << shift;
            if ((b & 0x80) == 0)
            {
                return value;
            }
        }
    }

    /// <summary>Discards bytes up to <paramref name="position"/>; going backwards is a malformed file for this reader.</summary>
    public void SkipTo(long position)
    {
        if (position < Position)
        {
            throw new InvalidDataException($"FileGDB: expected data at byte {position}, already read up to {Position} (overlapping rows).");
        }

        while (Position < position)
        {
            var n = (int)Math.Min(_scratch.Length, position - Position);
            stream.ReadExactly(_scratch, 0, n);
            Position += n;
        }
    }

    public void Dispose() => stream.Dispose();
}
