using Locatrix.BusinessLogic.Text;

namespace Locatrix.Tests.Text;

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

    [Theory]
    [InlineData("nan")]
    [InlineData("NaN")]
    [InlineData("Infinity")]
    [InlineData("-infinity")]
    public void NaN_and_infinity_are_not_read_as_numbers(string text)
    {
        // double.TryParse accepts these words in any case, whatever the NumberStyles; a pandas export writes "nan".
        Assert.False(RomanianNumber.TryParseDecimal(text, out var value), $"parsed '{text}' as {value}");
    }
}

public class NumbersTests
{
    [Theory]
    [InlineData("12", 12)]
    [InlineData("-3.5", -3.5)]
    [InlineData(" 1e3 ", 1000)]
    [InlineData("0.000", 0)]
    [InlineData("1.7976931348623157E+308", double.MaxValue)]
    public void Finite_numbers_are_read_as_before(string text, double expected)
    {
        Assert.True(Numbers.TryParseFinite(text, out var value));
        Assert.Equal(expected, value);
        Assert.False(Numbers.IsNonFinite(text));
    }

    [Theory]
    [InlineData("nan")]
    [InlineData("NaN")]
    [InlineData("Infinity")]
    [InlineData("-INFINITY")]
    [InlineData("1e400")]
    public void NaN_and_infinity_are_refused_and_recognised(string text)
    {
        Assert.False(Numbers.TryParseFinite(text, out var value), $"parsed '{text}' as {value}");
        Assert.Equal(0, value);
        Assert.True(Numbers.IsNonFinite(text));
    }

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("-")]
    [InlineData("n/a")]
    public void Unreadable_text_is_refused_but_is_not_non_finite(string? text)
    {
        Assert.False(Numbers.TryParseFinite(text, out _));
        Assert.False(Numbers.IsNonFinite(text));
    }

    [Fact]
    public void The_number_styles_still_apply()
    {
        Assert.True(Numbers.TryParseFinite("1,234.5", System.Globalization.NumberStyles.Number, out var value));
        Assert.Equal(1234.5, value);
        Assert.False(Numbers.TryParseFinite("1,234.5", out _));
        Assert.False(Numbers.TryParseFinite("Infinity", System.Globalization.NumberStyles.Number, out _));
    }

    [Theory]
    [InlineData("nan")]
    [InlineData("Infinity")]
    public void Dataset_number_readers_refuse_nan_and_infinity(string text)
    {
        // Two of the Datasets/ readers that used double.TryParse directly: MDLPA's lei amounts and INS TEMPO's values.
        Assert.False(Locatrix.BusinessLogic.Datasets.MdlpaFiles.TryLei(text, out _));
        Assert.Null(Locatrix.BusinessLogic.Datasets.TempoLocalityBuilder.ParseValue(text));
    }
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
