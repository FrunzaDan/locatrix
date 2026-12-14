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

    [Fact]
    public void Reads_doubled_quotes_quoted_line_breaks_and_an_empty_last_field()
    {
        var rows = CsvReader.Parse("name;note;x\n\"Școala \"\"Mihai\"\"\";\"line one\r\nline two\";\nlast;;\n", ';');

        Assert.Equal(3, rows.Count);
        Assert.Equal(["Școala \"Mihai\"", "line one\r\nline two", ""], rows[1]);
        Assert.Equal(["last", "", ""], rows[2]);
    }

    [Theory]
    [InlineData("a,b\n1,2", 2)]
    [InlineData("a,b\n1,2\n", 2)]
    [InlineData("a,b\r\n1,2\r\n", 2)]
    [InlineData("a,b\n1,\"\"", 2)]
    public void A_trailing_newline_or_none_gives_the_same_records(string content, int expected)
    {
        var rows = CsvReader.Parse(content, ',');

        Assert.Equal(expected, rows.Count);
        Assert.Equal("1", rows[1][0]);
    }

    [Fact]
    public void An_unclosed_quote_throws_naming_where_it_opened()
    {
        const string content = "a,b\n1,2\n3,\"never closed\n4,5\n";

        var error = Assert.Throws<CsvFormatException>(() => CsvReader.Parse(content, ','));

        Assert.Equal(3, error.Record);
        Assert.Equal(3, error.Line);
        Assert.Equal(content.IndexOf('"', StringComparison.Ordinal), error.Offset);
        Assert.Contains("record 3", error.Message, StringComparison.Ordinal);
        Assert.Contains("character offset 10", error.Message, StringComparison.Ordinal);
        Assert.IsAssignableFrom<FormatException>(error);
    }

    [Fact]
    public void The_line_of_an_unclosed_quote_counts_line_breaks_inside_earlier_quoted_fields()
    {
        const string content = "a,b\r\n\"x\r\ny\",1\r\n2,\"open";

        var error = Assert.Throws<CsvFormatException>(() => CsvReader.Parse(content, ','));

        Assert.Equal(3, error.Record);
        Assert.Equal(4, error.Line);
        Assert.Equal(content.LastIndexOf('"'), error.Offset);
    }

    [Fact]
    public void Streaming_yields_the_good_records_then_throws_on_an_unclosed_quote()
    {
        var seen = new List<string[]>();

        var error = Assert.Throws<CsvFormatException>(() =>
        {
            foreach (var record in CsvReader.Stream(new StringReader("a\tb\n1\t\"2\n"), '\t'))
            {
                seen.Add(record.Fields);
            }
        });

        Assert.Equal([["a", "b"]], seen);
        Assert.Equal(2, error.Record);
        Assert.Equal(6, error.Offset);
    }

    [Fact]
    public void Streaming_marks_quoted_fields()
    {
        var record = Assert.Single(CsvReader.Stream(new StringReader("\"1\",2,\"\""), ','));

        Assert.Equal(["1", "2", ""], record.Fields);
        Assert.Equal([true, false, true], record.Quoted);
    }
}
