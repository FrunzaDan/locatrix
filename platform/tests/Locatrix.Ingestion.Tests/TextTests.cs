using Locatrix.Ingestion.Text;

namespace Locatrix.Ingestion.Tests;

public class NameNormalizerTests
{
    [Fact]
    public void Cedilla_and_comma_below_diacritics_produce_the_same_key()
    {
        // SIRUTA uses cedilla (U+015E), ANCPI/HDX use comma-below (U+0218).
        Assert.Equal(NameNormalizer.Key("CARAŞ-SEVERIN"), NameNormalizer.Key("Caraș-Severin"));
        Assert.Equal("CARAS SEVERIN", NameNormalizer.Key("Caraș-Severin"));
    }

    [Theory]
    [InlineData("JUDEŢUL ALBA", "ALBA")]
    [InlineData("MUNICIPIUL BUCUREŞTI", "BUCURESTI")]
    [InlineData("MUN. BUC.", "BUC")]
    [InlineData("  Bistrița-Năsăud ", "BISTRITA NASAUD")]
    public void Key_without_prefix_strips_administrative_prefixes(string input, string expected) =>
        Assert.Equal(expected, NameNormalizer.KeyWithoutPrefix(input));

    [Fact]
    public void Encoding_loss_marker_is_kept_for_wildcard_matching() =>
        Assert.Equal("CARA? SEVERIN", NameNormalizer.Key("CARA?-SEVERIN"));

    [Theory]
    [InlineData("BISTRIŢA-NĂSĂUD", "Bistrița-Năsăud")]
    [InlineData("MUNICIPIUL ALBA IULIA", "Municipiul Alba Iulia")]
    public void Display_name_title_cases_and_fixes_cedillas(string input, string expected) =>
        Assert.Equal(expected, NameNormalizer.ToDisplayName(input));
}

public class RomanianNumberTests
{
    [Theory]
    [InlineData("5.942     ", 5942)]
    [InlineData(" 5,320     ", 5320)]
    [InlineData("1.234.567", 1234567)]
    [InlineData("0", 0)]
    public void Integers_ignore_thousands_separators(string input, long expected)
    {
        Assert.True(RomanianNumber.TryParseInteger(input, out var value));
        Assert.Equal(expected, value);
    }

    [Theory]
    [InlineData("3,90", 3.90)]
    [InlineData(" 3.37     ", 3.37)]
    [InlineData("1.234,5", 1234.5)]
    public void Decimals_support_both_decimal_separators(string input, double expected)
    {
        Assert.True(RomanianNumber.TryParseDecimal(input, out var value));
        Assert.Equal(expected, value, 6);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("n/a")]
    public void Invalid_values_are_rejected(string input) =>
        Assert.False(RomanianNumber.TryParseDecimal(input, out _));
}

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
