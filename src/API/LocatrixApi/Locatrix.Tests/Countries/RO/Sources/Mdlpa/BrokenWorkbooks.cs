using System.Buffers.Binary;
using System.IO.Compression;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

/// <summary>
/// Workbooks broken the ways a download can break them, each with what the readers throw (found 2026-12-14 on real MDLPA
/// files cut short): a damaged .xls (XlsFormatException), bytes that are no workbook (HeaderException), a cut-off .xlsx zip
/// (InvalidDataException) and a cut-off sheet inside an .xlsx (XmlException).
/// </summary>
internal static class BrokenWorkbooks
{
    public static TheoryData<string> Names => ["damaged-xls", "not-a-workbook", "cut-off-xlsx", "cut-off-sheet"];

    public static byte[] Get(string name) => name switch
    {
        "damaged-xls" => DamagedXls(),
        "not-a-workbook" => "<html><body>Pagina nu a fost găsită</body></html>"u8.ToArray(),
        "cut-off-xlsx" => Xlsx()[..(Xlsx().Length / 2)],
        "cut-off-sheet" => CutOffSheet(),
        _ => throw new ArgumentOutOfRangeException(nameof(name)),
    };

    /// <summary>A real workbook (the SITUR sample) that reads.</summary>
    public static byte[] Xlsx() => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "situr-cazari-sample.xlsx"));

    /// <summary>A compound-document header whose only FAT sector lies past the end of the file (a cut-off .xls).</summary>
    private static byte[] DamagedXls()
    {
        var file = new byte[512];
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
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(76), 5);
        for (var i = 1; i < 109; i++)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(76 + (i * 4)), 0xFFFFFFFF);
        }

        return file;
    }

    /// <summary>The sample workbook with its first sheet's XML cut in half.</summary>
    private static byte[] CutOffSheet()
    {
        using var stream = new MemoryStream();
        stream.Write(Xlsx());
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Update, leaveOpen: true))
        {
            var sheet = zip.Entries.First(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal));
            string text;
            using (var reader = new StreamReader(sheet.Open()))
            {
                text = reader.ReadToEnd();
            }

            var name = sheet.FullName;
            sheet.Delete();
            using var writer = new StreamWriter(zip.CreateEntry(name).Open());
            writer.Write(text[..(text.Length / 2)]);
        }

        return stream.ToArray();
    }
}
