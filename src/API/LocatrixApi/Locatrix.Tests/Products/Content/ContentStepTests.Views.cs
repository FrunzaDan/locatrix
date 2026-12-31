using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Content;

/// <summary>Written views (ADR-0104): published with their figures and words, and left out and reported when wrong.</summary>
public partial class ContentStepTests
{
    /// <summary>A written view (ADR-0104): published under its file's name, rerun by its datasets.</summary>
    [Fact]
    public void A_written_view_is_published_with_its_figures_and_words()
    {
        var store = new Store();
        var step = ViewStep(store, Figure());

        var result = step.Run([Dataset("xf-people", "people")], BuildTime);

        Assert.Empty(result.Issues);
        var view = Assert.Single(Read<CountryContentArtifact>(store, "content/XF.json").Views!);
        Assert.Equal("what-is-here", view.Id);
        Assert.Equal("people", Assert.Single(view.Figures).Refs[0].IndicatorId);
        Assert.Equal("Aici: 0.", view.Figures[0].Texts!["zero"]["ro"]);
        Assert.Contains("xf-people", step.InputDatasetIds);
    }

    /// <summary>A view with a problem is left out whole: half a list or half a sum would mislead.</summary>
    [Theory]
    [InlineData("\"people\"", "\"nobody\"", "indicator 'nobody' is not an indicator of dataset 'xf-people'")]
    [InlineData(", \"ro\": \"Aici: 0.\"", "", "figure 'people' text 'zero' needs its 'ro' text")]
    [InlineData("\"id\": \"people\"", "\"id\": \"Two People\"", "its id must be lower-case words joined by '-'")]
    [InlineData("\"from\": 0", "\"from\": 9", "from 9 is after to 4")]
    [InlineData("\"icon\": \"group\"", "\"icon\": \"Group\"", "icon 'Group' is not an icon name")]
    public void A_view_with_a_problem_is_left_out_and_reported(string from, string to, string problem)
    {
        var store = new Store();

        var result = ViewStep(store, Figure().Replace(from, to, StringComparison.Ordinal)).Run([Dataset("xf-people", "people")], BuildTime);

        Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
        Assert.Empty(Read<CountryContentArtifact>(store, "content/XF.json").Views!);
    }

    /// <summary>A figure about a map layer alone (the air at the nearest station, ADR-0108) names no indicator.</summary>
    [Theory]
    [InlineData(", \"layers\": [\"xf-stations\"]", null)]
    [InlineData("", "figure 'people' names no indicator and no map layer")]
    [InlineData(", \"layers\": []", "figure 'people' names no indicator and no map layer")]
    public void A_figure_without_an_indicator_needs_a_map_layer(string layers, string? problem)
    {
        var store = new Store();
        var figure = Figure().Replace("[{\"datasetId\": \"xf-people\", \"indicatorId\": \"people\"}]", "[]" + layers, StringComparison.Ordinal);

        var result = ViewStep(store, figure).Run([Dataset("xf-people", "people")], BuildTime, [Overlay("xf-stations")]);

        var views = Read<CountryContentArtifact>(store, "content/XF.json").Views!;
        if (problem is null)
        {
            Assert.Empty(result.Issues);
            Assert.Equal(["xf-stations"], Assert.Single(Assert.Single(views).Figures).Layers!);
        }
        else
        {
            Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
            Assert.Empty(views);
        }
    }

    /// <summary>A wrong layer id used to remove a view in the app with nothing said: now the build says it (ADR-0117).</summary>
    [Theory]
    [InlineData("\"layers\": [\"xf-statoins\"]", "layer 'xf-statoins' is not a map layer in the catalog for XF")]
    [InlineData("\"layers\": [\"xf-broken\"]", "layer 'xf-broken' is not a map layer in the catalog for XF")]
    [InlineData("\"live\": [\"xf-nothing\"]", "'xf-nothing' is not a live layer of XF")]
    [InlineData("\"scheduled\": [\"boats\"]", "unknown scheduled layer 'boats'")]
    public void A_view_naming_a_layer_that_is_not_published_is_left_out_and_reported(string member, string problem)
    {
        var store = new Store();
        var figure = Figure().Replace("\"icon\"", member + ", \"icon\"", StringComparison.Ordinal);

        var result = ViewStep(store, figure).Run(
            [Dataset("xf-people", "people")], BuildTime, [Overlay("xf-stations"), Overlay("xf-broken", DatasetStatus.Failed)]);

        var issue = Assert.Single(result.Issues);
        Assert.Contains(problem, issue.Message, StringComparison.Ordinal);
        Assert.Equal(ContentStep.InvalidCode, issue.Code);
        Assert.Empty(Read<CountryContentArtifact>(store, "content/XF.json").Views!);
    }

    [Fact]
    public void A_view_of_map_layers_and_timetables_is_published_and_depends_on_its_layers()
    {
        var store = new Store();
        var figure = "{\"id\": \"set\", \"refs\": [], \"layers\": [\"xf-stations\"], \"scheduled\": [\"trains\", \"transit\"]}";
        var step = ViewStep(store, figure);

        var result = step.Run([], BuildTime, [Overlay("xf-stations")]);

        Assert.Empty(result.Issues);
        var published = Assert.Single(Assert.Single(Read<CountryContentArtifact>(store, "content/XF.json").Views!).Figures);
        Assert.Equal(["trains", "transit"], published.Scheduled!);
        Assert.Contains("xf-stations", ((IPipelineStep)step).DependsOn([])!);
        Assert.NotEqual(step.Fingerprint([], []).Geography, step.Fingerprint([], [Overlay("xf-stations")]).Geography);
    }

    /// <summary>
    /// The ready-made charts over time (ADR-0145): nine national figures known from 2007 or before to 2023 or later (the rule
    /// their note states), then the charts of places, each opening with published places; the words of both groups, and no
    /// number or percentage in a text.
    /// </summary>
    [Fact]
    public void Romanias_charts_over_time_follow_the_rule_their_note_states()
    {
        var file = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Single(f => ContentFiles.ViewIdOf(f) == "over-time");
        var view = ContentFiles.Read<ViewContentFile>(file);
        var country = view.Figures.TakeWhile(f => f.Group == "country").ToList();
        var places = view.Figures.Skip(country.Count).ToList();

        Assert.Equal((24, 9), (view.Figures.Count, country.Count));
        Assert.All(country, figure =>
        {
            var dataset = RepoPaths.Catalog.Datasets.Single(d => d.Id == Assert.Single(figure.Refs).DatasetId);
            Assert.Null(figure.Places);
            Assert.Contains("country", dataset.GeoLevels);
            Assert.True(string.CompareOrdinal(dataset.Periods[0], "2008") < 0, figure.Id);
            Assert.True(string.CompareOrdinal(dataset.Periods[^1], "2023") >= 0, figure.Id);
        });
        Assert.All(places, figure =>
        {
            Assert.Equal("places", figure.Group);
            Assert.InRange(figure.Places!.Count, 4, 6);
        });
        Assert.All(["title", "hint", "group.country", "note", "group.places", "note.places"], key => Assert.Contains(key, view.Texts!.Keys));
        Assert.All(view.Figures, f => Assert.All(f.Texts!["about"].Values.Concat(f.Label!.Values), t => Assert.DoesNotMatch(@"\d\s*%", t)));

        var store = new Store { Published = RepoPaths.PublishedData };
        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], [file]).Run(RepoPaths.Catalog.Datasets, BuildTime, RepoPaths.Catalog.Overlays);
        Assert.Empty(result.Issues);
        Assert.Equal(24, Assert.Single(Read<CountryContentArtifact>(store, "content/RO.json").Views!).Figures.Count);
    }

    /// <summary>
    /// Romania's examples of the Neighbours, Stand-outs and Relations tabs (ADR-0145): five each, all kept by the content step,
    /// each with its caveats, and no coefficient or percentage in a text.
    /// </summary>
    [Fact]
    public void Romanias_examples_of_the_three_tabs_ask_and_point()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)])
            .Where(f => ContentFiles.NameOf(f) is ContentFiles.Clusters or ContentFiles.Standouts or ContentFiles.Relations).ToList();
        var store = new Store { Published = RepoPaths.PublishedData };

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files).Run(RepoPaths.Catalog.Datasets, BuildTime);

        Assert.Empty(result.Issues);
        foreach (var language in new[] { "en", "ro" })
        {
            var examples = Read<ContentExamplesArtifact>(store, $"content/RO.examples.{language}.json");
            Assert.Equal((5, 5, 5), (examples.Clusters!.Count, examples.Standouts!.Count, examples.Relations!.Count));
            var texts = examples.Clusters!.Select(e => (e.Id, e.Title, e.Question, e.LookFor, e.Caveats))
                .Concat(examples.Standouts!.Select(e => (e.Id, e.Title, e.Question, e.LookFor, e.Caveats)))
                .Concat(examples.Relations!.Select(e => (e.Id, e.Title, e.Question, e.LookFor, e.Caveats))).ToList();
            Assert.All(texts, e => Assert.NotEmpty(e.Caveats ?? []));
            Assert.All(texts.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats!)),
                t => Assert.DoesNotMatch(@"(\br|ρ|R²)\s*[=≈<>]|\d\s*%", t));
        }
    }

    /// <summary>Romania's views name only layers the published catalog has.</summary>
    [Fact]
    public void Romanias_views_name_published_layers()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Where(f => ContentFiles.ViewIdOf(f) is not null).ToList();
        var store = new Store { Published = RepoPaths.PublishedData };

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files)
            .Run(DatasetsWithDistances(), BuildTime, RepoPaths.Catalog.Overlays);

        Assert.Empty(result.Issues);
        var sets = Read<CountryContentArtifact>(store, "content/RO.json").Views!.Single(v => v.Id == "layer-sets").Figures;
        Assert.InRange(sets.Count, 4, 6);
        // Every count the country pairs with a layer is on it, record by record (ADR-0120).
        Assert.Equal(10, Read<CountryContentArtifact>(store, "content/RO.json").Views!.Single(v => v.Id == "count-layers").Figures.Count);
        Assert.All(sets, s => Assert.InRange((s.Layers?.Count ?? 0) + (s.Scheduled?.Count ?? 0) + (s.Live?.Count ?? 0), 2, 5));
    }

    private static OverlayInfo Overlay(string id, string status = DatasetStatus.Published) =>
        RepoPaths.Catalog.Overlays![0] with { Id = id, CountryCode = "XF", Status = status };

    private static ContentStep ViewStep(Store store, string figure) => new(
        store, [new Pack()], [new("XF", "Countries/XF/Content/views/what-is-here.json", $"{{\"figures\": [{figure}]}}")]);

    private static string Figure() =>
        "{\"id\": \"people\", \"refs\": [{\"datasetId\": \"xf-people\", \"indicatorId\": \"people\"}], \"icon\": \"group\", \"from\": 0, \"to\": 4, " +
        "\"texts\": {\"zero\": {\"en\": \"Here: 0.\", \"ro\": \"Aici: 0.\"}}}";
}
