using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// The live layers of the catalog (ADR-0050): a layer is published only when its sources are registered, its URL is
/// https and <c>{window}</c> comes with a windows list; anything else is left out with an error naming it.
/// </summary>
public class CatalogLiveTests
{
    private static readonly SourceInfo Usgs = SourceRegistry.UsgsComcat;

    private static LiveLayerInfo Layer(
        string id = "quakes",
        string url = "https://example.org/feed/all_{window}.geojson",
        IReadOnlyList<string>? sources = null,
        IReadOnlyList<string>? windows = null) =>
        new(id, "XX", "Quakes", sources ?? [Usgs.Id], url, "points", "usgs-geojson", 60, windows ?? ["hour", "day"], [19, 42, 31, 49]);

    private static (IReadOnlyList<LiveLayerInfo>? Kept, IssueLog Issues) Publish(params LiveLayerInfo[] layers)
    {
        var issues = new IssueLog();
        return (CatalogLive.Published([new LivePack(layers)], [Usgs], issues), issues);
    }

    [Fact]
    public void A_layer_with_a_registered_source_an_https_url_and_its_windows_is_kept()
    {
        var (kept, issues) = Publish(Layer());

        Assert.Equal("quakes", Assert.Single(kept!).Id);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void A_layer_with_one_fixed_url_and_no_windows_is_kept()
    {
        var layer = Layer(url: "https://example.org/feed/all_day.geojson") with { Windows = null };

        var (kept, issues) = Publish(layer);

        Assert.Single(kept!);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void A_layer_crediting_an_unknown_source_is_left_out_with_an_error()
    {
        var (kept, issues) = Publish(Layer(sources: [Usgs.Id, "nobody"]));

        Assert.Null(kept);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Error, CatalogLive.LiveInvalid), (issue.Severity, issue.Code));
        Assert.Contains("nobody", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_layer_crediting_no_source_is_left_out()
    {
        var (kept, issues) = Publish(Layer(sources: []));

        Assert.Null(kept);
        Assert.Contains("(none)", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("http://example.org/feed/all_{window}.geojson")]
    [InlineData("/feed/all_{window}.geojson")]
    [InlineData("ftp://example.org/all_{window}.geojson")]
    public void A_layer_whose_url_is_not_absolute_https_is_left_out(string url)
    {
        var (kept, issues) = Publish(Layer(url: url));

        Assert.Null(kept);
        Assert.Contains("https", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_window_placeholder_without_windows_is_left_out()
    {
        var (kept, issues) = Publish(Layer() with { Windows = null });

        Assert.Null(kept);
        Assert.Equal(CatalogLive.LiveInvalid, Assert.Single(issues.Issues).Code);
    }

    [Fact]
    public void Windows_without_a_window_placeholder_are_left_out()
    {
        var (kept, issues) = Publish(Layer(url: "https://example.org/feed/all_day.geojson"));

        Assert.Null(kept);
        Assert.Contains("{window}", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_start_placeholder_with_windows_of_a_known_length_is_kept()
    {
        var (kept, issues) = Publish(Layer(url: "https://example.org/query?format=json&starttime={start}", windows: ["hour", "day", "week"]));

        Assert.Single(kept!);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void A_start_placeholder_without_windows_or_with_a_window_of_unknown_length_is_left_out()
    {
        var (none, noneIssues) = Publish(Layer(url: "https://example.org/query?starttime={start}") with { Windows = null });
        var (odd, oddIssues) = Publish(Layer(url: "https://example.org/query?starttime={start}", windows: ["day", "decade"]));

        Assert.Null(none);
        Assert.Contains("{start}", Assert.Single(noneIssues.Issues).Message, StringComparison.Ordinal);
        Assert.Null(odd);
        Assert.Contains("decade", Assert.Single(oddIssues.Issues).Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("")]
    [InlineData(" ")]
    public void A_layer_without_a_feed_kind_is_left_out(string feed)
    {
        var (kept, issues) = Publish(Layer() with { Feed = feed });

        Assert.Null(kept);
        Assert.Contains("feed kind", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_bad_layer_does_not_take_a_good_one_with_it()
    {
        var (kept, issues) = Publish(Layer(id: "bad", url: "http://example.org/x_{window}"), Layer(id: "good"));

        Assert.Equal("good", Assert.Single(kept!).Id);
        Assert.Contains("bad", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Romania_lists_the_usgs_earthquake_feed_with_a_box_around_the_country_and_it_passes()
    {
        var pack = new RomaniaPack(null!, null!, null!);
        var issues = new IssueLog();

        var kept = CatalogLive.Published([pack], SourceRegistry.All, issues);

        Assert.Equal(["ro-usgs-earthquakes", "ro-emsc-earthquakes"], kept!.Select(l => l.Id));
        var layer = kept![0];
        Assert.Empty(issues.Issues);
        Assert.Equal(("ro-usgs-earthquakes", "RO", "points", "usgs-geojson", 60), (layer.Id, layer.CountryCode, layer.Kind, layer.Feed, layer.RefreshSeconds));
        // The id before wave 20 M2 (plan Q2): old links' live= lists still open the layer.
        Assert.Equal(["usgs-earthquakes"], layer.FormerIds!);
        Assert.StartsWith("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/", layer.Url, StringComparison.Ordinal);
        Assert.Equal(["hour", "day", "week"], layer.Windows!);
        Assert.Equal([SourceRegistry.UsgsComcat.Id], layer.SourceIds);
        // Wider than the published country box [20.2631, 43.6195, 29.7153, 48.2654] on every side.
        var box = layer.Bbox!;
        Assert.True(box[0] < 20.2631 && box[1] < 43.6195 && box[2] > 29.7153 && box[3] > 48.2654);
    }

    [Fact]
    public void Romania_lists_emsc_as_a_second_layer_with_the_same_box_and_a_start_time()
    {
        var layers = CatalogLive.Published([new RomaniaPack(null!, null!, null!)], SourceRegistry.All, new IssueLog())!;
        var (usgs, emsc) = (layers[0], layers[1]);

        Assert.Equal(("RO", "points", "emsc-fdsn-geojson", 60), (emsc.CountryCode, emsc.Kind, emsc.Feed, emsc.RefreshSeconds));
        Assert.Equal(["emsc-seismicportal"], emsc.SourceIds);
        Assert.StartsWith("https://www.seismicportal.eu/fdsnws/event/1/query?format=json&", emsc.Url, StringComparison.Ordinal);
        Assert.EndsWith("&starttime={start}", emsc.Url, StringComparison.Ordinal);
        Assert.Equal(usgs.Windows!, emsc.Windows!);
        Assert.Equal(usgs.Bbox!, emsc.Bbox!);
        Assert.Contains("minlat=42.61&maxlat=49.27&minlon=19.26&maxlon=30.72", emsc.Url, StringComparison.Ordinal);
        Assert.Equal("CC-BY-4.0", SourceRegistry.ById("emsc-seismicportal").Licence.Id);
    }

    [Fact]
    public void The_live_title_is_a_catalog_text_with_its_romanian_translation()
    {
        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, DateTimeOffset.UnixEpoch, [], [], [],
            Live: new RomaniaPack(null!, null!, null!).LiveLayers);

        Assert.Contains(CatalogLocaliser.CoreTexts(catalog), t => t.Text == "Earthquakes now (USGS)" && t.Where == "live ro-usgs-earthquakes title");
        var localised = CatalogLocaliser.Localise(catalog, TextTranslations.Embedded, new IssueLog());
        Assert.Equal("Cutremure acum (USGS)", localised.Texts!["ro"]["Earthquakes now (USGS)"]);
        Assert.Equal("Cutremure acum (EMSC)", localised.Texts!["ro"]["Earthquakes now (EMSC)"]);
    }

    private sealed class LivePack(IReadOnlyList<LiveLayerInfo> layers) : ICountryPack
    {
        public string Code => "XX";

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => "Nowhere";

        public string Adjective => "Nowherean";

        public string SpecsFolder => "Countries/XX/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<LiveLayerInfo> LiveLayers => layers;

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<CategoryInfo> Categories => [];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
            throw new NotSupportedException();

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            throw new NotSupportedException();
    }
}
