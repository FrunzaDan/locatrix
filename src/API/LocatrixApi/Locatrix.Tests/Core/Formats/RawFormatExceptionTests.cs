using System.IO.Compression;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.Tests.Core.Formats;

public class RawFormatExceptionTests
{
    [Fact]
    public void A_reader_error_names_the_raw_file_the_bytes_came_from_without_the_builder_passing_it_on()
    {
        var dir = Directory.CreateTempSubdirectory();
        try
        {
            var path = Path.Combine(dir.FullName, "wave-x-source", "abc123.bin");
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, Xlsx());
            var raw = new RawFile("https://example.org/retea.xlsx", path, "sha", DateTimeOffset.UtcNow, FromCache: true);

            var error = Assert.Throws<XlsxFormatException>(() => XlsxReader.ReadFirstSheet(raw.ReadAllBytes()));

            Assert.Same(raw, error.File);
            Assert.Contains("[raw file https://example.org/retea.xlsx, cache wave-x-source/abc123.bin]", error.Message, StringComparison.Ordinal);
            Assert.StartsWith(error.Detail, error.Message, StringComparison.Ordinal);
            Assert.IsAssignableFrom<FormatException>(error);
        }
        finally
        {
            dir.Delete(true);
        }
    }

    [Fact]
    public void A_path_reader_finds_the_raw_file_the_store_remembered()
    {
        var path = Path.Combine(Path.GetTempPath(), "wave-x-" + Guid.NewGuid().ToString("N"), "k1.bin");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        try
        {
            File.WriteAllBytes(path, Xlsx());
            RawFile.Remember(new RawFile("https://example.org/path.xlsx", path, "sha", DateTimeOffset.UtcNow, FromCache: false));

            var error = Assert.Throws<XlsxFormatException>(() => XlsxReader.StreamRows(path).ToList());

            Assert.Contains("[raw file https://example.org/path.xlsx, cache ", error.Message, StringComparison.Ordinal);
            Assert.EndsWith("/k1.bin]", error.Message, StringComparison.Ordinal);
        }
        finally
        {
            Directory.Delete(Path.GetDirectoryName(path)!, true);
        }
    }

    [Fact]
    public void Two_files_opened_and_the_second_parsed_first_each_error_names_its_own_file()
    {
        var dir = Directory.CreateTempSubdirectory();
        try
        {
            var first = Raw(dir, "one", "https://example.org/one.xlsx");
            var second = Raw(dir, "two", "https://example.org/two.xlsx");
            var bytes1 = first.ReadAllBytes();
            var bytes2 = second.ReadAllBytes();

            var error2 = Assert.Throws<XlsxFormatException>(() => XlsxReader.ReadFirstSheet(bytes2));
            var error1 = Assert.Throws<XlsxFormatException>(() => XlsxReader.ReadFirstSheet(bytes1));

            Assert.Same(second, error2.File);
            Assert.Contains("https://example.org/two.xlsx", error2.Message, StringComparison.Ordinal);
            Assert.DoesNotContain("one.xlsx", error2.Message, StringComparison.Ordinal);
            Assert.Same(first, error1.File);
            Assert.DoesNotContain("two.xlsx", error1.Message, StringComparison.Ordinal);
        }
        finally
        {
            dir.Delete(true);
        }
    }

    [Fact]
    public void A_copy_of_the_bytes_is_not_the_same_array_so_the_message_names_no_file()
    {
        var dir = Directory.CreateTempSubdirectory();
        try
        {
            var bytes = Raw(dir, "one", "https://example.org/one.xlsx").ReadAllBytes();

            var error = Assert.Throws<XlsxFormatException>(() => XlsxReader.ReadFirstSheet([.. bytes]));

            Assert.Null(error.File);
            Assert.Equal(error.Detail, error.Message);
        }
        finally
        {
            dir.Delete(true);
        }
    }

    [Fact]
    public void Bytes_not_from_a_raw_file_give_the_plain_detail()
    {
        var error = Assert.Throws<CsvFormatException>(() => CsvReader.Parse("a,\"b", ','));

        Assert.DoesNotContain("[raw file", error.Message, StringComparison.Ordinal);
        Assert.Equal(error.Detail, error.Message);
    }

    private static RawFile Raw(DirectoryInfo dir, string key, string url)
    {
        var path = Path.Combine(dir.FullName, "wave-x-source", key + ".bin");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, Xlsx());
        return new RawFile(url, path, "sha", DateTimeOffset.UtcNow, FromCache: true);
    }

    private static byte[] Xlsx()
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            Add(zip, "xl/workbook.xml", """<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Retea" sheetId="1" r:id="rId1"/></sheets></workbook>""");
            Add(zip, "xl/_rels/workbook.xml.rels", """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>""");
            Add(zip, "xl/sharedStrings.xml", """<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>a</t></si></sst>""");
            Add(zip, "xl/worksheets/sheet1.xml", """<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>5</v></c></row></sheetData></worksheet>""");
        }

        return ms.ToArray();
    }

    private static void Add(ZipArchive zip, string name, string content)
    {
        using var writer = new StreamWriter(zip.CreateEntry(name).Open());
        writer.Write(content);
    }
}
