using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace Locatrix.BusinessLogic.Products.Logos;

/// <summary>A square icon (favicon, touch icon) or a logo (the publisher's mark as its pages show it).</summary>
public enum LogoKind
{
    Icon,
    Logo,
}

/// <summary>An image a page points to as its icon or logo, best first within its kind (<see cref="Rank"/>).</summary>
/// <param name="Size">The side the page declares (<c>sizes</c>; 1000 for an SVG or "any"; 0 when not said).</param>
/// <param name="Where">What on the page pointed to it, for the build report (e.g. "link rel=icon sizes=32x32").</param>
/// <param name="Rank">Lower is better: the order the candidates of a kind are tried in.</param>
public sealed record LogoCandidate(string Url, LogoKind Kind, int Size, string Where, int Rank);

/// <summary>
/// The icons and logos a web page names (ADR-0085), read from its HTML without running it: <c>&lt;link rel=icon&gt;</c>,
/// <c>apple-touch-icon</c> and <c>msapplication-TileImage</c> (icons; the site's <c>/favicon.ico</c> and
/// <c>/apple-touch-icon.png</c> last, as browsers guess them); a schema.org <c>logo</c> in JSON-LD,
/// <c>og:logo</c> or <c>itemprop=logo</c>, then <c>&lt;img&gt;</c> elements whose address, text, class or id, or the
/// class or id of the element just around them, says logo, brand, sigla (Romanian) or emblem, in page order (a lazy
/// loader's <c>data-orig-src</c>, <c>data-lazy-src</c> or <c>data-src</c> before <c>src</c>), and an <c>og:image</c>
/// whose address says logo (logos). Among the images, one whose address or text names the site (a word of its host)
/// comes first and partners' and funders' marks (EU, government, programmes) last. Relative addresses are read against <c>&lt;base href&gt;</c> or the page's address;
/// <c>data:</c> images and files named as placeholders are skipped; an image named twice keeps its better rank.
/// </summary>
public static partial class LogoPage
{
    /// <summary>At most this many <c>&lt;img&gt;</c> logos per page: the header's come first.</summary>
    public const int MaxImageLogos = 8;

    /// <summary>The <see cref="LogoCandidate.Where"/> of the guessed <c>/favicon.ico</c>.</summary>
    public const string GuessedFavicon = "the site's /favicon.ico";

    private static readonly string[] OwnAttributes = ["src", "data-src", "data-orig-src", "data-lazy-src", "alt", "class", "id", "title"];

    private static readonly string[] TextAttributes = ["alt", "title", "class", "id"];

    private static readonly string[] LazySources = ["data-orig-src", "data-lazy-src", "data-src", "src"];

    public static IReadOnlyList<LogoCandidate> Find(string html, Uri page)
    {
        ArgumentNullException.ThrowIfNull(html);
        ArgumentNullException.ThrowIfNull(page);
        var found = new List<LogoCandidate>();
        var baseUri = BaseHref().Match(html) is { Success: true } b && Resolve(page, Attr(b.Value, "href")) is { } based ? based : page;

        foreach (Match tag in LinkTag().Matches(html))
        {
            var rel = (Attr(tag.Value, "rel") ?? "").ToLowerInvariant().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var touch = rel.Any(r => r.StartsWith("apple-touch-icon", StringComparison.Ordinal));
            if ((!rel.Contains("icon") && !touch && !rel.Contains("fluid-icon")) || Resolve(baseUri, Attr(tag.Value, "href")) is not { } url)
            {
                continue;
            }

            var size = DeclaredSize(Attr(tag.Value, "sizes"), Attr(tag.Value, "type"), url) ?? (touch ? 180 : 0);
            found.Add(new(url.AbsoluteUri, LogoKind.Icon, size, $"link rel={string.Join(' ', rel)}{SizesText(tag.Value)}", IconRank(size, 0)));
        }

        foreach (Match tag in MetaTag().Matches(html))
        {
            var key = (Attr(tag.Value, "property") ?? Attr(tag.Value, "name") ?? Attr(tag.Value, "itemprop") ?? "").ToLowerInvariant();
            if (Resolve(baseUri, Attr(tag.Value, "content")) is not { } url)
            {
                continue;
            }

            if (key == "msapplication-tileimage")
            {
                found.Add(new(url.AbsoluteUri, LogoKind.Icon, 144, "meta msapplication-TileImage", IconRank(144, 1)));
            }
            else if (key is "og:logo" or "logo")
            {
                found.Add(new(url.AbsoluteUri, LogoKind.Logo, 0, $"meta {key}", 0));
            }
            else if (key == "og:image" && SaysLogo(url.AbsolutePath))
            {
                found.Add(new(url.AbsoluteUri, LogoKind.Logo, 0, "meta og:image", 300));
            }
        }

        foreach (Match script in JsonLd().Matches(html))
        {
            foreach (Match logo in JsonLdLogo().Matches(script.Groups["json"].Value))
            {
                var value = logo.Groups["direct"].Success ? logo.Groups["direct"].Value : logo.Groups["nested"].Value;
                if (Resolve(baseUri, value.Replace("\\/", "/", StringComparison.Ordinal)) is { } url)
                {
                    found.Add(new(url.AbsoluteUri, LogoKind.Logo, 0, "JSON-LD logo", 1));
                }
            }
        }

        var images = 0;
        var names = SiteNames(page);
        foreach (Match tag in ImgTag().Matches(html))
        {
            if (images >= MaxImageLogos)
            {
                break;
            }

            var around = html[Math.Max(0, tag.Index - 240)..tag.Index];
            var own = string.Join(' ', OwnAttributes.Select(a => Attr(tag.Value, a) ?? ""));
            // A lazy loader's attribute holds what the page ends up showing; src may hold a placeholder or another image.
            var src = LazySources.Select(a => Attr(tag.Value, a)).FirstOrDefault(v => !string.IsNullOrWhiteSpace(v) && !v.StartsWith("data:", StringComparison.OrdinalIgnoreCase));
            if ((!SaysLogo(own) && !WrapperSaysLogo().IsMatch(around)) || Resolve(baseUri, src) is not { } url)
            {
                continue;
            }

            // The site's own mark first (its name in the image's address or text), partners' and funders' marks last.
            // Only the file's name and the element's own words: a theme folder is often named after the site.
            var text = string.Join(' ', TextAttributes.Select(a => Attr(tag.Value, a) ?? "").Append(url.Segments[^1]));
            var rank = Partner().IsMatch(text) ? 100 : names.Any(n => NamesSite(text, n)) ? 2 : 10;
            found.Add(new(url.AbsoluteUri, LogoKind.Logo, 0, $"img{(SaysLogo(own) ? "" : " in a logo element")} #{images + 1}", rank + images));
            images++;
        }

        var root = new Uri(page.GetLeftPart(UriPartial.Authority) + "/");
        found.Add(new(new Uri(root, "apple-touch-icon.png").AbsoluteUri, LogoKind.Icon, 180, "the site's /apple-touch-icon.png", 900));
        found.Add(new(new Uri(root, "favicon.ico").AbsoluteUri, LogoKind.Icon, 16, GuessedFavicon, 901));
        return [.. found.Where(c => !Placeholder().IsMatch(new Uri(c.Url).AbsolutePath)).OrderBy(c => c.Kind).ThenBy(c => c.Rank).DistinctBy(c => (c.Url, c.Kind))];
    }

    /// <summary>The words of a site's host that may name it ("anofm" of www.anofm.ro; "dgpci" and "mai" of dgpci.mai.gov.ro).</summary>
    public static IReadOnlyList<string> SiteNames(Uri page)
    {
        ArgumentNullException.ThrowIfNull(page);
        var labels = page.Host.ToLowerInvariant().Split('.');
        return [.. labels.Take(labels.Length - 1).Where(l => l.Length >= 2 && l is not ("www" or "gov" or "com" or "org" or "net" or "co"))];
    }

    /// <summary>A long name anywhere in the text; a short one (2–3 letters) only as a word of its own.</summary>
    private static bool NamesSite(string text, string name) =>
        name.Length >= 4 ? text.Contains(name, StringComparison.OrdinalIgnoreCase) : NamesWord(text, name);

    /// <summary>
    /// Whether <paramref name="name"/> occurs (case ignored) with no Latin letter right before or after it. A plain
    /// search, not a regex: the check needs lookarounds, which only the backtracking engine has, and its match timeout
    /// measures wall time and fired on a CPU-starved machine (parallel builds).
    /// </summary>
    private static bool NamesWord(string text, string name)
    {
        for (var at = text.IndexOf(name, StringComparison.OrdinalIgnoreCase); at >= 0;
             at = text.IndexOf(name, at + 1, StringComparison.OrdinalIgnoreCase))
        {
            var end = at + name.Length;
            if ((at == 0 || !char.IsAsciiLetter(text[at - 1])) && (end == text.Length || !char.IsAsciiLetter(text[end])))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>Icons: an SVG or the largest declared size first, up to 512 px (a larger one is a splash image); unknown sizes after.</summary>
    private static int IconRank(int size, int tie) => size switch
    {
        >= 1000 => 0,
        > 512 => 600,
        >= 16 => 2 + ((512 - size) / 2) + tie,
        _ => 500 + tie,
    };

    private static int? DeclaredSize(string? sizes, string? type, Uri url)
    {
        if (string.Equals(type, "image/svg+xml", StringComparison.OrdinalIgnoreCase) || url.AbsolutePath.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)
            || string.Equals(sizes?.Trim(), "any", StringComparison.OrdinalIgnoreCase))
        {
            return 1000;
        }

        var best = SizeToken().Matches(sizes ?? "")
            .Select(m => int.TryParse(m.Groups[1].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var size) ? size : 0)
            .DefaultIfEmpty(0).Max();
        return best > 0 ? best : null;
    }

    private static string SizesText(string tag) => Attr(tag, "sizes") is { } s ? $" sizes={s}" : "";

    private static bool SaysLogo(string text) => LogoWord().IsMatch(text);

    private static Uri? Resolve(Uri baseUri, string? href)
    {
        if (string.IsNullOrWhiteSpace(href))
        {
            return null;
        }

        var value = WebUtility.HtmlDecode(href.Trim());
        if (value.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || value.StartsWith("javascript:", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return Uri.TryCreate(baseUri, value, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp) ? uri : null;
    }

    /// <summary>An attribute's value in one tag (quoted with " or ', or bare), or null.</summary>
    public static string? Attr(string tag, string name)
    {
        ArgumentNullException.ThrowIfNull(tag);
        foreach (Match m in Attribute().Matches(tag))
        {
            if (string.Equals(m.Groups["name"].Value, name, StringComparison.OrdinalIgnoreCase))
            {
                return m.Groups["dq"].Success ? m.Groups["dq"].Value : m.Groups["sq"].Success ? m.Groups["sq"].Value : m.Groups["bare"].Value;
            }
        }

        return null;
    }

    [GeneratedRegex(@"<base\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex BaseHref();

    [GeneratedRegex(@"<link\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex LinkTag();

    [GeneratedRegex(@"<meta\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex MetaTag();

    [GeneratedRegex(@"<img\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex ImgTag();

    [GeneratedRegex(@"<script\b[^>]*application/ld\+json[^>]*>(?<json>.*?)</script>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex JsonLd();

    [GeneratedRegex(@"""logo""\s*:\s*(?:""(?<direct>[^""]+)""|\{[^{}]*?""(?:url|contentUrl)""\s*:\s*""(?<nested>[^""]+)"")")]
    private static partial Regex JsonLdLogo();

    [GeneratedRegex(@"logo|brand|sigl[aă]|emblem|stema", RegexOptions.IgnoreCase)]
    private static partial Regex LogoWord();

    /// <summary>The element just before an image (within the look-back) has a class or id that says logo, and is not closed before it.</summary>
    [GeneratedRegex(@"(?:class|id)\s*=\s*[""'][^""']*(?:logo|brand|sigl[aă])[^""']*[""'][^<]*>(?:\s*<(?:a|span|div|picture|source|figure)\b[^>]*>)*\s*$", RegexOptions.IgnoreCase)]
    private static partial Regex WrapperSaysLogo();

    /// <summary>
    /// A partner's or funder's mark shown beside the publisher's (the European Union, EU programmes and funds, partners):
    /// in Romanian or English, in the image's file name or text. The government's and ministries' marks are not among
    /// them: on a ministry's own site they are its mark.
    /// </summary>
    [GeneratedRegex(@"(?<![a-z])(ue|eu|uniunea|european|europeana|comisia|commission|fonduri|funds?|structural\w*|pnrr|interreg|poc[a-z]*|por|fse|feder|cofinan\w*|partener\w*|partner\w*|sponsor\w*|eures|ilo)(?![a-z])", RegexOptions.IgnoreCase)]
    private static partial Regex Partner();

    /// <summary>A file name that says it stands in for a missing image (a theme's "placeholder", a lazy loader's spacer).</summary>
    [GeneratedRegex(@"placeholder|spacer|blank\.|transparent\.|no-?image", RegexOptions.IgnoreCase)]
    private static partial Regex Placeholder();

    [GeneratedRegex(@"(\d+)[xX×]\d+")]
    private static partial Regex SizeToken();

    [GeneratedRegex(@"(?<name>[a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:""(?<dq>[^""]*)""|'(?<sq>[^']*)'|(?<bare>[^\s""'>]+))")]
    private static partial Regex Attribute();
}
