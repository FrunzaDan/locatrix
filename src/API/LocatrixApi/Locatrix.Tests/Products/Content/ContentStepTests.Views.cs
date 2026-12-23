using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Content;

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

        var result = ViewStep(store, figure).Run([Dataset("xf-people", "people")], BuildTime);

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

    private static ContentStep ViewStep(Store store, string figure) => new(
        store, [new Pack()], [new("XF", "Countries/XF/Content/views/what-is-here.json", $"{{\"figures\": [{figure}]}}")]);

    private static string Figure() =>
        "{\"id\": \"people\", \"refs\": [{\"datasetId\": \"xf-people\", \"indicatorId\": \"people\"}], \"icon\": \"group\", \"from\": 0, \"to\": 4, " +
        "\"texts\": {\"zero\": {\"en\": \"Here: 0.\", \"ro\": \"Aici: 0.\"}}}";
}
