using Locatrix.BusinessLogic.Countries.RO.Text;
namespace Locatrix.Tests.Countries.RO.Text;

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
