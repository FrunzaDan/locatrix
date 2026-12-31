using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;

namespace Locatrix.Tests.Products.Content;

/// <summary>The examples of the Neighbours, Stand-outs and Relations tabs and the places of a chart over time (ADR-0145).</summary>
public partial class ContentStepTests
{
    private const string Rate = "{ \"datasetId\": \"xf-rate\", \"indicatorId\": \"rate\" }";

    /// <summary>Each list is an additive optional member (ADR-0070): one language per file, absent members left out, its dataset an input.</summary>
    [Fact]
    public void The_examples_of_the_three_tabs_are_published_per_language()
    {
        var store = new Store();
        var step = StepWithTabs(store, Entry("a", Rate, "\"period\": \"2023\""), Entry("b", Rate, "\"direction\": \"above\""),
            Entry("c", Rate, $"\"mode\": \"explain\", \"others\": [{{ \"datasetId\": \"xf-other\", \"indicatorId\": \"other\" }}]"));

        var result = step.Run([RateDataset("xf-rate", "rate"), RateDataset("xf-other", "other")], BuildTime);

        Assert.Empty(result.Issues);
        var ro = Read<ContentExamplesArtifact>(store, "content/XF.examples.ro.json");
        Assert.Equal(("a", "Î?", "2023"), (Assert.Single(ro.Clusters!).Id, ro.Clusters![0].Question, ro.Clusters![0].Period));
        Assert.Equal(StandoutDirections.Above, Assert.Single(ro.Standouts!).Direction);
        Assert.Equal((RelationsModes.Explain, "other"), (Assert.Single(ro.Relations!).Mode, Assert.Single(ro.Relations![0].Others!).IndicatorId));
        Assert.Superset(new HashSet<string>(["xf-rate", "xf-other"], StringComparer.Ordinal), step.InputDatasetIds.ToHashSet(StringComparer.Ordinal));
        using var file = JsonDocument.Parse(store.Files["content/XF.examples.en.json"]);
        Assert.False(file.RootElement.TryGetProperty("gaps", out _));
        Assert.False(file.RootElement.GetProperty("standouts")[0].TryGetProperty("theme", out _));
    }

    [Theory]
    [InlineData("clusters", "\"period\": \"1999\"", "period '1999' is not a period")]
    [InlineData("clusters", "\"theme\": \"sport\"", "unknown theme 'sport'")]
    [InlineData("standouts", "\"direction\": \"sideways\"", "unknown direction 'sideways'")]
    [InlineData("relations", "\"mode\": \"guess\"", "unknown mode 'guess'")]
    [InlineData("relations", "\"mode\": \"explain\"", "others: 1 to 6 with 'explain'")]
    [InlineData("relations", "\"mode\": \"with\", \"others\": [{ \"datasetId\": \"xf-rate\", \"indicatorId\": \"rate\" }]", "others: 1 to 6 with 'explain'")]
    [InlineData("relations", "\"mode\": \"explain\", \"others\": [{ \"datasetId\": \"xf-rate\", \"indicatorId\": \"rate\" }]", "an indicator is named twice")]
    [InlineData("relations", "\"mode\": \"explain\", \"others\": [{ \"datasetId\": \"xf-people\", \"indicatorId\": \"people\" }]", "is a total, a model or a code")]
    [InlineData("relations", "\"mode\": \"with\", \"categories\": [\"sport\"]", "category 'sport' has no dataset")]
    [InlineData("relations", "\"mode\": \"explain\", \"categories\": [\"demographics\"], \"others\": [{ \"datasetId\": \"xf-other\", \"indicatorId\": \"other\" }]", "categories need mode 'with'")]
    public void An_example_of_the_three_tabs_with_a_problem_is_left_out_and_reported(string tab, string members, string problem)
    {
        var store = new Store();
        string Own(string name, string id, string usual) => Entry(id, Rate, name == tab ? members : usual);

        var result = StepWithTabs(store, Own("clusters", "a", ""), Own("standouts", "b", ""), Own("relations", "c", "\"mode\": \"with\""))
            .Run([RateDataset("xf-rate", "rate"), RateDataset("xf-other", "other"), Dataset("xf-people", "people")], BuildTime);

        Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
        Assert.Contains($"Countries/XF/Content/{tab}.json", result.Issues[0].Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("\"from\": \"2023\", \"show\": \"change\"", null)]
    [InlineData("\"show\": \"change\"", "a change needs from")]
    [InlineData("\"show\": \"rank\"", "unknown show 'rank'")]
    [InlineData("\"from\": \"2024\"", "from '2024' is not before '2024'")]
    [InlineData("\"from\": \"1999\"", "from period '1999' is not a period")]
    public void A_distance_example_names_periods_in_order(string members, string? problem)
    {
        var store = new Store();
        var step = new ContentStep(store, [new Pack()],
        [
            new("XF", "Countries/XF/Content/dashboard.json", Dashboard()),
            new("XF", "Countries/XF/Content/distances.json", $"{{\"distances\": [{Entry("a", Rate, members).Replace("\"level\": \"nuts3\", ", "", StringComparison.Ordinal)}]}}"),
        ]);

        var result = step.Run([RateDataset("xf-rate", "rate"), Dataset("xf-people", "people")], BuildTime);

        if (problem is null)
        {
            Assert.Empty(result.Issues);
            Assert.Equal(("2023", DistanceShows.Change), (Assert.Single(Read<ContentExamplesArtifact>(store, "content/XF.examples.ro.json").Distances!).From, "change"));
            return;
        }

        Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
    }

    /// <summary>ADR-0048: no example ranks a sensitive indicator, and none sets justice beside civic life or identity.</summary>
    [Fact]
    public void An_example_never_ranks_or_combines_what_must_not_be()
    {
        var store = new Store();
        var step = StepWithTabs(store, Entry("a", Rate, ""), Entry("b", Rate, ""),
            Entry("c", Rate, "\"mode\": \"explain\", \"others\": [{ \"datasetId\": \"xf-other\", \"indicatorId\": \"other\" }]"));

        var result = step.Run([RateDataset("xf-rate", "rate", IndicatorSensitivity.Justice), RateDataset("xf-other", "other", IndicatorSensitivity.Civic)], BuildTime);

        Assert.Equal(2, result.Issues.Count);
        Assert.Contains(result.Issues, i => i.Message.Contains("places are never ranked by it", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Message.Contains("justice is never set beside civic life or identity", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("\"places\": [\"XF1\", \"XF2\"], \"others\": true", null)]
    [InlineData("\"others\": true", "others needs places")]
    [InlineData("\"places\": [\"XF9\"]", "'XF9' is not a place of XF")]
    [InlineData("\"places\": [\"XF1\", \"XF1\"]", "names a place twice")]
    [InlineData("\"places\": [\"XF0\"]", "not published at the level of 'XF0' (country)")]
    [InlineData("\"places\": [\"XF1\", \"XF2\", \"XF3\", \"XF4\", \"XF5\", \"XF6\", \"XF7\"]", "names 7 places, not 1 to 6")]
    public void A_chart_over_time_opens_with_published_places(string members, string? problem)
    {
        var store = new Store();
        var places = string.Join(", ", Enumerable.Range(0, 8).Select(i => $"{{\"id\": \"XF{i}\", \"level\": \"{(i == 0 ? "country" : "nuts3")}\"}}"));
        store.Write("geo/XF/entities.json", System.Text.Encoding.UTF8.GetBytes($"{{\"entities\": [{places}]}}"));
        var figure = Figure().Replace("\"icon\"", members + ", \"icon\"", StringComparison.Ordinal);

        var result = ViewStep(store, figure).Run([Dataset("xf-people", "people")], BuildTime);

        var views = Read<CountryContentArtifact>(store, "content/XF.json").Views!;
        if (problem is null)
        {
            Assert.Empty(result.Issues);
            var published = Assert.Single(Assert.Single(views).Figures);
            Assert.Equal((2, true), (published.Places!.Count, published.Others));
            return;
        }

        Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
        Assert.Empty(views);
    }

    private static DatasetInfo RateDataset(string id, string indicator, string? sensitivity = null) => Dataset(id, indicator) with
    {
        Indicators = [new IndicatorDefinition(indicator, indicator, "", "%", Aggregation.None, 1, [], Sensitivity: sensitivity)],
    };

    private static ContentStep StepWithTabs(IArtifactStore store, string cluster, string standout, string relation) => new(store, [new Pack()],
    [
        new("XF", "Countries/XF/Content/dashboard.json", Dashboard().Replace("xf-people", "xf-rate", StringComparison.Ordinal).Replace("\"people\"", "\"rate\"", StringComparison.Ordinal)),
        new("XF", "Countries/XF/Content/clusters.json", $"{{\"clusters\": [{cluster}]}}"),
        new("XF", "Countries/XF/Content/standouts.json", $"{{\"standouts\": [{standout}]}}"),
        new("XF", "Countries/XF/Content/relations.json", $"{{\"relations\": [{relation}]}}"),
    ]);

    private static string Entry(string id, string indicator, string members) => $$"""
        {
          "id": "{{id}}",
          "title": { "en": "T", "ro": "T" }, "question": { "en": "Q?", "ro": "Î?" },
          "indicator": {{indicator}}, "level": "nuts3", "lookFor": { "en": "L", "ro": "L" }{{(members == "" ? "" : ", " + members)}}
        }
        """;
}
