using System.Buffers.Binary;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.Tests.Core.Formats;

public class XlsReaderTests
{
    [Fact]
    public void Reads_a_small_workbook_through_the_strict_reader()
    {
        var sheets = XlsReader.ReadSheets(Compound(Workbook(["Școala", "Liceul"], [(0, 0, 0), (1, 1, 1)])));

        var sheet = Assert.Single(sheets);
        Assert.Equal("Retea", sheet.Name);
        Assert.Equal("Școala", sheet.Rows[0][0]);
        Assert.Equal("Liceul", sheet.Rows[1][1]);
    }

    [Fact]
    public void A_workbook_with_an_excel_95_copy_is_read_from_the_whole_one()
    {
        // AEP's 2009 European election file was saved as "Excel 97-2003 & 5.0/95": its "Book" stream (first in the directory)
        // stops at 16,384 rows, its "Workbook" stream has all 18,318.
        var file = Compound(Workbook(["Școala", "Liceul"], [(0, 0, 0), (1, 1, 1)]), excel95Copy: true);

        var sheet = Assert.Single(XlsReader.ReadSheets(file));

        Assert.Equal("Liceul", sheet.Rows[1][1]);
    }

    [Fact]
    public void A_shared_string_index_outside_the_table_throws_naming_sheet_and_cell()
    {
        var file = Compound(Workbook(["Școala", "Liceul"], [(0, 0, 0), (6, 1, 2)]));

        var error = Assert.Throws<XlsFormatException>(() => XlsReader.ReadSheets(file));

        Assert.Equal("Retea", error.Sheet);
        Assert.Equal("B7", error.Cell);
        Assert.Contains("sheet 'Retea', cell B7", error.Message, StringComparison.Ordinal);
        Assert.Contains("index 2", error.Message, StringComparison.Ordinal);
        Assert.IsAssignableFrom<FormatException>(error);
    }

    [Fact]
    public void A_raw_biff_stream_with_a_bad_index_throws_too()
    {
        var error = Assert.Throws<XlsFormatException>(() => BiffValidator.ValidateStream(Workbook(["a"], [(2, 3, 5)])));

        Assert.Equal("D3", error.Cell);
    }

    [Fact]
    public void A_record_that_runs_past_the_end_of_the_stream_throws_with_its_offset()
    {
        var stream = Workbook(["a"], [(0, 0, 0)]);
        var cut = stream[..^6];

        var error = Assert.Throws<XlsFormatException>(() => BiffValidator.ValidateStream(cut));

        Assert.Contains("Truncated", error.Message, StringComparison.Ordinal);
        Assert.Contains("offset", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_sheet_without_its_closing_record_throws()
    {
        var stream = Workbook(["a"], [(0, 0, 0)]);
        var noEof = stream[..^4];

        var error = Assert.Throws<XlsFormatException>(() => BiffValidator.ValidateStream(noEof));

        Assert.Contains("no closing EOF", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Bytes_that_are_not_a_compound_document_are_left_to_the_reader()
    {
        BiffValidator.Validate([1, 2, 3, 4]);
    }

    [Fact]
    public void A_compound_document_cut_in_the_middle_of_the_workbook_stream_throws()
    {
        var file = Compound(Workbook(["a"], [(0, 0, 0)]));

        Assert.Throws<XlsFormatException>(() => BiffValidator.Validate(file[..2000]));
    }

    [Fact]
    public void The_path_entry_accepts_a_good_workbook_and_a_non_compound_file()
    {
        var good = TempFile(Compound(Workbook(["Școala", "Liceul"], [(0, 0, 0), (1, 1, 1)])));
        var other = TempFile([1, 2, 3, 4]);
        try
        {
            BiffValidator.Validate(good);
            BiffValidator.Validate(other);
        }
        finally
        {
            File.Delete(good);
            File.Delete(other);
        }
    }

    [Fact]
    public void The_path_entry_reports_the_same_defect_as_the_bytes_entry()
    {
        var bytes = Compound(Workbook(["Școala", "Liceul"], [(0, 0, 0), (6, 1, 2)]));
        var path = TempFile(bytes);
        try
        {
            var fromBytes = Assert.Throws<XlsFormatException>(() => BiffValidator.Validate(bytes));
            var fromPath = Assert.Throws<XlsFormatException>(() => BiffValidator.Validate(path));

            Assert.Equal(fromBytes.Sheet, fromPath.Sheet);
            Assert.Equal(fromBytes.Cell, fromPath.Cell);
            Assert.Equal(fromBytes.Detail, fromPath.Detail);
            Assert.Equal("B7", fromPath.Cell);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void The_path_entry_throws_for_a_truncated_file()
    {
        var path = TempFile(Compound(Workbook(["a"], [(0, 0, 0)]))[..2000]);
        try
        {
            Assert.Throws<XlsFormatException>(() => BiffValidator.Validate(path));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void The_path_entry_throws_for_a_workbook_stream_cut_inside_a_record()
    {
        var stream = Workbook(["a"], [(0, 0, 0)]);
        var path = TempFile(Compound(stream[..^6]));
        try
        {
            // The compound document is padded to a whole stream, so the cut shows as a record running past the (zero-padded) end or a missing EOF.
            Assert.Throws<XlsFormatException>(() => BiffValidator.Validate(path));
        }
        finally
        {
            File.Delete(path);
        }
    }

    private static string TempFile(byte[] bytes)
    {
        var path = Path.Combine(Path.GetTempPath(), $"xls-{Guid.NewGuid():N}.xls");
        File.WriteAllBytes(path, bytes);
        return path;
    }

    private static byte[] Record(ushort id, params byte[] body)
    {
        var bytes = new byte[4 + body.Length];
        BinaryPrimitives.WriteUInt16LittleEndian(bytes, id);
        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(2), (ushort)body.Length);
        body.CopyTo(bytes, 4);
        return bytes;
    }

    private static byte[] Bof(ushort type) =>
        Record(0x0809, [0x00, 0x06, .. BitConverter.GetBytes(type), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    /// <summary>A one-sheet "Retea" BIFF8 workbook stream: shared strings, then LABELSST cells (row, column, shared-string index).</summary>
    private static byte[] Workbook(string[] strings, (int Row, int Column, uint Index)[] cells)
    {
        var sst = new List<byte>();
        sst.AddRange(BitConverter.GetBytes((uint)strings.Length));
        sst.AddRange(BitConverter.GetBytes((uint)strings.Length));
        foreach (var text in strings)
        {
            var chars = Encoding.UTF8.GetBytes(text).Length == text.Length ? 0 : 1;
            sst.AddRange(BitConverter.GetBytes((ushort)text.Length));
            sst.Add((byte)chars);
            sst.AddRange(chars == 0 ? Encoding.Latin1.GetBytes(text) : Encoding.Unicode.GetBytes(text));
        }

        var globalsStart = Bof(0x0005).Length;
        var sstRecord = Record(0x00FC, [.. sst]);
        var boundLength = Record(0x0085, new byte[8 + 5]).Length;
        var eof = Record(0x000A);
        var sheetOffset = (uint)(globalsStart + sstRecord.Length + boundLength + eof.Length);

        var stream = new List<byte>();
        stream.AddRange(Bof(0x0005));
        stream.AddRange(sstRecord);
        stream.AddRange(Record(0x0085, [.. BitConverter.GetBytes(sheetOffset), 0, 0, 5, 0, .. "Retea"u8.ToArray()]));
        stream.AddRange(eof);
        stream.AddRange(Bof(0x0010));
        var maxRow = cells.Max(c => c.Row) + 1;
        var maxColumn = cells.Max(c => c.Column) + 1;
        stream.AddRange(Record(0x0200, [.. BitConverter.GetBytes(0u), .. BitConverter.GetBytes((uint)maxRow), .. BitConverter.GetBytes((ushort)0), .. BitConverter.GetBytes((ushort)maxColumn), 0, 0]));
        foreach (var (row, column, index) in cells)
        {
            stream.AddRange(Record(0x00FD, [.. BitConverter.GetBytes((ushort)row), .. BitConverter.GetBytes((ushort)column), 0, 0, .. BitConverter.GetBytes(index)]));
        }

        stream.AddRange(eof);
        return [.. stream];
    }

    /// <summary>The stream inside a minimal OLE2 compound document (512-byte sectors: FAT, directory, stream padded to 4096 so it is not a mini stream).</summary>
    private static byte[] Compound(byte[] stream, bool excel95Copy = false)
    {
        const int sector = 512;
        var length = Math.Max(4096, (stream.Length + sector - 1) / sector * sector);
        var streamSectors = length / sector;
        var file = new byte[sector * (3 + streamSectors)];
        byte[] signature = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
        signature.CopyTo(file, 0);
        BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(24), 0x003E);
        BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(26), 3);
        BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(28), 0xFFFE);
        BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(30), 9);
        BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(32), 6);
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(44), 1);
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(48), 1);
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(56), 4096);
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(60), 0xFFFFFFFE);
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(68), 0xFFFFFFFE);
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(76), 0);
        for (var i = 1; i < 109; i++)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(76 + (i * 4)), 0xFFFFFFFF);
        }

        // FAT (sector 0): itself, the directory, the stream chain.
        var fat = file.AsSpan(sector, sector);
        for (var i = 0; i < sector / 4; i++)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(fat[(i * 4)..], 0xFFFFFFFF);
        }

        BinaryPrimitives.WriteUInt32LittleEndian(fat, 0xFFFFFFFD);
        BinaryPrimitives.WriteUInt32LittleEndian(fat[4..], 0xFFFFFFFE);
        for (var i = 0; i < streamSectors; i++)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(fat[((2 + i) * 4)..], i == streamSectors - 1 ? 0xFFFFFFFE : (uint)(3 + i));
        }

        // Directory (sector 1): the root and the "Workbook" stream starting at sector 2.
        var directory = file.AsSpan(sector * 2, sector);
        Entry(directory, "Root Entry", 5, 0xFFFFFFFE, 0);
        // An Excel 95 copy comes first and is empty here, so a reader that takes it finds no rows.
        var workbook = directory[(excel95Copy ? 256 : 128)..];
        Entry(workbook, "Workbook", 2, 2, (uint)length);
        if (excel95Copy)
        {
            Entry(directory[128..], "Book", 2, 0xFFFFFFFE, 0);
        }

        stream.CopyTo(file, sector * 3);
        return file;
    }

    private static void Entry(Span<byte> at, string name, byte kind, uint start, uint size)
    {
        Encoding.Unicode.GetBytes(name).CopyTo(at);
        BinaryPrimitives.WriteUInt16LittleEndian(at[64..], (ushort)((name.Length + 1) * 2));
        at[66] = kind;
        BinaryPrimitives.WriteUInt32LittleEndian(at[116..], start);
        BinaryPrimitives.WriteUInt32LittleEndian(at[120..], size);
    }
}
