using System.Text;
using Locatrix.BusinessLogic.Products.Logos;
using static Locatrix.Tests.Products.Logos.LogoImageTests;

namespace Locatrix.Tests.Products.Logos;

/// <summary>How much of a logo's outline is light on transparency (ADR-0085), on real publishers' files.</summary>
public class LogoLightnessTests
{
    private static double Share(string file)
    {
        var bytes = Fixture(file);
        return LogoLightness.LightShare(bytes, LogoImage.Read(bytes, out _)!);
    }

    [Theory]
    [InlineData("meteoromania-logo-light.png")]
    [InlineData("usgs-logo-light.svg")]
    public void A_logo_for_a_dark_header_is_light_all_round(string file) => Assert.True(Share(file) >= LogoLightness.IconLightShare);

    [Theory]
    [InlineData("stpt-logo.png")] // a yellow mark and the company's name in white (a palette PNG)
    [InlineData("tpfocsani-logo.png")] // a green leaf, a blue slogan and "TRANSPORT PUBLIC FOCȘANI" in white
    public void A_white_name_beside_a_coloured_mark_needs_a_contour(string file) => Assert.True(Share(file) >= LogoLightness.LogoLightShare);

    [Theory]
    [InlineData("cnas-logo.png")]
    [InlineData("ancpi-simbol.svg")]
    [InlineData("anar-icon.jpg")]
    public void A_logo_with_dark_marks_or_its_own_background_does_not(string file) => Assert.True(Share(file) < LogoLightness.LogoLightShare);

    [Theory]
    [InlineData("<svg><path d=\"M0 0h1v1z\"/></svg>", 0)]
    [InlineData("<svg><path fill=\"#fff\" d=\"M0 0h1v1z\"/><path style=\"fill:#FFFFFF\" d=\"M0 0h1v1z\"/></svg>", 1)]
    [InlineData("<svg><path fill=\"#fff\" d=\"M0 0h1v1z\"/><path fill=\"#1d3a8f\" d=\"M0 0h1v1z\"/></svg>", 0.5)]
    [InlineData("<svg><path fill=\"white\" stroke=\"rgb(250, 250, 250)\" d=\"M0 0h1v1z\"/></svg>", 1)]
    [InlineData("<svg><path fill=\"currentColor\" d=\"M0 0h1v1z\"/></svg>", 0)]
    [InlineData("<svg><stop stop-color=\"#fff\"/><path fill=\"#1d3a8f\" stroke-width=\"2\" d=\"M0 0h1v1z\"/></svg>", 0)]
    public void An_svgs_share_is_that_of_the_light_colours_it_names(string svg, double expected) =>
        Assert.Equal(expected, LogoLightness.SvgLightShare(svg));

    [Fact]
    public void An_svg_logo_half_of_whose_fills_are_white_is_not_light()
    {
        var svg = Encoding.UTF8.GetBytes("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20'><path fill='#fff' d='M0 0h1v1z'/><path fill='#193662' d='M0 0h1v1z'/></svg>");
        var info = LogoImage.Read(svg, out _)!;
        Assert.False(LogoLightness.Light(svg, info, icon: false));
    }
}
