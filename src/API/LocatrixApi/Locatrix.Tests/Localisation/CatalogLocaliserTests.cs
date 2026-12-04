using System.Text.Json;
using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Localisation;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Localisation;

/// <summary>Runs on the published catalog (<c>src/UI/public/data/catalog.json</c>), the real texts the web app shows.</summary>
public class CatalogLocaliserTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly Lazy<PublishedCatalog> Published = new(() =>
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "src", "UI", "public", "data", "catalog.json")))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);
        var json = File.ReadAllBytes(Path.Combine(directory.FullName, "src", "UI", "public", "data", "catalog.json"));
        return JsonSerializer.Deserialize<PublishedCatalog>(json, Web)!;
    });

    private static TextTranslations Romanian => Assert.Single(TextTranslations.Embedded, t => t.Language == "ro");

    /// <summary>
    /// Every text of the published catalog has Romanian. A new English text (a dataset, a note a builder writes) needs
    /// an entry in <c>Locatrix.BusinessLogic/Localisation/ro/*.json</c>; the build report names it (text.untranslated).
    /// </summary>
    [Fact]
    public void Every_published_text_has_romanian()
    {
        var issues = new IssueLog();
        CatalogLocaliser.Localise(Published.Value, [Romanian], issues);
        var untranslated = issues.Issues.Where(i => i.Code == CatalogLocaliser.UntranslatedCode).Select(i => i.Message).ToList();
        Assert.Empty(untranslated);
    }

    [Fact]
    public void Publishes_the_translations_that_differ_from_the_english_and_reports_the_rest()
    {
        var catalog = Published.Value;
        var dataset = catalog.Datasets[0] with { Title = "A title nobody translated" };
        var issues = new IssueLog();

        var localised = CatalogLocaliser.Localise(catalog with { Datasets = [dataset, .. catalog.Datasets.Skip(1)] }, [Romanian], issues);

        var warning = Assert.Single(issues.Issues, i => i.Code == CatalogLocaliser.UntranslatedCode);
        Assert.Contains("A title nobody translated", warning.Message, StringComparison.Ordinal);
        Assert.Equal($"{dataset.Id} title", warning.Context);
        Assert.Contains(issues.Issues, i => i.Code == "text.translated" && i.Message.Contains("in the source's own words", StringComparison.Ordinal));
        var ro = localised.Texts!["ro"];
        Assert.False(ro.ContainsKey("A title nobody translated"));
        Assert.Equal("Județ", ro["County"]);
        Assert.All(ro, kv => Assert.NotEqual(kv.Key, kv.Value));
    }

    [Fact]
    public void Leaves_the_unit_codes_the_web_app_words_itself()
    {
        var texts = CatalogLocaliser.Texts(Published.Value).Select(t => t.Text).ToHashSet(StringComparer.Ordinal);
        Assert.DoesNotContain("percent", texts);
        Assert.DoesNotContain("persons", texts);
        Assert.Contains(Published.Value.Datasets.SelectMany(d => d.Indicators), i => i.Unit == "persons");
    }

    [Fact]
    public void Romanias_levels_have_names_plurals_and_count_forms_per_language()
    {
        var levels = RomaniaCatalogContent.Levels(new Dictionary<string, string> { [GeoLevels.Nuts3] = "geo/ro/nuts3.json" });
        var county = Assert.Single(levels, l => l.Id == GeoLevels.Nuts3);
        Assert.True(county.HasBoundaries);
        Assert.False(Assert.Single(levels, l => l.Id == GeoLevels.Lau).HasBoundaries);
        Assert.Equal("Counties", county.Plural);
        Assert.Equal(["one", "other"], county.Counts!["en"].Keys.Order(StringComparer.Ordinal));
        Assert.Equal("{n} de județe", county.Counts["ro"]["other"]);
        Assert.Equal("{n} județe", county.Counts["ro"]["few"]);
        Assert.All(levels, l => Assert.All(l.Counts!.Values.SelectMany(c => c.Values), form => Assert.Contains("{n}", form, StringComparison.Ordinal)));
        Assert.Equal("Județe", Romanian.Translate("Counties"));
        Assert.Equal("Localitate (UAT)", Romanian.Translate("Municipality (UAT)"));
    }

    [Fact]
    public void Leaves_out_and_reports_a_featured_indicator_missing_from_the_catalog()
    {
        var issues = new IssueLog();
        var featured = new FeaturedIndicators(
            [new FeaturedKpi("ro-population-nuts3", "population", "Population", 10), new FeaturedKpi("ro-nothing", "x", "Nothing", 1)],
            [new FeaturedRanking("ro-population-nuts3", "population", "Fastest population growth", RankingMode.Growth, 10)]);

        var published = CountryPacks.PublishedFeatured(featured, Published.Value.Datasets, issues);

        Assert.Equal(["population"], published!.Kpis.Select(k => k.IndicatorId));
        Assert.Single(published.Rankings);
        Assert.Contains("ro-nothing/x", Assert.Single(issues.Issues, i => i.Code == "catalog.featured_missing").Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_featured_indicator_is_in_the_published_catalog()
    {
        var issues = new IssueLog();
        CountryPacks.PublishedFeatured(RomaniaCatalogContent.Featured, Published.Value.Datasets, issues);
        Assert.Empty(issues.Issues);
        Assert.NotNull(Assert.Single(Published.Value.Countries).Featured);
    }
}
