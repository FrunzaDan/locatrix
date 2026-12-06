using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.Tests.Core.Text;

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
