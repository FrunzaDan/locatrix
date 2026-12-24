using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Content;

/// <summary>
/// Country content as published data (ADR-0063): the committed files load and match their schemas, the schemas and the
/// records agree, a valid file is published whole, an entry with an unknown id is left out and reported, and the
/// published files match the generated schemas.
/// </summary>
public partial class ContentStepTests
{
    private static readonly string Folder = Path.Combine(
        RepoPaths.Root, "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Products", "Content");

    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    private static readonly DateTimeOffset BuildTime = new(2026, 12, 6, 12, 0, 0, TimeSpan.Zero);

    [Fact]
    public void The_committed_files_are_embedded_and_match_their_schemas()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]);

        Assert.Equal(
            ["Countries/RO/Content/dashboard.json", "Countries/RO/Content/correlations.json", "Countries/RO/Content/groups.json", "Countries/RO/Content/gaps.json",
             "Countries/RO/Content/events.json"],
            files.Where(f => ContentFiles.ViewIdOf(f) is null).Select(f => f.Path));
        foreach (var file in files)
        {
            var view = ContentFiles.ViewIdOf(file) is not null;
            var name = view ? "view.schema.json" : ContentFiles.NameOf(file).Replace(".json", ".schema.json", StringComparison.Ordinal);
            using var schema = JsonDocument.Parse(File.ReadAllText(Path.Combine(Folder, name)));
            using var document = JsonDocument.Parse(file.Json);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(document.RootElement));
            Assert.Equal($"{(view ? "../" : "")}../../../Products/Content/{name}", document.RootElement.GetProperty("$schema").GetString());
        }

        Assert.Equal(236, ContentFiles.Read<CorrelationsContentFile>(files[1]).Correlations.Count);
        Assert.Equal(38, ContentFiles.Read<GroupsContentFile>(files[2]).Groups.Count);
        Assert.Equal(21, ContentFiles.Read<GapsContentFile>(files[3]).Gaps.Count);
    }

    /// <summary>
    /// Romania's examples as editors keep them (moved from the web app's specs with the examples, ADR-0063): every theme
    /// has examples; the 45° line exactly for the two-source theme, in 2D and without a % change; no view twice; enough
    /// hard questions, in 2D and 3D, each saying it is about places, not people; ask and point (no coefficient or
    /// percentage in any text, in any language); at least 17 Groups examples, a categorical grouping with its period.
    /// </summary>
    [Fact]
    public void Romanias_examples_ask_and_point_and_cover_every_theme()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]);
        var all = ContentFiles.Read<CorrelationsContentFile>(files[1]).Correlations;
        var groups = ContentFiles.Read<GroupsContentFile>(files[2]).Groups;
        var gaps = ContentFiles.Read<GapsContentFile>(files[3]).Gaps;
        var themes = typeof(CorrelationThemes).GetFields().Select(f => (string)f.GetRawConstantValue()!).ToList();

        Assert.All(all, e => Assert.Contains(e.Theme, themes));
        Assert.All(themes, t => Assert.True(all.Count(e => e.Theme == t) >= 2, t));
        Assert.All(all, e => Assert.Equal(e.Theme == CorrelationThemes.TwoSources, e.Line == CorrelationLines.Identity));
        Assert.All(all.Where(e => e.Line is not null), e => Assert.True(e.Z is null && e.YFrom is null && e.XFrom is null, e.Id));
        var views = all.Select(e => JsonSerializer.Serialize(new { e.X, e.Y, e.Z, e.Level, e.YFrom, e.XFrom })).ToList();
        Assert.Equal(views.Count, views.Distinct(StringComparer.Ordinal).Count());
        var hard = all.Where(e => e.Theme == CorrelationThemes.HardQuestions).ToList();
        Assert.True(hard.Count >= 8);
        Assert.Contains(hard, e => e.Z is null);
        Assert.Contains(hard, e => e.Z is not null);
        Assert.All(hard, e => Assert.Contains(e.Caveats ?? [], c => c["en"].Contains("places, not people", StringComparison.OrdinalIgnoreCase)));
        var texts = all.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? []))
            .Concat(groups.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? [])))
            .Concat(gaps.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? [])));
        Assert.All(texts.SelectMany(t => t.Values), t => Assert.DoesNotMatch(@"(\br|ρ|R²)\s*[=≈<>]|\d\s*%", t));
        Assert.True(groups.Count >= 17);
        Assert.All(groups.Where(g => g.ByIndicator is not null), g => Assert.Matches(@"^\d{4}", g.ByIndicator!.Period));
        Assert.All(gaps, e => Assert.Contains(e.Theme, themes));
        Assert.All(gaps, e => Assert.NotEmpty(e.Caveats ?? []));
        var gapViews = gaps.Select(e => JsonSerializer.Serialize(new { e.Indicator, e.Level, e.CatchUp, e.Measure, e.Period, e.From, e.Change })).ToList();
        Assert.Equal(gapViews.Count, gapViews.Distinct(StringComparer.Ordinal).Count());
    }

    /// <summary>
    /// Romania's Gaps examples (wave 21) are the four links checked on published data in wave 20, and two of firms (wave 24 W):
    /// every one names a published, ranked indicator at a level its dataset is published at, so the content step keeps them all.
    /// </summary>
    [Fact]
    public void Romanias_gaps_examples_name_published_ranked_indicators()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Where(f => ContentFiles.NameOf(f) == ContentFiles.Gaps).ToList();
        var store = new Store();

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files).Run(RepoPaths.Catalog.Datasets, BuildTime);

        Assert.Empty(result.Issues);
        var examples = Read<ContentExamplesArtifact>(store, "content/RO.examples.ro.json");
        Assert.Equal(21, examples.Gaps!.Count);
        Assert.Subset(examples.Gaps!.Select(e => e.Id).ToHashSet(StringComparer.Ordinal),
            new HashSet<string>(["gdp-per-inhabitant-counties-catch-up", "own-revenue-municipalities-catch-up", "unemployment-counties-catch-up", "gdp-total-counties-spread",
             "firms-per-1000-municipalities-spread", "firms-staff-counties-catch-up"], StringComparer.Ordinal));
        Assert.Empty(examples.Correlations);
        Assert.Equal("Recuperează județele mai sărace?", examples.Gaps!.Single(e => e.Id == "gdp-per-inhabitant-counties-catch-up").Title);
    }

    public static TheoryData<string, string, Type> Shapes => new()
    {
        { "dashboard.schema.json", "", typeof(DashboardContentFile) },
        { "dashboard.schema.json", "kpi", typeof(ContentKpi) },
        { "dashboard.schema.json", "ranking", typeof(ContentRanking) },
        { "dashboard.schema.json", "indicator", typeof(ContentIndicator) },
        { "correlations.schema.json", "", typeof(CorrelationsContentFile) },
        { "correlations.schema.json", "correlation", typeof(CorrelationEntry) },
        { "correlations.schema.json", "axis", typeof(ContentAxis) },
        { "correlations.schema.json", "combine", typeof(AxisCombine) },
        { "groups.schema.json", "", typeof(GroupsContentFile) },
        { "groups.schema.json", "groups", typeof(GroupsEntry) },
        { "gaps.schema.json", "", typeof(GapsContentFile) },
        { "gaps.schema.json", "gaps", typeof(GapsEntry) },
        { "gaps.schema.json", "indicator", typeof(ContentIndicator) },
        { "events.schema.json", "", typeof(EventsContentFile) },
        { "events.schema.json", "event", typeof(ContentEvent) },
        { "view.schema.json", "", typeof(ViewContentFile) },
        { "view.schema.json", "figure", typeof(ContentFigure) },
        { "view.schema.json", "indicator", typeof(ContentIndicator) },
    };

    /// <summary>
    /// Romania's key events (ADR-0093): each cites an official https page, all pass the step's checks and are published
    /// oldest first in content/RO.json.
    /// </summary>
    [Fact]
    public void Romanias_key_events_are_published_oldest_first()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Where(f => ContentFiles.NameOf(f) == ContentFiles.Events).ToList();
        var store = new Store();

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files).Run([], BuildTime);

        Assert.Empty(result.Issues);
        var events = Read<CountryContentArtifact>(store, "content/RO.json").Events!;
        Assert.Equal(["nato", "leu-redenomination", "eu", "covid-19", "schengen-air-sea", "schengen"], events.Select(e => e.Id));
        Assert.Equal(["2004-03-29", "2005-07-01", "2007-01-01", "2020-03-16", "2024-03-31", "2025-01-01"], events.Select(e => e.Date));
        Assert.Equal("Aderarea la UE", events[2].Label["ro"]);
    }

    /// <summary>ADR-0070: <c>events</c> is an additive optional member, left out of content/&lt;CC&gt;.json without an events file.</summary>
    [Fact]
    public void A_country_without_an_events_file_publishes_no_events_member()
    {
        var store = new Store();
        Step(store, Correlation("ok", "people", "2024")).Run([Dataset("xf-people", "people")], BuildTime);

        using var file = JsonDocument.Parse(store.Files["content/XF.json"]);
        Assert.False(file.RootElement.TryGetProperty("events", out _));
    }

    [Theory]
    [InlineData("\"date\": \"2007-02-30\"", "date '2007-02-30' is not a day written yyyy-MM-dd")]
    [InlineData("\"date\": \"2007\"", "date '2007' is not a day written yyyy-MM-dd")]
    [InlineData("\"sourceUrl\": \"http://example.org\"", "sourceUrl 'http://example.org' is not an https address")]
    [InlineData("\"icon\": \"Flag\"", "icon 'Flag' is not an icon name")]
    [InlineData("\"label\": { \"en\": \"Joined\" }", "label needs its 'ro' text")]
    [InlineData("\"id\": \"a\"", "id 'a' is listed twice")]
    public void A_key_event_with_a_problem_is_left_out_and_reported(string member, string problem)
    {
        var store = new Store();
        var bad = Event("bad", "2010-05-01");
        var name = member[1..member.IndexOf('"', 1)];
        bad = System.Text.RegularExpressions.Regex.Replace(bad, $"\"{name}\": (\"[^\"]*\"|\\{{[^}}]*\\}})", member.Replace("$", "$$", StringComparison.Ordinal));
        var step = new ContentStep(store, [new Pack()],
        [
            new("XF", "Countries/XF/Content/events.json", $"{{\"events\": [{Event("b", "2012-01-01")}, {Event("a", "2009-01-01")}, {bad}]}}"),
        ]);

        var result = step.Run([], BuildTime);

        var issue = Assert.Single(result.Issues);
        Assert.Contains("Countries/XF/Content/events.json: event", issue.Message, StringComparison.Ordinal);
        Assert.Contains(problem, issue.Message, StringComparison.Ordinal);
        Assert.Equal(["a", "b"], Read<CountryContentArtifact>(store, "content/XF.json").Events!.Select(e => e.Id));
    }

    [Theory]
    [MemberData(nameof(Shapes))]
    public void The_schemas_list_the_members_and_required_members_of_each_record(string file, string def, Type record)
    {
        var root = JsonNode.Parse(File.ReadAllText(Path.Combine(Folder, file)))!.AsObject();
        var shape = def == "" ? root : root["$defs"]![def]!.AsObject();
        var parameters = record.GetConstructors().Single().GetParameters();
        string Name(ParameterInfo p) =>
            record.GetProperty(p.Name!)?.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name ?? JsonNamingPolicy.CamelCase.ConvertName(p.Name!);

        Assert.Equal(parameters.Select(Name).Order(StringComparer.Ordinal), shape["properties"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            parameters.Where(p => !p.HasDefaultValue).Select(Name).Order(StringComparer.Ordinal),
            shape["required"]!.AsArray().Select(n => n!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.False(shape["additionalProperties"]!.GetValue<bool>());
    }

    [Fact]
    public void A_valid_file_is_published_whole_and_named_by_the_catalog()
    {
        var store = new Store();
        var step = Step(store, Correlation("ok", "people", "2024"));

        var result = step.Run([Dataset("xf-people", "people")], BuildTime);

        Assert.Equal(DatasetStatus.Published, result.Status);
        Assert.Empty(result.Issues);
        Assert.Equal((4, 4), (result.RowsRead, result.RowsPublished));
        var content = Read<CountryContentArtifact>(store, "content/XF.json");
        Assert.Equal((CountryContentArtifact.CurrentSchemaVersion, "XF", "xf"), (content.SchemaVersion, content.CountryCode, content.Collation));
        Assert.Equal(new Dictionary<string, string> { ["en"] = "content/XF.examples.en.json", ["ro"] = "content/XF.examples.ro.json" }, content.Examples);
        Assert.StartsWith("20261206-", content.Version, StringComparison.Ordinal);
        Assert.Equal("Provinces", content.LevelPlurals["nuts3"]["en"]);
        Assert.Equal("Provincii", content.LevelPlurals["nuts3"]["ro"]);
        Assert.Equal("people", Assert.Single(content.Kpis).Ref.IndicatorId);
        Assert.Equal(RankingMode.Growth, Assert.Single(content.Rankings).Mode);
        var examples = Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json");
        Assert.Equal(("XF", "en"), (examples.CountryCode, examples.Language));
        Assert.Equal("ok", Assert.Single(examples.Correlations).Id);
        Assert.Empty(examples.Groups);

        var country = new CountryInfo("XF", "Fictland", "e", [], "geo/XF/entities.json", new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        Assert.Equal("content/XF.json", step.WithCountryFile(country, new BusinessLogic.Core.Publishing.ArtifactPublisher(store)).Content);
    }

    /// <summary>
    /// ADR-0065: one examples file per catalog language, each text a plain string of that language, so a tab reads its
    /// language only; the one-file examples of the contract before are deleted.
    /// </summary>
    [Fact]
    public void The_examples_are_published_once_per_language_with_plain_texts()
    {
        var store = new Store();
        store.Write("content/XF.examples.json", "{}"u8.ToArray());
        var step = Step(store, Correlation("ok", "people", "2024"));

        step.Run([Dataset("xf-people", "people")], BuildTime);

        Assert.Equal(["content/XF.examples.en.json", "content/XF.examples.ro.json", "content/XF.json"], store.Files.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(["content/XF.json", "content/XF.examples.en.json", "content/XF.examples.ro.json"], step.Files);
        var en = Assert.Single(Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json").Correlations);
        var ro = Assert.Single(Read<ContentExamplesArtifact>(store, "content/XF.examples.ro.json").Correlations);
        Assert.Equal(("Q?", "L", "C"), (en.Question, en.LookFor, Assert.Single(en.Caveats!)));
        Assert.Equal(("Î?", "L", "C"), (ro.Question, ro.LookFor, Assert.Single(ro.Caveats!)));
        using var file = JsonDocument.Parse(store.Files["content/XF.examples.ro.json"]);
        var published = file.RootElement.GetProperty("correlations")[0];
        Assert.Equal((JsonValueKind.String, "ro"), (published.GetProperty("title").ValueKind, file.RootElement.GetProperty("language").GetString()));
    }

    /// <summary>
    /// The headline indicators are the content's (ADR-0065: the catalog no longer carries them): every tile and ranking of
    /// Romania's dashboard names a dataset and indicator of the published catalog.
    /// </summary>
    [Fact]
    public void Romanias_dashboard_names_published_indicators()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]).Where(f => ContentFiles.NameOf(f) == ContentFiles.Dashboard).ToList();
        var store = new Store();

        var result = new ContentStep(store, [new RomaniaPack(null!, null!, null!)], files).Run(RepoPaths.Catalog.Datasets, BuildTime);

        Assert.Empty(result.Issues);
        var content = Read<CountryContentArtifact>(store, "content/RO.json");
        Assert.Equal(4, content.Kpis.Count);
        Assert.Equal(4, content.Rankings.Count);
    }

    /// <summary>
    /// ADR-0070: <c>gaps</c> is an additive optional member. A country with a Gaps file publishes it in every
    /// language's examples file (texts plain, members left out keep the tab's defaults); a country without one publishes
    /// the examples file without the member, as before, with the same <c>schemaVersion</c>.
    /// </summary>
    [Fact]
    public void The_gaps_examples_are_an_optional_member_of_the_examples_file()
    {
        var with = new Store();
        StepWithGaps(with, Gaps("ok", "\"catchUp\": true, \"from\": \"2023\", \"change\": \"diff\"")).Run([Dataset("xf-people", "people")], BuildTime);
        var without = new Store();
        Step(without, Correlation("ok", "people", "2024")).Run([Dataset("xf-people", "people")], BuildTime);

        var en = Read<ContentExamplesArtifact>(with, "content/XF.examples.en.json");
        var ro = Read<ContentExamplesArtifact>(with, "content/XF.examples.ro.json");
        Assert.Equal(ContentExamplesArtifact.CurrentSchemaVersion, ro.SchemaVersion);
        var example = Assert.Single(ro.Gaps!);
        Assert.Equal(("ok", "Î?", "nuts3", true, "2023", GapsChanges.Difference), (example.Id, example.Question, example.Level, example.CatchUp, example.From, example.Change));
        Assert.Equal(("Q?", (string?)null, (string?)null), (Assert.Single(en.Gaps!).Question, example.Measure, example.Period));
        using var file = JsonDocument.Parse(with.Files["content/XF.examples.en.json"]);
        var published = file.RootElement.GetProperty("gaps")[0];
        Assert.False(published.TryGetProperty("measure", out _));
        Assert.Equal(JsonValueKind.String, published.GetProperty("title").ValueKind);
        using var old = JsonDocument.Parse(without.Files["content/XF.examples.en.json"]);
        Assert.False(old.RootElement.TryGetProperty("gaps", out _));
        Assert.Equal(ContentExamplesArtifact.CurrentSchemaVersion, old.RootElement.GetProperty("schemaVersion").GetInt32());
    }

    [Theory]
    [InlineData("\"measure\": \"mean\"", "unknown measure 'mean'")]
    [InlineData("\"change\": \"pct\"", "from and change need catchUp")]
    [InlineData("\"catchUp\": false", "catchUp is true or left out")]
    [InlineData("\"catchUp\": true, \"from\": \"2024\"", "from period '2024' is the latest of dataset 'xf-people'")]
    [InlineData("\"period\": \"2019\"", "indicator period '2019' is not a period of dataset 'xf-people'")]
    [InlineData("\"theme\": \"sport\"", "unknown theme 'sport'")]
    public void A_gaps_example_with_a_problem_is_left_out_and_reported(string members, string problem)
    {
        var store = new Store();

        var result = StepWithGaps(store, Gaps("ok", "\"measure\": \"gini\""), Gaps("bad", members)).Run([Dataset("xf-people", "people")], BuildTime);

        var issue = Assert.Single(result.Issues);
        Assert.Contains("Countries/XF/Content/gaps.json: example 'bad' is left out", issue.Message, StringComparison.Ordinal);
        Assert.Contains(problem, issue.Message, StringComparison.Ordinal);
        Assert.Equal("ok", Assert.Single(Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json").Gaps!).Id);
    }

    /// <summary>The Gaps tab never offers a sensitive or categorical indicator (ADR-0048), so no example may name one.</summary>
    [Fact]
    public void A_gaps_example_of_a_sensitive_or_categorical_indicator_is_left_out()
    {
        var store = new Store();
        var dataset = Dataset("xf-people", "people") with
        {
            Indicators = [new IndicatorDefinition("people", "people", "", "persons", Aggregation.Sum, 0, [], Sensitivity: IndicatorSensitivity.Civic)],
        };

        var result = StepWithGaps(store, Gaps("bad", "")).Run([dataset], BuildTime);

        Assert.Contains("indicator 'people' is sensitive (civic); places are never ranked by it", Assert.Single(result.Issues).Message, StringComparison.Ordinal);
        Assert.Empty(Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json").Gaps!);
    }

    [Fact]
    public void Unchanged_content_keeps_its_version()
    {
        var store = new Store();
        Step(store, Correlation("ok", "people", "2024")).Run([Dataset("xf-people", "people")], BuildTime);
        var first = Read<CountryContentArtifact>(store, "content/XF.json").Version;

        Step(store, Correlation("ok", "people", "2024")).Run([Dataset("xf-people", "people")], BuildTime.AddDays(1));

        Assert.Equal(first, Read<CountryContentArtifact>(store, "content/XF.json").Version);
    }

    [Theory]
    [InlineData("people", "2019", "x period '2019' is not a period of dataset 'xf-people'")]
    [InlineData("births", "2024", "x indicator 'births' is not an indicator of dataset 'xf-people'")]
    public void An_entry_with_an_unknown_id_is_left_out_and_reported(string indicator, string period, string problem)
    {
        var store = new Store();
        var step = Step(store, Correlation("ok", "people", "2024"), Correlation("bad", indicator, period));

        var result = step.Run([Dataset("xf-people", "people")], BuildTime);

        Assert.Equal(DatasetStatus.Failed, result.Status);
        var issue = Assert.Single(result.Issues);
        Assert.Equal((IssueSeverity.Error, ContentStep.InvalidCode), (issue.Severity, issue.Code));
        Assert.Contains("Countries/XF/Content/correlations.json: example 'bad' is left out", issue.Message, StringComparison.Ordinal);
        Assert.Contains(problem, issue.Message, StringComparison.Ordinal);
        Assert.Equal((5, 4), (result.RowsRead, result.RowsPublished));
        Assert.Equal("ok", Assert.Single(Read<ContentExamplesArtifact>(store, "content/XF.examples.ro.json").Correlations).Id);
    }

    /// <summary>ADR-0092: a computed axis names a known operation and a second indicator published at the level and period.</summary>
    [Theory]
    [InlineData("\"op\": \"over\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"area\" }", null)]
    [InlineData("\"op\": \"share\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"people\" }, \"period\": \"2023\"", null)]
    [InlineData("\"op\": \"minus\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"people\" }", null)]
    [InlineData("\"op\": \"times\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"area\" }", "x combine: unknown op 'times'")]
    [InlineData("\"op\": \"over\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"births\" }", "x combine.with indicator 'births' is not an indicator of dataset 'xf-people'")]
    [InlineData("\"op\": \"over\", \"with\": { \"datasetId\": \"xf-none\", \"indicatorId\": \"area\" }", "x combine.with dataset 'xf-none' is not in the catalog for XF")]
    [InlineData("\"op\": \"over\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"area\" }, \"period\": \"2019\"", "x combine.with period '2019' is not a period of dataset 'xf-people'")]
    [InlineData("\"op\": \"minus\", \"with\": { \"datasetId\": \"xf-people\", \"indicatorId\": \"area\" }", "x combine: minus needs one unit, not 'persons' and 'km2'")]
    public void A_computed_axis_is_checked_against_the_catalog(string combine, string? problem)
    {
        var store = new Store();
        var example = Correlation("combined", "people", "2024")
            .Replace("\"period\": \"2024\" },\n  \"y\"", $"\"period\": \"2024\", \"combine\": {{ {combine} }} }},\n  \"y\"", StringComparison.Ordinal);
        Assert.Contains("combine", example, StringComparison.Ordinal);
        var dataset = Dataset("xf-people", "people") with
        {
            Indicators = [.. Dataset("xf-people", "people").Indicators, new IndicatorDefinition("area", "area", "", "km2", Aggregation.Sum, 0, [])],
        };

        var result = Step(store, Correlation("ok", "people", "2024"), example).Run([dataset], BuildTime);

        if (problem is null)
        {
            Assert.Empty(result.Issues);
            var published = Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json").Correlations.Single(e => e.Id == "combined");
            Assert.NotNull(published.X.Combine);
        }
        else
        {
            Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
            Assert.Equal("ok", Assert.Single(Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json").Correlations).Id);
        }
    }

    /// <summary>An example's X may show a % change (<c>xFrom</c>), checked like <c>yFrom</c>.</summary>
    [Theory]
    [InlineData("2023", null)]
    [InlineData("2019", "xFrom period '2019' is not a period of dataset 'xf-people'")]
    public void An_examples_x_change_start_is_a_period_of_its_dataset(string from, string? problem)
    {
        var store = new Store();
        var example = Correlation("changed", "people", "2024")
            .Replace("\"level\": \"nuts3\"", $"\"xFrom\": \"{from}\", \"level\": \"nuts3\"", StringComparison.Ordinal);

        var result = Step(store, Correlation("ok", "people", "2024"), example).Run([Dataset("xf-people", "people")], BuildTime);

        var published = Read<ContentExamplesArtifact>(store, "content/XF.examples.en.json").Correlations;
        if (problem is null)
        {
            Assert.Empty(result.Issues);
            Assert.Equal(from, published.Single(e => e.Id == "changed").XFrom);
        }
        else
        {
            Assert.Contains(problem, Assert.Single(result.Issues).Message, StringComparison.Ordinal);
            Assert.DoesNotContain(published, e => e.Id == "changed");
        }
    }

    [Fact]
    public void A_missing_dataset_text_or_level_leaves_its_entry_out()
    {
        var store = new Store();
        var dashboard = Dashboard().Replace("\"nuts3\": {", "\"nuts2\": {", StringComparison.Ordinal)
            .Replace(", \"ro\": \"Populație\"", "", StringComparison.Ordinal);
        var step = new ContentStep(store, [new Pack()], [new("XF", "Countries/XF/Content/dashboard.json", dashboard)]);

        var result = step.Run([], BuildTime);

        Assert.Equal(3, result.Issues.Count);
        Assert.Contains(result.Issues, i => i.Message.Contains("level plural 'nuts2' is left out: level plural: level 'nuts2' is not a level of XF", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Message.Contains("label needs its 'ro' text", StringComparison.Ordinal)
            && i.Message.Contains("indicator dataset 'xf-people' is not in the catalog for XF", StringComparison.Ordinal));
        var content = Read<CountryContentArtifact>(store, "content/XF.json");
        Assert.Empty(content.LevelPlurals);
        Assert.Empty(content.Kpis);
        Assert.Null(content.Examples);
    }

    [Fact]
    public void A_file_that_cannot_be_read_is_reported_and_not_published()
    {
        var store = new Store();
        var step = new ContentStep(store, [new Pack()], [new("XF", "Countries/XF/Content/groups.json", "{\"groups\": [], \"extra\": 1}")]);

        var result = step.Run([], BuildTime);

        var issue = Assert.Single(result.Issues);
        Assert.StartsWith("Content file Countries/XF/Content/groups.json:", issue.Message, StringComparison.Ordinal);
        Assert.EndsWith("Nothing of it is published.", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_published_files_match_the_generated_schemas()
    {
        var store = new Store();
        StepWithGaps(store, Gaps("ok", "\"catchUp\": true, \"change\": \"pct\", \"measure\": \"cv\", \"period\": \"2023\", \"caveats\": [{ \"en\": \"C\", \"ro\": \"C\" }]"))
            .Run([Dataset("xf-people", "people")], BuildTime);
        var schemas = ArtifactSchemas.Build().ToDictionary(s => s.FileName, s => s.Text);

        foreach (var (path, schema) in new[]
        {
            ("content/XF.json", ArtifactSchemas.ContentFile),
            ("content/XF.examples.en.json", ArtifactSchemas.ContentExamplesFile),
            ("content/XF.examples.ro.json", ArtifactSchemas.ContentExamplesFile),
        })
        {
            Assert.Equal(schema, PublishedArtifactTests.SchemaFor(path));
            using var document = JsonDocument.Parse(schemas[schema]);
            using var file = JsonDocument.Parse(store.Files[path]);
            Assert.Empty(new JsonSchemaValidator(document.RootElement).Validate(file.RootElement));
        }
    }

    private static ContentStep Step(IArtifactStore store, params string[] correlations) => new(store, [new Pack()],
    [
        new("XF", "Countries/XF/Content/dashboard.json", Dashboard()),
        new("XF", "Countries/XF/Content/correlations.json", $"{{\"correlations\": [{string.Join(", ", correlations)}]}}"),
    ]);

    private static ContentStep StepWithGaps(IArtifactStore store, params string[] gaps) => new(store, [new Pack()],
    [
        new("XF", "Countries/XF/Content/dashboard.json", Dashboard()),
        new("XF", "Countries/XF/Content/correlations.json", $"{{\"correlations\": [{Correlation("c", "people", "2024")}]}}"),
        new("XF", "Countries/XF/Content/gaps.json", $"{{\"gaps\": [{string.Join(", ", gaps)}]}}"),
    ]);

    /// <summary>A Gaps example of <c>xf-people/people</c> at nuts3 with the extra <paramref name="members"/> (JSON, without a leading comma).</summary>
    private static string Gaps(string id, string members) => $$"""
        {
          "id": "{{id}}",
          "title": { "en": "T", "ro": "T" }, "question": { "en": "Q?", "ro": "Î?" },
          "indicator": { "datasetId": "xf-people", "indicatorId": "people" },
          "level": "nuts3", "lookFor": { "en": "L", "ro": "L" }{{(members == "" ? "" : ", " + members)}}
        }
        """;

    private static string Event(string id, string date) => $$"""
        {
          "id": "{{id}}", "date": "{{date}}", "label": { "en": "Joined", "ro": "Aderare" }, "icon": "flag",
          "sourceName": "Union", "sourceUrl": "https://example.org/union"
        }
        """;

    private static string Dashboard() => """
        {
          "collation": "xf",
          "levelPlurals": { "nuts3": { "en": "Provinces", "ro": "Provincii" } },
          "kpis": [{ "ref": { "datasetId": "xf-people", "indicatorId": "people" }, "label": { "en": "Population", "ro": "Populație" }, "icon": "group", "lag": 10 }],
          "rankings": [{ "ref": { "datasetId": "xf-people", "indicatorId": "people" }, "title": { "en": "Growth", "ro": "Creștere" }, "mode": "growth", "lag": 1 }]
        }
        """;

    private static string Correlation(string id, string indicator, string period) => $$"""
        {
          "id": "{{id}}", "theme": "people",
          "title": { "en": "T", "ro": "T" }, "question": { "en": "Q?", "ro": "Î?" },
          "x": { "ref": { "datasetId": "xf-people", "indicatorId": "{{indicator}}" }, "period": "{{period}}" },
          "y": { "ref": { "datasetId": "xf-people", "indicatorId": "people" }, "period": "2024" },
          "level": "nuts3", "lookFor": { "en": "L", "ro": "L" }, "caveats": [{ "en": "C", "ro": "C" }]
        }
        """;

    private static DatasetInfo Dataset(string id, string indicator) =>
        new(id, id, "", "demographics", [], ["test"], "XF", [GeoLevels.Nuts3], TemporalResolution.Annual, "yearly", ["2023", "2024"],
            [new IndicatorDefinition(indicator, indicator, "", "persons", Aggregation.Sum, 0, [])], 0, 0,
            DatasetStatus.Published, "v1", $"datasets/{id}/observations.json", new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []));

    private static T Read<T>(Store store, string path) =>
        JsonSerializer.Deserialize<T>(store.Files[path], WebJson)!;

    private sealed class Pack : ICountryPack
    {
        public string Code => "XF";

        public string Name => "Fictland";

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Adjective => "Fictlandic";

        public string SpecsFolder => "Countries/XF/Specs";

        public string TranslationsFolder => "Localisation";

        public string ContentFolder => "Countries/XF/Content";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<CategoryInfo> Categories => [];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => throw new NotSupportedException();

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) =>
            [new(GeoLevels.Country, "Country", false), new(GeoLevels.Nuts3, "Province", false), new(GeoLevels.Lau, "Town", false)];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }

    private sealed class Store : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        /// <summary>A folder read where <see cref="Files"/> has nothing (the published data); never written.</summary>
        public string? Published { get; init; }

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath)
            ?? (Published is not null && File.Exists(Path.Combine(Published, relativePath)) ? File.ReadAllBytes(Path.Combine(Published, relativePath)) : null);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith($"{relativeDirectory}/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/', StringComparison.Ordinal))];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
