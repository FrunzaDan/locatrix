using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.Tests.Core.Text;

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
        Assert.False(Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.MdlpaFiles.TryLei(text, out _));
        Assert.Null(Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo.TempoLocalityBuilder.ParseValue(text));
    }
}
