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
public class ContentStepTests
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
            ["Countries/RO/Content/dashboard.json", "Countries/RO/Content/correlations.json", "Countries/RO/Content/groups.json"],
            files.Select(f => f.Path));
        foreach (var file in files)
        {
            var name = ContentFiles.NameOf(file).Replace(".json", ".schema.json", StringComparison.Ordinal);
            using var schema = JsonDocument.Parse(File.ReadAllText(Path.Combine(Folder, name)));
            using var document = JsonDocument.Parse(file.Json);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(document.RootElement));
            Assert.Equal($"../../../Products/Content/{name}", document.RootElement.GetProperty("$schema").GetString());
        }

        Assert.Equal(78, ContentFiles.Read<CorrelationsContentFile>(files[1]).Correlations.Count);
        Assert.Equal(5, ContentFiles.Read<GroupsContentFile>(files[2]).Groups.Count);
    }

    /// <summary>
    /// Romania's examples as editors keep them (moved from the web app's specs with the examples, ADR-0063): every theme
    /// has examples; the 45° line exactly for the two-source theme, in 2D and without a % change; no view twice; enough
    /// hard questions, in 2D and 3D, each saying it is about places, not people; ask and point (no coefficient or
    /// percentage in any text, in any language); four to six Groups examples, a categorical grouping with its period.
    /// </summary>
    [Fact]
    public void Romanias_examples_ask_and_point_and_cover_every_theme()
    {
        var files = ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]);
        var all = ContentFiles.Read<CorrelationsContentFile>(files[1]).Correlations;
        var groups = ContentFiles.Read<GroupsContentFile>(files[2]).Groups;
        var themes = typeof(CorrelationThemes).GetFields().Select(f => (string)f.GetRawConstantValue()!).ToList();

        Assert.All(all, e => Assert.Contains(e.Theme, themes));
        Assert.All(themes, t => Assert.True(all.Count(e => e.Theme == t) >= 2, t));
        Assert.All(all, e => Assert.Equal(e.Theme == CorrelationThemes.TwoSources, e.Line == CorrelationLines.Identity));
        Assert.All(all.Where(e => e.Line is not null), e => Assert.True(e.Z is null && e.YFrom is null, e.Id));
        var views = all.Select(e => JsonSerializer.Serialize(new { e.X, e.Y, e.Z, e.Level, e.YFrom })).ToList();
        Assert.Equal(views.Count, views.Distinct(StringComparer.Ordinal).Count());
        var hard = all.Where(e => e.Theme == CorrelationThemes.HardQuestions).ToList();
        Assert.True(hard.Count >= 8);
        Assert.Contains(hard, e => e.Z is null);
        Assert.Contains(hard, e => e.Z is not null);
        Assert.All(hard, e => Assert.Contains(e.Caveats ?? [], c => c["en"].Contains("places, not people", StringComparison.OrdinalIgnoreCase)));
        var texts = all.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? []))
            .Concat(groups.SelectMany(e => new[] { e.Title, e.Question, e.LookFor }.Concat(e.Caveats ?? [])));
        Assert.All(texts.SelectMany(t => t.Values), t => Assert.DoesNotMatch(@"(\br|ρ|R²)\s*[=≈<>]|\d\s*%", t));
        Assert.InRange(groups.Count, 4, 6);
        Assert.All(groups.Where(g => g.ByIndicator is not null), g => Assert.Matches(@"^\d{4}", g.ByIndicator!.Period));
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
        { "groups.schema.json", "", typeof(GroupsContentFile) },
        { "groups.schema.json", "groups", typeof(GroupsEntry) },
    };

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
        Assert.Equal(3, content.Kpis.Count);
        Assert.Equal(4, content.Rankings.Count);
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
        Step(store, Correlation("ok", "people", "2024")).Run([Dataset("xf-people", "people")], BuildTime);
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

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith($"{relativeDirectory}/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/', StringComparison.Ordinal))];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
