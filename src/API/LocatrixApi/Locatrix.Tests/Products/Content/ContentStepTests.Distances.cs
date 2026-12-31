using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Content;

/// <summary>Romania's texts of the Distance tab (ADR-0146) and of "Places like yours" (ADR-0147): all kept, and they ask and point.</summary>
public partial class ContentStepTests
{
    private const string DistanceDataset = "ro-large-city-distance";

    [Fact]
    public void Romanias_distance_examples_are_all_kept_and_ask_and_point()
    {
        var store = new Store();

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], RomaniasFiles(f => ContentFiles.NameOf(f) == ContentFiles.Distances))
            .Run(RepoPaths.Catalog.Datasets, BuildTime);

        Assert.Empty(result.Issues);
        foreach (var language in new[] { "en", "ro" })
        {
            var examples = Read<ContentExamplesArtifact>(store, $"content/RO.examples.{language}.json").Distances!;
            Assert.Equal(
                [("people-by-distance", "2011", "2026", DistanceShows.Change), ("older-by-distance", "1992", "2026", null), ("jobs-by-distance", null, "2024", null),
                 ("unemployed-by-distance", "2010", "2025", null), ("money-by-distance", null, "2025", null), ("homes-by-distance", "2015", "2025", null),
                 ("marks-by-distance", null, "2025", null), ("doctors-by-distance", "2005", "2025", null)],
                examples.Select(e => (e.Id, e.From, e.Period, e.Show)));
            Assert.All(examples, e => Assert.NotNull(e.Theme));
            Assert.All(examples, e => Assert.NotEmpty(e.Caveats ?? []));
            AssertNoResult(examples.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats!)));
        }
    }

    [Fact]
    public void Romanias_two_views_of_distance_and_alike_places_have_their_figures_and_words()
    {
        var store = new Store();
        var files = RomaniasFiles(f => ContentFiles.ViewIdOf(f) is "large-cities" or "similar-places");

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files).Run(DatasetsWithDistances(), BuildTime);

        Assert.Empty(result.Issues);
        var views = Read<CountryContentArtifact>(store, "content/RO.json").Views!;
        var cities = views.Single(v => v.Id == "large-cities");
        Assert.Equal(["large_city_distance_km", "nearest_large_city"], Assert.Single(cities.Figures).Refs.Select(r => r.IndicatorId));
        Assert.Equal(["medium", "places", "rule", "title", "what"], cities.Texts!.Keys.Order(StringComparer.Ordinal));

        var alike = views.Single(v => v.Id == "similar-places");
        Assert.Equal(["alike", "note", "title", "unlike"], alike.Texts!.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(["residents", "closeness", "older", "city-distance", "schooling"], alike.Figures.Where(f => f.Group == "trait").Select(f => f.Id));
        Assert.Equal(
            ["own-money", "in-work", "jobs", "firms", "moves", "new-homes", "exam-marks", "class-size", "family-doctors"],
            alike.Figures.Where(f => f.Group == "measure").Select(f => f.Id));
        Assert.Equal(["moves", "new-homes", "exam-marks"], alike.Figures.Where(f => f.Number is 3).Select(f => f.Id));
        Assert.Equal(2, alike.Figures.Single(f => f.Id == "jobs").Number);
        Assert.Equal(15, alike.Figures.Select(f => f.Refs[0]).Distinct().Count());
        // The exam marks also name their candidates, so that small schools count when their years have enough together.
        Assert.Equal(["exam-marks"], alike.Figures.Where(f => f.Refs.Count > 1).Select(f => f.Id));
        Assert.Equal(("residents", "log"), (Assert.Single(alike.Figures, f => f.Op is not null).Id, alike.Figures[0].Op));
        var check = Assert.Single(alike.Figures, f => f.Group == "check");
        Assert.Equal(("registered-away", 20), (check.Id, check.Number));
        Assert.Equal(5, alike.Figures.Count(f => f.Number is not null));

        AssertNoResult(cities.Texts!.Values.Concat(alike.Texts!.Values).Concat(alike.Figures.SelectMany(f => new[] { f.Label!, f.Texts!["about"] })).SelectMany(t => t.Values));
    }

    /// <summary>No coefficient and no percentage in a text (ADR-0048: ask and point).</summary>
    private static void AssertNoResult(IEnumerable<string> texts) =>
        Assert.All(texts, t => Assert.DoesNotMatch(@"(\br|ρ|R²)\s*[=≈<>]|\d\s*%", t));

    private static List<ContentFileText> RomaniasFiles(Func<ContentFileText, bool> which) =>
        [.. ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Where(which)];

    /// <summary>The published datasets, with a stand-in for the distances when the published data is older than that dataset.</summary>
    private static IReadOnlyList<DatasetInfo> DatasetsWithDistances()
    {
        var datasets = RepoPaths.Catalog.Datasets;
        if (datasets.Any(d => d.Id == DistanceDataset))
        {
            return datasets;
        }

        var like = datasets.Single(d => d.Id == "ro-population-grid-uat");
        IndicatorDefinition Of(string id) => like.Indicators[0] with { Id = id };
        return [.. datasets, like with { Id = DistanceDataset, Indicators = [Of("large_city_distance_km"), Of("nearest_large_city")] }];
    }
}
