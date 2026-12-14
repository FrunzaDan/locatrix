using System.Text;
using Locatrix.BusinessLogic.Products.Logos;
using static Locatrix.Tests.Products.Logos.LogoImageTests;

namespace Locatrix.Tests.Products.Logos;

/// <summary>The icons and logos a page names (ADR-0085), on real publishers' pages (trimmed).</summary>
public class LogoPageTests
{
    private static IReadOnlyList<LogoCandidate> Find(string file, string page) =>
        LogoPage.Find(Encoding.UTF8.GetString(Fixture(file)), new Uri(page));

    [Fact]
    public void A_lazy_loaders_image_wins_over_the_placeholder_in_src()
    {
        // CNAS's theme leaves a stock photo in src until its script swaps in data-orig-src, the logo.
        var logos = Find("cnas-home-head.html", "https://cnas.ro/").Where(c => c.Kind == LogoKind.Logo).ToList();
        Assert.Equal("https://cnas.ro/wp-content/uploads/2021/07/logo_site_300.png", logos[0].Url);
        Assert.DoesNotContain(logos, c => c.Url.EndsWith("service-portfolio-5.jpg", StringComparison.Ordinal));
    }

    [Fact]
    public void An_image_named_twice_keeps_its_better_rank()
    {
        var logos = Find("cnas-home-head.html", "https://cnas.ro/").Where(c => c.Kind == LogoKind.Logo).ToList();
        var logo = Assert.Single(logos, c => c.Url.EndsWith("logo_site_300.png", StringComparison.Ordinal));
        Assert.StartsWith("img", logo.Where, StringComparison.Ordinal);
    }

    [Fact]
    public void The_sites_own_mark_comes_before_its_partners()
    {
        // ANOFM's header shows the EU's, the government's and the structural funds' marks before its own.
        var logos = Find("anofm-home-head.html", "https://www.anofm.ro/").Where(c => c.Kind == LogoKind.Logo).ToList();
        Assert.Equal("https://www.anofm.ro/wp-content/themes/anofm/assets/images/logo.png", logos[0].Url);
        Assert.True(logos.Single(c => c.Url.EndsWith("logo-ue.png", StringComparison.Ordinal)).Rank >= 100);
    }

    [Fact]
    public void Declared_icons_come_largest_first_and_the_sites_guesses_last()
    {
        var icons = Find("prezenta-roaep-home.html", "https://prezenta.roaep.ro/").Where(c => c.Kind == LogoKind.Icon).ToList();
        Assert.Equal("https://prezenta.roaep.ro/referendum08112026/favicon/apple-touch-icon.png", icons[0].Url);
        Assert.Equal(180, icons[0].Size);
        Assert.Equal(["the site's /apple-touch-icon.png", LogoPage.GuessedFavicon], icons.TakeLast(2).Select(c => c.Where));
        // A monochrome Safari mask and an image prefetched for later are not icons.
        Assert.DoesNotContain(icons, c => c.Url.EndsWith(".svg", StringComparison.Ordinal));
        Assert.DoesNotContain(Find("prezenta-roaep-home.html", "https://prezenta.roaep.ro/"), c => c.Url.Contains("sts-logo", StringComparison.Ordinal));
    }

    [Fact]
    public void Structured_data_and_meta_logos_are_read_and_placeholders_skipped()
    {
        const string html = """
            <html><head><base href="https://example.org/ro/">
            <meta property="og:logo" content="img/mark.svg">
            <meta property="og:image" content="/media/cover-photo.jpg">
            <script type="application/ld+json">{"@type":"Organization","logo":{"@type":"ImageObject","url":"https:\/\/example.org\/logo.png"}}</script>
            <script type="application/ld+json">{"@type":"WebSite","logo":"https://example.org/theme/img-placeholder.jpg"}</script>
            </head><body><div class="site-logo"><a href="/"><img src="data:image/gif;base64,R0lG" data-src="/brand.png"></a></div></body></html>
            """;
        var logos = LogoPage.Find(html, new Uri("https://example.org/ro/")).Where(c => c.Kind == LogoKind.Logo).Select(c => c.Url).ToList();
        Assert.Equal(["https://example.org/ro/img/mark.svg", "https://example.org/logo.png", "https://example.org/brand.png"], logos);
    }

    [Fact]
    public void A_short_site_name_counts_only_as_a_word_of_its_own()
    {
        // "mai" inside "email" does not name the site; "MAI" (case ignored) between non-letters does.
        const string html = """
            <html><body>
            <img class="logo" src="/img/email.png" alt="email">
            <img class="logo" src="/img/sigla-MAI_2024.png" alt="sigla">
            </body></html>
            """;
        var logos = LogoPage.Find(html, new Uri("https://www.mai.gov.ro/")).Where(c => c.Kind == LogoKind.Logo).ToList();
        Assert.Equal("https://www.mai.gov.ro/img/sigla-MAI_2024.png", logos[0].Url);
        Assert.Equal(3, logos[0].Rank);
        Assert.Equal(10, logos.Single(c => c.Url.EndsWith("email.png", StringComparison.Ordinal)).Rank);
    }

    [Theory]
    [InlineData("https://dgpci.mai.gov.ro/", new[] { "dgpci", "mai" })]
    [InlineData("https://www.anofm.ro/", new[] { "anofm" })]
    [InlineData("https://se.situr.gov.ro/OpenData", new[] { "se", "situr" })]
    public void A_sites_names_are_the_words_of_its_host(string page, string[] expected) =>
        Assert.Equal(expected, LogoPage.SiteNames(new Uri(page)));

    [Theory]
    [InlineData("<img src=\"a.png\" alt='x y' class=logo>", "class", "logo")]
    [InlineData("<img data-orig-src=\"a.png\" src=\"b.png\">", "src", "b.png")]
    [InlineData("<img alt src=\"b.png\">", "alt", null)]
    public void An_attribute_is_read_by_its_whole_name(string tag, string name, string? expected) =>
        Assert.Equal(expected, LogoPage.Attr(tag, name));
}
