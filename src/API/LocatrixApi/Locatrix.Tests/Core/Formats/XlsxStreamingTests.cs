using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.Tests.Core.Formats;

public class XlsxStreamingTests
{
    [Fact]
    public void Streams_the_same_rows_as_the_document_reader()
    {
        var xlsx = XlsxReaderTests.Workbook("""
            <row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Cod SIRUTA</t></is></c></row>
            <row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>42.5</v></c><c r="C2"><v>1160</v></c></row>
            <row r="3"/>
            """, ["Școala", "Grădinița <b>"]);
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllBytes(path, xlsx);

            Assert.Equal(1, XlsxReader.SheetCount(path));
            Assert.Equal(XlsxReader.ReadFirstSheet(xlsx), XlsxReader.StreamRows(path).ToList());
            Assert.Throws<ArgumentOutOfRangeException>(() => XlsxReader.StreamRows(path, 1).ToList());
        }
        finally
        {
            File.Delete(path);
        }
    }
}
