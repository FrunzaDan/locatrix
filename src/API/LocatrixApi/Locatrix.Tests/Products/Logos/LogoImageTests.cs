using System.Text;
using Locatrix.BusinessLogic.Products.Logos;

namespace Locatrix.Tests.Products.Logos;

/// <summary>Reading downloaded files as images by their bytes (ADR-0085), on real publishers' files.</summary>
public class LogoImageTests
{
    internal static byte[] Fixture(string name) => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "logos", name));

    [Theory]
    [InlineData("cnas-logo.png", "png", 300, 187)]
    [InlineData("anar-icon.jpg", "jpg", 192, 192)]
    [InlineData("anaf-favicon.ico", "ico", 16, 16)]
    [InlineData("tusm-logo.webp", "webp", 43, 46)]
    public void A_raster_image_is_read_with_its_size(string file, string extension, int width, int height)
    {
        var info = LogoImage.Read(Fixture(file), out var problem);
        Assert.Null(problem);
        Assert.Equal(new LogoImageInfo(extension, width, height), info);
    }

    [Fact]
    public void An_svg_is_scalable_with_the_proportions_of_its_view_box()
    {
        var info = LogoImage.Read(Fixture("ancpi-simbol.svg"), out _);
        Assert.NotNull(info);
        Assert.True(info.Scalable);
        Assert.Equal("SVG", info.Describe());
    }

    [Fact]
    public void A_page_answering_for_a_missing_icon_is_refused()
    {
        Assert.Null(LogoImage.Read(Fixture("prezenta-roaep-home.html"), out var problem));
        Assert.Contains("not an image", problem, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>", "<script")]
    [InlineData("<svg xmlns=\"http://www.w3.org/2000/svg\"><rect onload=\"x()\"/></svg>", "onload")]
    [InlineData("<svg xmlns=\"http://www.w3.org/2000/svg\"><image href=\"https://elsewhere.example/a.png\"/></svg>", "href")]
    [InlineData("<svg xmlns=\"http://www.w3.org/2000/svg\"><foreignObject/></svg>", "foreignObject")]
    public void An_svg_with_active_or_outside_content_is_refused(string svg, string named)
    {
        Assert.Null(LogoImage.Read(Encoding.UTF8.GetBytes(svg), out var problem));
        Assert.Contains(named, problem, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void A_tracking_pixel_is_too_small()
    {
        // The 1 × 1 transparent GIF of web counters and lazy loaders.
        var gif = Convert.FromBase64String("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7");
        Assert.Null(LogoImage.Read(gif, out var problem));
        Assert.Contains("smaller than 16", problem, StringComparison.Ordinal);
    }
}
