using Locatrix.BusinessLogic.Core.Formats;
namespace Locatrix.Tests.Core.Formats;

public class CsvReaderTests
{
    [Fact]
    public void Parses_quoted_fields_containing_delimiters()
    {
        var rows = CsvReader.Parse("A,B\r\nALBA ,\" 5,320 \", 3.37\n", ',');
        Assert.Equal(2, rows.Count);
        Assert.Equal(["ALBA ", " 5,320 ", " 3.37"], rows[1]);
    }
}
