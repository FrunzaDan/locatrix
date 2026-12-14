using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.Tests.Core.Formats;

public class OdsReaderTests
{
    [Fact]
    public void Reads_text_numbers_and_repeated_cells_and_rows()
    {
        var rows = Read("""
            <table:table-row><table:table-cell office:value-type="string"><text:p>Școala</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2" office:value-type="float" office:value="4.5"><text:p>4,5</text:p></table:table-cell></table:table-row>
            <table:table-row table:number-rows-repeated="2"><table:table-cell office:value-type="string"><text:p>x</text:p></table:table-cell></table:table-row>
            <table:table-row table:number-rows-repeated="5000"><table:table-cell table:number-columns-repeated="9000"/></table:table-row>
            """);

        Assert.Equal(3, rows.Count);
        Assert.Equal(["Școala", "4.5", "4.5"], rows[0]);
        Assert.Equal(["x"], rows[1]);
    }

    [Fact]
    public void A_non_numeric_value_on_a_number_cell_throws_naming_row_and_cell()
    {
        var error = Assert.Throws<OdsFormatException>(() => Read("""
            <table:table-row><table:table-cell office:value-type="string"><text:p>a</text:p></table:table-cell></table:table-row>
            <table:table-row><table:table-cell/><table:table-cell office:value-type="float" office:value="12,x"><text:p>12</text:p></table:table-cell></table:table-row>
            """));

        Assert.Equal(2, error.Row);
        Assert.Equal("B2", error.Cell);
        Assert.Contains("row 2, cell B2", error.Message, StringComparison.Ordinal);
        Assert.IsAssignableFrom<FormatException>(error);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-3")]
    [InlineData("two")]
    public void A_bad_repeat_count_throws(string count)
    {
        var error = Assert.Throws<OdsFormatException>(() => Read(
            $"""<table:table-row><table:table-cell table:number-columns-repeated="{count}" office:value-type="string"><text:p>a</text:p></table:table-cell></table:table-row>"""));

        Assert.Equal("A1", error.Cell);
    }

    [Fact]
    public void A_non_empty_cell_repeated_beyond_the_expansion_limit_throws_instead_of_being_cut_short()
    {
        var error = Assert.Throws<OdsFormatException>(() => Read(
            """<table:table-row><table:table-cell table:number-columns-repeated="2000" office:value-type="string"><text:p>a</text:p></table:table-cell></table:table-row>"""));

        Assert.Contains("repeated 2000 times", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_non_empty_row_repeated_beyond_the_expansion_limit_throws()
    {
        var error = Assert.Throws<OdsFormatException>(() => Read(
            """<table:table-row table:number-rows-repeated="1500"><table:table-cell office:value-type="string"><text:p>a</text:p></table:table-cell></table:table-row>"""));

        Assert.Equal(1, error.Row);
    }

    [Fact]
    public void Cut_off_xml_throws_instead_of_ending_the_table_quietly()
    {
        var path = Write("""<table:table-row><table:table-cell office:value-type="string"><text:p>a</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>unclosed""", close: false);
        try
        {
            var error = Assert.Throws<OdsFormatException>(() => OdsReader.StreamRows(path).ToList());

            Assert.Contains("Malformed or cut-off content.xml after row 1", error.Message, StringComparison.Ordinal);
            Assert.Contains("[file ", error.Message, StringComparison.Ordinal);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void A_zip_without_content_xml_throws_a_format_exception()
    {
        var path = Path.GetTempFileName();
        File.Delete(path);
        try
        {
            using (var zip = ZipFile.Open(path, ZipArchiveMode.Create))
            {
                zip.CreateEntry("mimetype");
            }

            Assert.Throws<OdsFormatException>(() => OdsReader.StreamRows(path).ToList());
        }
        finally
        {
            File.Delete(path);
        }
    }

    private static List<string[]> Read(string tableBody)
    {
        var path = Write(tableBody);
        try
        {
            return [.. OdsReader.StreamRows(path)];
        }
        finally
        {
            File.Delete(path);
        }
    }

    private static string Write(string tableBody, bool close = true)
    {
        var path = Path.GetTempFileName();
        File.Delete(path);
        using var zip = ZipFile.Open(path, ZipArchiveMode.Create);
        using var writer = new StreamWriter(zip.CreateEntry("content.xml").Open(), new UTF8Encoding(false));
        writer.Write("""<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:spreadsheet><table:table table:name="T">""");
        writer.Write(tableBody);
        if (close)
        {
            writer.Write("</table:table></office:spreadsheet></office:body></office:document-content>");
        }

        return path;
    }
}
