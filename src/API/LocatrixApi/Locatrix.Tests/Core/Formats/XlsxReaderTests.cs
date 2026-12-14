using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.Tests.Core.Formats;

public class XlsxReaderTests
{
    [Fact]
    public void Reads_shared_inline_and_numeric_cells_and_keeps_column_positions()
    {
        var xlsx = Workbook("""
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Cod SIRUTA</t></is></c></row>
            <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42.5</v></c><c r="C2"><v>1160</v></c></row>
            """, ["Școala", "Grădinița <b>"]);

        var rows = XlsxReader.ReadFirstSheet(xlsx);

        Assert.Equal(["Școala", "", "Cod SIRUTA"], rows[0]);
        Assert.Equal(["Grădinița <b>", "42.5", "1160"], rows[1]);
    }

    [Theory]
    [InlineData("2")]
    [InlineData("-1")]
    [InlineData("x")]
    public void A_bad_shared_string_index_throws_naming_the_sheet_cell_and_index(string index)
    {
        var xlsx = Workbook($"""
            <row r="1"><c r="A1" t="s"><v>0</v></c></row>
            <row r="7"><c r="A7"><v>1</v></c><c r="B7" t="s"><v>{index}</v></c></row>
            """, ["Școala", "Liceul"]);

        var error = Assert.Throws<XlsxFormatException>(() => XlsxReader.ReadFirstSheet(xlsx));

        Assert.Equal("Retea", error.Sheet);
        Assert.Equal("B7", error.Cell);
        Assert.Equal(index, error.Index);
        Assert.Contains("sheet 'Retea', cell B7", error.Message, StringComparison.Ordinal);
        Assert.IsAssignableFrom<FormatException>(error);
    }

    [Fact]
    public void A_bad_shared_string_index_in_a_cell_without_a_reference_is_named_from_its_row()
    {
        var xlsx = Workbook("""<row r="3"><c t="s"><v>0</v></c><c t="s"><v>9</v></c></row>""", ["Școala"]);
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllBytes(path, xlsx);

            var error = Assert.Throws<XlsxFormatException>(() => XlsxReader.StreamRows(path).ToList());

            Assert.Equal("Retea", error.Sheet);
            Assert.Equal("B3", error.Cell);
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void A_shared_string_cell_with_no_value_is_empty()
    {
        var xlsx = Workbook("""<row r="1"><c r="A1" t="s"/><c r="B1" t="s"><v>0</v></c></row>""", ["Școala"]);

        Assert.Equal(["", "Școala"], XlsxReader.ReadFirstSheet(xlsx)[0]);
    }

    [Theory]
    [InlineData(0, "A")]
    [InlineData(25, "Z")]
    [InlineData(26, "AA")]
    [InlineData(701, "ZZ")]
    [InlineData(702, "AAA")]
    public void Converts_column_indexes_to_names(int index, string expected)
    {
        Assert.Equal(expected, XlsxReader.ColumnName(index));
        Assert.Equal(index, XlsxReader.ColumnIndex(expected + "1"));
    }

    [Theory]
    [InlineData("A1", 0)]
    [InlineData("Z9", 25)]
    [InlineData("AA10", 26)]
    public void Converts_cell_references_to_column_indexes(string reference, int expected) =>
        Assert.Equal(expected, XlsxReader.ColumnIndex(reference));

    /// <summary>A minimal but complete .xlsx package (workbook, relationships, shared strings, one sheet).</summary>
    internal static byte[] Workbook(string sheetRows, string[] sharedStrings)
    {
        const string ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            void Add(string path, string xml)
            {
                using var writer = new StreamWriter(zip.CreateEntry(path).Open(), new UTF8Encoding(false));
                writer.Write(xml);
            }

            Add("xl/workbook.xml", $"""<workbook xmlns="{ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Retea" sheetId="1" r:id="rId1"/></sheets></workbook>""");
            Add("xl/_rels/workbook.xml.rels", """<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/data.xml"/></Relationships>""");
            var items = string.Concat(sharedStrings.Select(s => $"<si><t>{System.Security.SecurityElement.Escape(s)}</t></si>"));
            Add("xl/sharedStrings.xml", $"""<sst xmlns="{ns}">{items}</sst>""");
            Add("xl/worksheets/data.xml", $"""<worksheet xmlns="{ns}"><sheetData>{sheetRows}</sheetData></worksheet>""");
        }

        return buffer.ToArray();
    }
}
