using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>The God's Eye scenes (ADR-0043): the strict file loader and the checks against the catalog being written.</summary>
public class CatalogScenesTests
{
    private const string ScenesPath = "Countries/XX/scenes.json";
    private static readonly string[] Romanian = ["ro"];
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly Lazy<PublishedCatalog> Published = new(() => JsonSerializer.Deserialize<PublishedCatalog>(
        System.IO.File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "catalog.json")), Web)!);

    private static string Text(string en) => $$"""{ "en": "{{en}}", "ro": "RO {{en}}" }""";

    private static string Scene(string id, string view, string? scatter = null) => $$"""
        {
          "id": "{{id}}",
          "title": {{Text("Title " + id)}},
          "question": {{Text("Where?")}},
          "lookFor": {{Text("Dark places.")}},
          "caveats": [ {{Text("Both periods: 2020 and 2021.")}} ],
          "view": {{view}}{{(scatter is null ? "" : $", \"scatter\": {scatter}")}}
        }
        """;

    private static string File(params string[] scenes) => $$"""{ "scenes": [ {{string.Join(", ", scenes)}} ] }""";

    private const string GoodView = """
        { "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1", "period": "2021" },
          "compare": { "datasetId": "xx-b", "indicatorId": "b1" }, "overlays": ["stations", "grid"], "measures": [{ "overlayId": "stations", "property": "pm25" }], "bbox": [20, 43, 30, 48] }
        """;

    private const string GoodScatter = """
        { "x": { "datasetId": "xx-a", "indicatorId": "a1", "period": "2020" }, "y": { "datasetId": "xx-b", "indicatorId": "b1", "period": "2021" }, "level": "nuts3" }
        """;

    private static PublishedCatalog Catalog()
    {
        var provenance = new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []);
        DatasetInfo Dataset(string id, string indicator, params string[] periods) => new(
            id, id, "", "demographics", [], [], "XX", ["lau", "nuts3", "country"], "annual", "yearly", periods,
            [new IndicatorDefinition(indicator, indicator, "", "%", "none", 1, [])], 1, 1, "published", "1", "", provenance);
        OverlayInfo Overlay(string id, params string[] measures) => new(
            id, id, "", "environment", "XX", "point", [], "2024", 1, "published", "1", "", [],
            new OverlayStyle(Measures: measures.Length == 0 ? null : measures), provenance);
        return new PublishedCatalog(
            1, DateTimeOffset.UnixEpoch,
            [new CountryInfo("XX", "Testland", "e", [new GeoLevelInfo("country", "Country", false), new GeoLevelInfo("nuts3", "County", true), new GeoLevelInfo("lau", "Municipality", true)], "", new Dictionary<string, string>(), new Dictionary<string, string>(), null)],
            [], [Dataset("xx-a", "a1", "2020", "2021"), Dataset("xx-b", "b1", "2021")], [Overlay("stations", "pm25"), Overlay("grid")]);
    }

    private static (IReadOnlyList<SceneInfo>? Scenes, IssueLog Issues) Load(string json, Func<string, string, bool>? placeExists = null)
    {
        var issues = new IssueLog();
        return (CatalogScenes.Load([(ScenesPath, json)], Catalog(), issues, Romanian, placeExists), issues);
    }

    [Fact]
    public void A_good_scene_is_published_in_english_with_its_view_and_romanian_texts_for_the_translation_table()
    {
        var (scenes, issues) = Load(File(Scene("good", GoodView, GoodScatter)));

        var scene = Assert.Single(scenes!);
        Assert.Empty(issues.Issues);
        Assert.Equal(("good", "XX", "Title good", "Where?"), (scene.Id, scene.CountryCode, scene.Title, scene.Question));
        Assert.Equal(["Both periods: 2020 and 2021."], scene.Caveats);
        Assert.Equal("xx-a", scene.View.Fill.DatasetId);
        Assert.Equal(["stations", "grid"], scene.View.Overlays);
        Assert.Equal([new SceneMeasure("stations", "pm25")], scene.View.Measures);
        Assert.Equal([20d, 43, 30, 48], scene.View.Bbox!);
        Assert.Equal("nuts3", scene.Scatter!.Level);

        var loaded = SceneFiles.Load(ScenesPath, File(Scene("good", GoodView)), Romanian);
        Assert.Contains(loaded.Translations, t => t.Language == "ro" && t.English == "Where?" && t.Translation == "RO Where?");
        Assert.Equal(4, loaded.Translations.Count);
    }

    [Theory]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-missing", "indicatorId": "a1" } }""", "fill dataset 'xx-missing'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "nope" } }""", "fill indicator 'nope'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1", "period": "1990" } }""", "fill period '1990'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "compare": { "datasetId": "xx-b", "indicatorId": "b1", "period": "2020" } }""", "compare period '2020'")]
    [InlineData("""{ "level": "nuts9", "fill": { "datasetId": "xx-a", "indicatorId": "a1" } }""", "level 'nuts9'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "overlays": ["quakes"] }""", "overlay 'quakes'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "overlays": ["grid"], "measures": [{ "overlayId": "grid", "property": "density" }] }""", "no measure 'density'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "values": "change", "from": "2019" }""", "'from' period '2019'")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "place": "XX_404" }""", "place 'XX_404'")]
    [InlineData("""{ "level": "country", "fill": { "datasetId": "xx-a", "indicatorId": "a1" } }""", "level 'country' is not the level God's Eye opens this scene at ('nuts3')")]
    [InlineData("""{ "level": "country", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "place": "XX_1" }""", "level 'country' is not a level God's Eye can open this scene at ('nuts3' or 'lau')")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-b", "indicatorId": "b1", "period": "2021" }, "compare": { "datasetId": "xx-a", "indicatorId": "a1", "period": "2020" } }""", "compare period '2020' is not the period God's Eye shows ('2021')")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-b", "indicatorId": "b1" }, "compare": { "datasetId": "xx-a", "indicatorId": "a1", "period": "2021" } }""", "compare period '2021' is not fixed")]
    public void A_scene_with_an_id_the_catalog_does_not_have_is_left_out_and_reported_as_an_error_naming_it(string view, string named)
    {
        var (scenes, issues) = Load(File(Scene("bad", view), Scene("good", GoodView)), (_, place) => place == "XX_1");

        Assert.Equal("good", Assert.Single(scenes!).Id);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Error, CatalogScenes.SceneInvalid), (issue.Severity, issue.Code));
        Assert.Contains("Scene 'bad'", issue.Message, StringComparison.Ordinal);
        Assert.Contains(named, issue.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1", "period": "2020" }, "compare": { "datasetId": "xx-b", "indicatorId": "b1", "period": "2021" } }""")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1", "period": "2021" }, "compare": { "datasetId": "xx-b", "indicatorId": "b1", "period": "2021" } }""")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "compare": { "datasetId": "xx-b", "indicatorId": "b1", "period": "2021" } }""")]
    [InlineData("""{ "level": "nuts3", "fill": { "datasetId": "xx-a", "indicatorId": "a1" } }""")]
    [InlineData("""{ "level": "nuts3", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "place": "XX_1" }""")]
    [InlineData("""{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "place": "XX_1" }""")]
    public void A_scene_that_opens_as_written_is_published(string view)
    {
        // The compared indicator at the fill's period when its dataset has it, else at its latest (or its only period);
        // the coarse level framed from afar, the fine one zoomed in; a place's own extent may give either.
        var (scenes, issues) = Load(File(Scene("ok", view)), (_, place) => place == "XX_1");

        Assert.Empty(issues.Issues);
        Assert.Equal("ok", Assert.Single(scenes!).Id);
    }

    [Fact]
    public void A_scatter_with_an_unknown_indicator_leaves_the_scene_out()
    {
        const string scatter = """{ "x": { "datasetId": "xx-a", "indicatorId": "a1" }, "y": { "datasetId": "xx-b", "indicatorId": "zz" }, "level": "lau" }""";
        var (scenes, issues) = Load(File(Scene("bad", GoodView, scatter)));

        Assert.Null(scenes);
        Assert.Contains("scatter y indicator 'zz'", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{ "scenes": [], "extra": 1 }""", "extra")]
    [InlineData("""{ "scenes": [ { "id": "x" } ] }""", "")]
    public void A_file_that_cannot_be_read_publishes_none_of_its_scenes_and_is_reported(string json, string named)
    {
        var (scenes, issues) = Load(json);

        Assert.Null(scenes);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal(IssueSeverity.Error, issue.Severity);
        Assert.StartsWith($"Scenes {ScenesPath}:", issue.Message, StringComparison.Ordinal);
        Assert.Contains(named, issue.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Bad_Id", GoodView, "scene id 'Bad_Id'")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "values": "change" }""", "'from' goes with")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "values": "fancy" }""", "'values' must be one of")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "bbox": [30, 43, 20, 48] }""", "'bbox'")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "place": "XX_1", "bbox": [20, 43, 30, 48] }""", "not both")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "overlays": ["grid", "grid"] }""", "listed twice")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "overlays": ["grid:x"] }""", "a measure goes in 'measures'")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "overlays": ["grid"], "measures": [{ "overlayId": "stations", "property": "pm25" }] }""", "which is not in 'overlays'")]
    [InlineData("a", """{ "level": "lau", "fill": { "datasetId": "xx-a", "indicatorId": "a1" }, "overlays": ["grid"], "measures": [{ "overlayId": "grid", "property": "a" }, { "overlayId": "grid", "property": "b" }] }""", "has two measures")]
    public void The_loader_rejects_a_scene_of_the_wrong_shape(string id, string view, string problem)
    {
        var ex = Assert.Throws<InvalidDataException>(() => SceneFiles.Load(ScenesPath, File(Scene(id, view)), Romanian));
        Assert.Contains(problem, ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_text_needs_its_romanian_next_to_the_english()
    {
        var json = File(Scene("a", GoodView)).Replace("\"ro\": \"RO Where?\"", "\"de\": \"Wo?\"", StringComparison.Ordinal);
        var ex = Assert.Throws<InvalidDataException>(() => SceneFiles.Load(ScenesPath, json, Romanian));
        Assert.Contains("'de' is not a catalog language", ex.Message, StringComparison.Ordinal);
    }

    /// <summary>The committed scenes pass every check against the published catalog, and their Romanian reaches the translations.</summary>
    [Fact]
    public void The_romanian_scenes_are_published_against_the_published_catalog()
    {
        var issues = new IssueLog();
        var scenes = CatalogScenes.Load(
            SceneFiles.EmbeddedFiles().Where(f => f.Path == "Countries/RO/scenes.json"), Published.Value, issues, TextTranslations.EmbeddedLanguages);

        Assert.Empty(issues.Issues);
        Assert.Equal(["waters-edge", "how-far-to-care", "register-and-map", "air-we-breathe", "public-money-per-person", "roads-being-built",
            "where-firms-are-born"], scenes!.Select(s => s.Id));
        Assert.All(scenes!, s => Assert.All(s.Caveats, c => Assert.False(string.IsNullOrWhiteSpace(c))));
        Assert.Null(scenes!.Single(s => s.Id == "air-we-breathe").Scatter);
        var romanian = Assert.Single(TextTranslations.Embedded, t => t.Language == "ro");
        Assert.All(scenes!.SelectMany(s => (string[])[s.Title, s.Question, s.LookFor, .. s.Caveats]), text => Assert.NotNull(romanian.Translate(text)));
    }

    /// <summary>
    /// The water's-edge scene comparing 2017 flood shares with 2015 density would open with density 2017 (God's Eye
    /// shows the compared layer at the fill's period when it has it), and one at the country level would open by county: both
    /// are left out. By county it opens as written.
    /// </summary>
    [Fact]
    public void A_romanian_scene_that_would_open_otherwise_is_reported()
    {
        var scene = CatalogScenes.Load(
            SceneFiles.EmbeddedFiles().Where(f => f.Path == "Countries/RO/scenes.json"), Published.Value, new IssueLog(), TextTranslations.EmbeddedLanguages)!
            .Single(s => s.Id == "waters-edge");
        var olderDensity = scene with { View = scene.View with { Compare = scene.View.Compare! with { Period = "2015" } } };
        var byCounty = scene with { View = scene.View with { Level = "nuts3" } };
        var byCountry = scene with { View = scene.View with { Level = "country" } };

        Assert.Equal(
            ["compare period '2015' is not the period God's Eye shows ('2017'): it shows the compared indicator at the fill's period when its dataset has it, else at its latest"],
            CatalogScenes.Problems(olderDensity, Published.Value));
        Assert.Equal(
            ["level 'country' is not the level God's Eye opens this scene at ('nuts3'): it frames the coarse boundary level from afar and the fine one zoomed in, at the levels the fill's dataset has"],
            CatalogScenes.Problems(byCountry, Published.Value));
        Assert.Empty(CatalogScenes.Problems(byCounty, Published.Value));
    }

    [Fact]
    public void The_scenes_file_is_not_read_as_a_dataset_spec()
    {
        Assert.Contains(SceneFiles.EmbeddedFiles(), f => f.Path == "Countries/RO/scenes.json");
        Assert.DoesNotContain(Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader.EmbeddedFiles(), f => f.Path.EndsWith("/scenes.json", StringComparison.Ordinal));
    }

    // ── scenes.schema.json in step with the records ──────────────────────────
    private static readonly Lazy<JsonObject> Schema = new(() => JsonNode.Parse(System.IO.File.ReadAllText(Path.Combine(
        RepoPaths.Root, "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Core", "Publishing", "scenes.schema.json")))!.AsObject());

    public static TheoryData<string, Type> Shapes => new()
    {
        { "", typeof(SceneFile) },
        { "scene", typeof(SceneSpecFile) },
        { "view", typeof(SceneView) },
        { "indicator", typeof(SceneIndicator) },
        { "scatter", typeof(SceneScatter) },
    };

    [Theory]
    [MemberData(nameof(Shapes))]
    public void The_schema_lists_the_members_and_required_members_of_each_record(string def, Type record)
    {
        var shape = def == "" ? Schema.Value : Schema.Value["$defs"]![def]!.AsObject();
        var parameters = record.GetConstructors().Single().GetParameters();
        var names = parameters.ToDictionary(p => p.Name!, p => JsonName(record, p), StringComparer.Ordinal);
        Assert.Equal(names.Values.Order(StringComparer.Ordinal), shape["properties"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            parameters.Where(p => !p.HasDefaultValue).Select(p => names[p.Name!]).Order(StringComparer.Ordinal),
            shape["required"]!.AsArray().Select(n => n!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.False(shape["additionalProperties"]!.GetValue<bool>());
    }

    [Fact]
    public void The_schema_allows_the_value_views_the_loader_allows_and_the_file_names_it()
    {
        Assert.Equal(SceneFiles.ValueViews, Schema.Value["$defs"]!["view"]!["properties"]!["values"]!["enum"]!.AsArray().Select(n => n!.GetValue<string>()));
        foreach (var (path, json) in SceneFiles.EmbeddedFiles())
        {
            Assert.Equal("../../Core/Publishing/scenes.schema.json", JsonNode.Parse(json)!["$schema"]!.GetValue<string>());
            Assert.NotNull(path);
        }
    }

    private static string JsonName(Type record, ParameterInfo parameter) =>
        record.GetProperty(parameter.Name!)?.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name
        ?? JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!);
}
