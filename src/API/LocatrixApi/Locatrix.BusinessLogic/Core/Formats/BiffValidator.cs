using System.Buffers.Binary;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Checks the defects of a legacy .xls (BIFF8) workbook that ExcelDataReader reads on without a word: a shared-string
/// cell (LABELSST) whose index is outside the shared-string table, a record that claims more bytes than the workbook
/// stream has, and a workbook or sheet that ends without its EOF record. Walks the records of the "Workbook" (or "Book")
/// stream once; it reads no cell values. Only a defect it can prove throws a <see cref="XlsFormatException"/>: a file that
/// is not a compound document, or has no such stream, is left to the reader.
/// </summary>
public static class BiffValidator
{
    private const ushort Bof = 0x0809;
    private const ushort Eof = 0x000A;
    private const ushort BoundSheet = 0x0085;
    private const ushort Sst = 0x00FC;
    private const ushort LabelSst = 0x00FD;

    /// <exception cref="XlsFormatException">The workbook has one of the defects above.</exception>
    public static void Validate(byte[] workbook)
    {
        ArgumentNullException.ThrowIfNull(workbook);
        using var source = new MemoryStream(workbook, writable: false);
        Validate(source, workbook);
    }

    /// <summary>
    /// The same checks on a file on disk, read sector by sector: memory stays bounded (the FAT, a 64 KB buffer) however
    /// large the workbook. A failure names the raw file through <see cref="RawFile.Find"/>.
    /// </summary>
    /// <exception cref="XlsFormatException">The workbook has one of the defects above.</exception>
    public static void Validate(string path)
    {
        ArgumentNullException.ThrowIfNull(path);
        using var file = File.OpenRead(path);
        Validate(file, path);
    }

    private static void Validate(Stream file, object origin)
    {
        Stream? stream;
        try
        {
            stream = CompoundFile.OpenWorkbookStream(file);
        }
        catch (InvalidDataException ex)
        {
            throw new XlsFormatException(null, null, ex.Message, origin);
        }

        using (stream)
        {
            if (stream is not null)
            {
                Walk(new BufferedStream(stream, 64 * 1024), stream.Length, origin);
            }
        }
    }

    /// <summary>The records of a BIFF workbook stream (not the compound document around it).</summary>
    public static void ValidateStream(byte[] stream, object? origin = null)
    {
        ArgumentNullException.ThrowIfNull(stream);
        using var source = new MemoryStream(stream, writable: false);
        Walk(source, stream.Length, origin);
    }

    private static void Walk(Stream stream, long streamLength, object? origin)
    {
        var sheetAt = new Dictionary<long, string?>();
        var sharedCount = 0L;
        string? sheet = null;
        var depth = 0;
        var position = 0L;
        var header = new byte[4];
        var buffer = new byte[ushort.MaxValue];
        while (position + 4 <= streamLength)
        {
            stream.ReadExactly(header);
            var id = BinaryPrimitives.ReadUInt16LittleEndian(header);
            var length = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(2));
            var after = position + 4;
            if (after + length > streamLength)
            {
                throw new XlsFormatException(sheet, null,
                    $"Truncated .xls: record 0x{id:X4} at offset {position} claims {length} byte(s) but the workbook stream ends {streamLength - after} byte(s) after its header", origin);
            }

            stream.ReadExactly(buffer.AsSpan(0, length));
            var data = buffer.AsSpan(0, length);
            switch (id)
            {
                case Bof:
                    depth++;
                    sheet = sheetAt.GetValueOrDefault(position, sheet);
                    break;
                case Eof:
                    depth--;
                    break;
                case BoundSheet when length >= 8:
                    sheetAt[BinaryPrimitives.ReadUInt32LittleEndian(data)] = SheetName(data);
                    break;
                case Sst when length >= 8:
                    sharedCount = BinaryPrimitives.ReadUInt32LittleEndian(data[4..]);
                    break;
                case LabelSst when length >= 10:
                    var row = BinaryPrimitives.ReadUInt16LittleEndian(data);
                    var column = BinaryPrimitives.ReadUInt16LittleEndian(data[2..]);
                    var index = BinaryPrimitives.ReadUInt32LittleEndian(data[6..]);
                    if (index >= sharedCount)
                    {
                        throw new XlsFormatException(sheet, XlsxReader.ColumnName(column) + (row + 1).ToString(System.Globalization.CultureInfo.InvariantCulture),
                            $"Bad shared-string index {index} (the workbook has {sharedCount} shared string(s))", origin);
                    }

                    break;
            }

            position = after + length;
        }

        if (depth != 0)
        {
            throw new XlsFormatException(sheet, null, $"Truncated .xls: the workbook stream ends inside a sheet or the workbook (no closing EOF record, {depth} still open)", origin);
        }
    }

    private static string SheetName(ReadOnlySpan<byte> data)
    {
        // BOUNDSHEET: offset (4), visibility (1), type (1), name length (1), flags (1: bit 0 = UTF-16), name.
        var characters = data[6];
        var wide = (data[7] & 1) == 1;
        var size = Math.Min(wide ? characters * 2 : characters, data.Length - 8);
        var name = data.Slice(8, size);
        return wide ? Encoding.Unicode.GetString(name) : Encoding.Latin1.GetString(name);
    }
}
