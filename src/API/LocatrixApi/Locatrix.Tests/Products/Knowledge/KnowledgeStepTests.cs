using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Knowledge;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Products.Links;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Knowledge;

/// <summary>
/// The knowledge step (ADR-0100) over a small catalog: which concept an indicator is in (the closest pattern, else what
/// it is made of), each kind of relation, what is left out and reported, themes, an unchanged rerun, and Romania's own
/// files against their schemas.
/// </summary>
public class KnowledgeStepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 22, 0, 0, 0, TimeSpan.Zero);
    private static readonly string Folder = Path.Combine(RepoPaths.Root, "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Products", "Knowledge");

    [Fact]
    public void The_closest_pattern_decides_and_the_rest_join_through_what_they_are_made_of()
    {
        var concepts = new[]
        {
            Concept("schools", [new("schools-*", "*")]),
            Concept("teachers", [new("schools-a", "teachers*")]),
        };
        DatasetInfo[] datasets =
        [
            Dataset("schools-a", Indicator("units"), Indicator("teachers"), Indicator("teachers_f")),
            Dataset("ratios", Indicator("teachers_per_1000"), Indicator("teachers_per_1000_f") with { PartOf = "teachers_per_1000" }, Indicator("other")),
        ];

        var match = ConceptMatcher.Match(concepts, datasets, [Ratios(("teachers_per_1000", new("schools-a", "teachers"), new("population", "people")))]);

        Assert.Equal("schools", match.Of[new("schools-a", "units")]);
        Assert.Equal("teachers", match.Of[new("schools-a", "teachers")]);
        Assert.Equal("teachers", match.Of[new("schools-a", "teachers_f")]);
        // A new ratio and its part: no pattern names them.
        Assert.Equal("teachers", match.Of[new("ratios", "teachers_per_1000")]);
        Assert.Equal("teachers", match.Of[new("ratios", "teachers_per_1000_f")]);
        Assert.Equal(2, match.Inherited);
        Assert.DoesNotContain(new IndicatorKey("ratios", "other"), match.Of.Keys);
        Assert.Empty(match.Unmatched);
        Assert.Empty(match.Ambiguous);
    }

    [Fact]
    public void Two_equally_close_concepts_and_a_pattern_without_a_match_are_named()
    {
        var concepts = new[] { Concept("first", [new("a", "n")]), Concept("second", [new("a", "n"), new("gone", "*")]) };

        var match = ConceptMatcher.Match(concepts, [Dataset("a", Indicator("n"))], []);

        Assert.Equal("first", match.Of[new("a", "n")]);
        Assert.Equal((new IndicatorKey("a", "n"), "first", "second"), Assert.Single(match.Ambiguous));
        Assert.Equal(("second", new ConceptPattern("gone", "*")), Assert.Single(match.Unmatched));
    }

    [Fact]
    public void The_file_joins_every_kind_of_relation_and_leaves_out_what_may_not_be_shown()
    {
        var (store, step, datasets) = Setup();

        var result = step.Run(datasets, BuildTime);

        Assert.DoesNotContain(result.Issues, i => i.Code == KnowledgeStep.InvalidCode);
        var file = Read(store);
        Assert.Equal(("XF", ContractVersion.Current), (file.CountryCode, file.SchemaVersion));
        Assert.Matches("^20261222-[0-9a-f]{8}$", file.Version);
        var teachers = file.Concepts.Single(c => c.Id == "teachers");
        Assert.Equal(["ratios/teachers_per_1000", "teachers/total"], teachers.Lead);
        Assert.Equal(["other/teachers", "ratios/teachers_per_1000", "teachers/total", "teachers/women"], teachers.Indicators);

        Assert.Equal(
            [KnowledgeRelationKinds.MadeFrom, KnowledgeRelationKinds.DividedBy, KnowledgeRelationKinds.PartOf, KnowledgeRelationKinds.SameThing, KnowledgeRelationKinds.GoesWith, KnowledgeRelationKinds.AskedWith],
            file.Relations.Select(g => g.Kind));
        Assert.Equal([new KnowledgeRelation("ratios/teachers_per_1000", "teachers/total")], Of(file, KnowledgeRelationKinds.MadeFrom));
        // A denominator that adds two lines names both.
        Assert.Equal(
            [new KnowledgeRelation("ratios/teachers_per_1000", "population/men"), new KnowledgeRelation("ratios/teachers_per_1000", "population/women")],
            Of(file, KnowledgeRelationKinds.DividedBy));
        Assert.Equal([new KnowledgeRelation("teachers/women", "teachers/total")], Of(file, KnowledgeRelationKinds.PartOf));
        Assert.Equal([new KnowledgeRelation("teachers/total", "other/teachers", "nuts3", Ref: "teachers-two-sources")], Of(file, KnowledgeRelationKinds.SameThing));
        // The justice × civic link, the one on an unpublished indicator and the other country's are not here.
        Assert.Equal([new KnowledgeRelation("ratios/teachers_per_1000", "votes/turnout", "nuts3", "2024", "2025")], Of(file, KnowledgeRelationKinds.GoesWith));
        Assert.Equal([new KnowledgeRelation("teachers/total", "votes/turnout", "nuts3", Ref: "teachers-turnout")], Of(file, KnowledgeRelationKinds.AskedWith));

        var leftOut = Assert.Single(result.Issues, i => i.Code == KnowledgeStep.LeftOutCode);
        Assert.Contains("goes-with: left out 1 naming an unpublished indicator, 1 that may not be shown together", leftOut.Message, StringComparison.Ordinal);
        // New data nobody has connected yet is seen.
        Assert.Contains(result.Issues, i => i.Code == KnowledgeStep.NoConceptCode && i.Context == "crimes");
        Assert.Equal(DatasetStatus.Published, result.Status);
        Assert.Equal((9, 7), (result.RowsRead, result.RowsPublished));

        var theme = Assert.Single(file.Themes);
        Assert.Equal(["teachers", "people"], theme.Steps.Select(s => s.Concept));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.KnowledgeFile).Text);
        using var instance = JsonDocument.Parse(store.Files[KnowledgeStep.FileOf("XF")]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void An_unchanged_rerun_keeps_the_file_and_a_changed_links_file_changes_the_fingerprint()
    {
        var (store, step, datasets) = Setup();
        step.Run(datasets, BuildTime);
        var bytes = store.Files[KnowledgeStep.FileOf("XF")];
        var before = step.Fingerprint(datasets);

        step.Run(datasets, BuildTime.AddDays(1));

        Assert.Same(bytes, store.Files[KnowledgeStep.FileOf("XF")]);
        store.Files[LinksStep.FileName] = [.. store.Files[LinksStep.FileName], (byte)'\n'];
        Assert.NotEqual(before.Other![LinksStep.FileName], step.Fingerprint(datasets).Other![LinksStep.FileName]);
        Assert.Equal(before.Other[ChecksStep.FileName], step.Fingerprint(datasets).Other![ChecksStep.FileName]);
    }

    [Fact]
    public void A_country_without_knowledge_files_still_gets_its_relations()
    {
        var (store, _, datasets) = Setup();
        var step = new KnowledgeStep(store, [new Pack()], [], [RatioSpec()], ["en"]);

        var result = step.Run(datasets, BuildTime);

        var file = Read(store);
        Assert.Empty(file.Concepts);
        Assert.Empty(file.Themes);
        Assert.Contains(file.Relations, g => g.Kind == KnowledgeRelationKinds.GoesWith);
        Assert.DoesNotContain(result.Issues, i => i.Code == KnowledgeStep.InvalidCode);
    }

    [Fact]
    public void Entries_with_a_problem_are_left_out_and_reported_by_name()
    {
        var concepts = """
            { "concepts": [
              { "id": "teachers", "name": { "en": "Teachers", "ro": "Profesori" }, "description": { "en": "Who teaches.", "ro": "Cine predă." }, "lead": [{ "dataset": "teachers", "indicator": "total" }] },
              { "id": "teachers", "name": { "en": "Again", "ro": "Iar" }, "description": { "en": "x", "ro": "x" }, "lead": [{ "dataset": "teachers", "indicator": "women" }] },
              { "id": "untranslated", "name": { "en": "Only English" }, "description": { "en": "x", "ro": "x" }, "lead": [{ "dataset": "other", "indicator": "teachers" }] },
              { "id": "never", "name": { "en": "Never", "ro": "Niciodată" }, "description": { "en": "x", "ro": "x" }, "lead": [{ "dataset": "crimes", "indicator": "rate" }, { "dataset": "votes", "indicator": "turnout" }] },
              { "id": "empty", "name": { "en": "Empty", "ro": "Gol" }, "description": { "en": "x", "ro": "x" }, "lead": [{ "dataset": "gone", "indicator": "*" }] }
            ] }
            """;
        var themes = """
            { "themes": [
              { "id": "one", "icon": "school", "title": { "en": "One", "ro": "Unu" }, "question": { "en": "What?", "ro": "Ce?" },
                "steps": [{ "concept": "teachers", "ask": { "en": "How many?", "ro": "Câți?" }, "none": { "en": "Withheld.", "ro": "Nu afișăm." } }, { "concept": "teachers", "ask": { "en": "Again?", "ro": "Iar?" }, "none": { "en": "No Romanian." } }, { "concept": "gone", "ask": { "en": "What?", "ro": "Ce?" } }] },
              { "id": "two", "icon": "school", "title": { "en": "Two", "ro": "Doi" }, "question": { "en": "What?", "ro": "Ce?" }, "steps": [{ "concept": "empty", "ask": { "en": "What?", "ro": "Ce?" } }] }
            ] }
            """;
        var (store, _, datasets) = Setup();
        var step = new KnowledgeStep(store, [new Pack()], [File(KnowledgeFiles.Concepts, concepts), File(KnowledgeFiles.Themes, themes)], [], ["en", "ro"]);

        var result = step.Run(datasets, BuildTime);

        var file = Read(store);
        Assert.Equal(["teachers"], file.Concepts.Select(c => c.Id));
        Assert.Equal(["one"], file.Themes.Select(t => t.Id));
        Assert.Equal(["teachers"], file.Themes[0].Steps.Select(s => s.Concept));
        Assert.Equal("Nu afișăm.", file.Themes[0].Steps[0].None!["ro"]);
        string[] expected = ["listed twice", "concept 'untranslated'", "Concept 'never' is left out", "theme 'one', step 2", "theme 'one', step 3", "'gone' is not a published concept", "theme 'two'"];
        Assert.All(expected, text => Assert.Contains(result.Issues, i => i.Code == KnowledgeStep.InvalidCode && i.Message.Contains(text, StringComparison.Ordinal)));
        Assert.Contains(result.Issues, i => i.Code == KnowledgeStep.PatternCode && i.Message.Contains("gone/*", StringComparison.Ordinal));
        Assert.Equal(DatasetStatus.Failed, result.Status);
    }

    [Fact]
    public void An_unreadable_file_is_an_error_and_the_rest_is_still_joined()
    {
        var (store, _, datasets) = Setup();
        store.Files[LinksStep.FileName] = "{ not json"u8.ToArray();
        var step = new KnowledgeStep(store, [new Pack()], [File(KnowledgeFiles.Concepts, """{ "concept": [] }""")], [RatioSpec()], ["en"]);

        var result = step.Run(datasets, BuildTime);

        Assert.Equal(2, result.Issues.Count(i => i.Code == KnowledgeStep.InvalidCode));
        Assert.Contains(Read(store).Relations, g => g.Kind == KnowledgeRelationKinds.MadeFrom);
        Assert.DoesNotContain(Read(store).Relations, g => g.Kind == KnowledgeRelationKinds.GoesWith);
    }

    [Fact]
    public void Romanias_files_are_embedded_match_their_schemas_and_every_theme_names_known_concepts()
    {
        var files = KnowledgeFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)]);

        Assert.Equal([KnowledgeFiles.Concepts, KnowledgeFiles.Themes, ContentFiles.Correlations], files.Select(ContentFiles.NameOf));
        foreach (var file in files.Take(2))
        {
            var name = ContentFiles.NameOf(file).Replace(".json", ".schema.json", StringComparison.Ordinal);
            using var schema = JsonDocument.Parse(System.IO.File.ReadAllText(Path.Combine(Folder, name)));
            using var document = JsonDocument.Parse(file.Json);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(document.RootElement));
            Assert.Equal($"../../../Products/Knowledge/{name}", document.RootElement.GetProperty("$schema").GetString());
        }

        var concepts = ContentFiles.Read<ConceptsContentFile>(files[0]).Concepts;
        var ids = concepts.Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        Assert.Equal(concepts.Count, ids.Count);
        Assert.All(concepts, c => Assert.Equal(["en", "ro"], c.Name.Keys.Order(StringComparer.Ordinal)));
        Assert.All(ContentFiles.Read<ThemesContentFile>(files[1]).Themes.SelectMany(t => t.Steps), s => Assert.Contains(s.Concept, ids));
    }

    private static IReadOnlyList<KnowledgeRelation> Of(KnowledgeArtifact file, string kind) => file.Relations.Single(g => g.Kind == kind).Relations;

    private static KnowledgeArtifact Read(MemoryStore store) => JsonSerializer.Deserialize<KnowledgeArtifact>(store.Files[KnowledgeStep.FileOf("XF")], Web)!;

    private static ContentFileText File(string name, string json) => new("XF", $"Countries/XF/Content/{name}", json);

    private static ConceptEntry Concept(string id, IReadOnlyList<ConceptPattern> lead) =>
        new(id, new Dictionary<string, string> { ["en"] = id }, new Dictionary<string, string> { ["en"] = id }, lead);

    private static IndicatorDefinition Indicator(string id) => IndicatorPairsTests.Indicator(id);

    private static DatasetInfo Dataset(string id, params IndicatorDefinition[] indicators) => IndicatorPairsTests.Dataset(id, indicators);

    private static RatioDatasetSpec Ratios(params (string Id, InputIndicator Numerator, InputIndicator Denominator)[] ratios) =>
        new("ratios", "Ratios", "", "ratios", [], TemporalResolution.Annual, "yearly",
            [.. ratios.Select(r => new RatioDefinition(Indicator(r.Id), new RatioOperand(r.Numerator), new RatioOperand(r.Denominator), 1000, p => p, "same period"))]);

    private static RatioDatasetSpec RatioSpec() => Ratios(("teachers_per_1000", new("teachers", "total"), new("population", "men", ["women"])));

    private static (MemoryStore Store, KnowledgeStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup()
    {
        var store = new MemoryStore();
        DatasetInfo[] datasets =
        [
            Dataset("teachers", Indicator("total"), Indicator("women") with { PartOf = "total" }),
            Dataset("other", Indicator("teachers")),
            Dataset("population", Indicator("men"), Indicator("women")),
            Dataset("ratios", Indicator("teachers_per_1000")),
            Dataset("crimes", Indicator("rate") with { Sensitivity = IndicatorSensitivity.Justice }),
            Dataset("votes", Indicator("turnout") with { Sensitivity = IndicatorSensitivity.Civic }),
        ];
        static object Side(string dataset, string indicator, string period) => new { datasetId = dataset, indicatorId = indicator, period };
        static object Link(object x, object y) => new { x, y, n = 42, pearsonR = 0.7, spearmanRho = 0.7, controls = Array.Empty<object>() };
        object Level(string country, params object[] links) =>
            new { countryCode = country, level = "nuts3", indicatorsTested = 4, pairsTested = 4, pairsStrong = 3, controls = Array.Empty<object>(), links };
        store.Files[LinksStep.FileName] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            schemaVersion = ContractVersion.Current,
            generatedAt = BuildTime,
            levels = new[]
            {
                Level("XF",
                    Link(Side("ratios", "teachers_per_1000", "2024"), Side("votes", "turnout", "2025")),
                    Link(Side("crimes", "rate", "2024"), Side("votes", "turnout", "2025")),
                    Link(Side("retired", "rate", "2024"), Side("votes", "turnout", "2025"))),
                Level("XG", Link(Side("teachers", "total", "2024"), Side("votes", "turnout", "2025"))),
            },
        });
        store.Files[ChecksStep.FileName] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            schemaVersion = ContractVersion.Current,
            generatedAt = BuildTime,
            findings = new[]
            {
                new
                {
                    id = "teachers-two-sources", countryCode = "XF", title = "", description = "", level = "nuts3",
                    a = Side("teachers", "total", "2025"), b = Side("other", "teachers", "2025"), summary = (object?)null, tests = Array.Empty<object>(),
                },
            },
        });
        var concepts = """
            { "concepts": [
              { "id": "teachers", "name": { "en": "Teachers" }, "description": { "en": "Who teaches." },
                "lead": [{ "dataset": "ratios", "indicator": "teachers*" }, { "dataset": "teachers", "indicator": "total" }],
                "indicators": [{ "dataset": "other", "indicator": "teachers" }] },
              { "id": "people", "name": { "en": "People" }, "description": { "en": "Who lives here." }, "lead": [{ "dataset": "population", "indicator": "*" }] }
            ] }
            """;
        var themes = """
            { "themes": [ { "id": "school", "icon": "school", "title": { "en": "School" }, "question": { "en": "What is school like?" },
              "steps": [{ "concept": "teachers", "ask": { "en": "How many teachers?" } }, { "concept": "people", "ask": { "en": "How many people?" } }] } ] }
            """;
        var examples = """
            { "correlations": [ { "id": "teachers-turnout", "title": { "en": "t" }, "question": { "en": "q" }, "level": "nuts3", "lookFor": { "en": "l" },
              "x": { "ref": { "datasetId": "teachers", "indicatorId": "total" }, "period": "2025" }, "y": { "ref": { "datasetId": "votes", "indicatorId": "turnout" }, "period": "2025" } } ] }
            """;
        var step = new KnowledgeStep(store, [new Pack()],
            [File(KnowledgeFiles.Concepts, concepts), File(KnowledgeFiles.Themes, themes), File(ContentFiles.Correlations, examples)], [RatioSpec()], ["en"]);
        return (store, step, datasets);
    }

    private sealed class Pack : ICountryPack
    {
        public string Code => "XF";

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => "Fictland";

        public string Adjective => "Fictlandic";

        public string SpecsFolder => "Countries/XF/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<CategoryInfo> Categories => [];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => throw new NotSupportedException();

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) => throw new NotSupportedException();
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
