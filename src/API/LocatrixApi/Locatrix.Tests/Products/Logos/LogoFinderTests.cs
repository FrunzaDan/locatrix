using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Products.Logos;
using Locatrix.Domain.Catalog;
using static Locatrix.Tests.Products.Logos.LogoImageTests;

namespace Locatrix.Tests.Products.Logos;

/// <summary>Finding a source's icon and logo through the raw cache (ADR-0085): portals' images, WordPress, light logos, failures.</summary>
public sealed class LogoFinderTests : IDisposable
{
    private const string Portal = "https://portal.example";
    private readonly Answers _raw = new();

    public void Dispose() => _raw.Dispose();

    private static SourceInfo Source(string url, SourceLogoHint? hint = null) =>
        new("test-source", "A source", "A publisher", url, new Licence("CC0-1.0", "CC0", "https://example.org/cc0", CommercialUse.Allowed), "Source: a test", LogoHint: hint);

    private Task<LogoSearch> FindAsync(SourceInfo source) => new LogoFinder(_raw, TimeSpan.FromSeconds(5)).FindAsync(source, CancellationToken.None);

    private void Organisation(string imageUrl, string? display = null, int sharing = 1)
    {
        var shown = display is null ? "" : $", \"image_display_url\": \"{display}\"";
        _raw.Text($"{Portal}/api/3/action/package_show?id=roads",
            "{\"result\":{\"name\":\"roads\",\"organization\":{\"name\":\"agency\",\"image_url\":\"" + imageUrl + "\"" + shown + "}}}");
        var others = string.Join(",", Enumerable.Range(0, sharing).Select(i => $$"""{"name":"org-{{i}}","image_url":"{{imageUrl}}"}"""));
        _raw.Text($"{Portal}/api/3/action/organization_list?all_fields=true&limit=1000", $$"""{"result":[{{others}}]}""");
    }

    [Fact]
    public async Task A_portal_placeholder_many_organisations_share_is_not_the_publishers_logo()
    {
        _raw.Text("https://agency.example/", "<html><body>No images.</body></html>");
        Organisation($"{Portal}/base/images/logoinst/logo.jpg", sharing: 174);
        _raw.Files[$"{Portal}/base/images/logoinst/logo.jpg"] = Fixture("cnas-logo.png");
        var search = await FindAsync(Source($"{Portal}/dataset/roads", new SourceLogoHint(From: "https://agency.example/")));
        Assert.Null(search.Logo);
        Assert.Contains(search.Notes, n => n.Contains("shared by 174 organisations, a placeholder", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("2016-04-18-SIGLA.png", $"{Portal}/uploads/group/2016-04-18-SIGLA.png")]
    [InlineData($"{Portal}/base/images/logoinst/rc.jpg", $"{Portal}/base/images/logoinst/rc.jpg")]
    public async Task An_uploaded_or_unshared_portal_image_is_the_publishers_logo(string imageUrl, string fetched)
    {
        _raw.Text("https://agency.example/", "<html><body>Down for maintenance.</body></html>");
        Organisation(imageUrl, imageUrl.StartsWith("http", StringComparison.Ordinal) ? null : fetched);
        _raw.Files[fetched] = Fixture("cnas-logo.png");
        var search = await FindAsync(Source($"{Portal}/dataset/roads", new SourceLogoHint(From: "https://agency.example/")));
        Assert.Equal(fetched, search.Logo?.Url);
    }

    [Fact]
    public async Task A_wordpress_sites_guessed_favicon_is_not_tried()
    {
        _raw.Text("https://operator.example/", "<html><head><link rel='stylesheet' href='/wp-content/themes/t/style.css'></head><body></body></html>");
        _raw.Files["https://operator.example/favicon.ico"] = Fixture("anar-icon.jpg");
        var search = await FindAsync(Source("https://operator.example/"));
        Assert.Null(search.Icon);
        Assert.DoesNotContain(_raw.Asked, u => u.EndsWith("/favicon.ico", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_light_logo_is_taken_and_marked_for_a_contour_but_a_light_icon_is_refused()
    {
        _raw.Text("https://meteo.example/", "<html><head><link rel='icon' href='/white.svg'></head><body><img src='/logo-white.png' alt='logo'><img src='/logo-blue.png' alt='logo'></body></html>");
        _raw.Files["https://meteo.example/logo-white.png"] = Fixture("meteoromania-logo-light.png");
        _raw.Files["https://meteo.example/logo-blue.png"] = Fixture("cnas-logo.png");
        _raw.Files["https://meteo.example/white.svg"] = Encoding.UTF8.GetBytes("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><circle cx='16' cy='16' r='14' fill='#fff'/></svg>");
        var search = await FindAsync(Source("https://meteo.example/"));
        Assert.Equal("https://meteo.example/logo-white.png", search.Logo?.Url);
        Assert.True(search.Logo?.Light);
        Assert.Null(search.Icon);
        Assert.Contains(search.Notes, n => n.StartsWith("https://meteo.example/white.svg", StringComparison.Ordinal) && n.Contains("light", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_site_that_does_not_answer_is_a_failure_not_an_absence()
    {
        _raw.Failing["https://down.example/"] = 503;
        var search = await FindAsync(Source("https://down.example/"));
        Assert.True(search.Failed);
        Assert.Null(search.Icon);
    }

    [Fact]
    public async Task A_source_without_a_logo_by_choice_asks_nothing() =>
        Assert.Empty((await FindAsync(Source("https://github.com/someone/project", new SourceLogoHint(None: "a person's project")))).Notes);

    /// <summary>A raw store answering from memory: a URL it does not hold is "not found" (HTTP 404).</summary>
    private sealed class Answers : IRawStore, IDisposable
    {
        private readonly string _folder = Directory.CreateTempSubdirectory("locatrix-logos-test-").FullName;

        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public Dictionary<string, int> Failing { get; } = new(StringComparer.Ordinal);

        public List<string> Asked { get; } = [];

        public void Text(string url, string text) => Files[url] = Encoding.UTF8.GetBytes(text);

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            Asked.Add(url);
            if (Failing.TryGetValue(url, out var status) || !Files.TryGetValue(url, out var body))
            {
                throw new SourceUnavailableException(url, status == 0 ? 404 : status);
            }

            var path = Path.Combine(_folder, $"{Guid.NewGuid():N}.bin");
            File.WriteAllBytes(path, body);
            return Task.FromResult(new RawFile(url, path, "", DateTimeOffset.UnixEpoch, FromCache: true));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public void Dispose() => Directory.Delete(_folder, recursive: true);
    }
}
