using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>The catalog split (ADR-0044): core, details and texts per language, written together and read back as one.</summary>
public class CatalogFilesTests
{
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Splits_the_catalog_into_core_details_and_texts_and_reads_it_back_as_one()
    {
        var catalog = Catalog();
        var files = CatalogFiles.Serialize(catalog);

        Assert.Equal(
            ["catalog-texts/ro.json", "catalog-texts/ro.details.json", "catalog-descriptions/pop.json", "catalog-descriptions/pop.ro.json",
             "catalog-descriptions/empty.json", "catalog-descriptions/empty.ro.json", "catalog-details.json", "catalog.json"],
            files.Select(f => f.Path));
        var core = Text(files, "catalog.json");
        Assert.DoesNotContain("notes", core, StringComparison.Ordinal);
        Assert.DoesNotContain("sourceUrls", core, StringComparison.Ordinal);
        Assert.DoesNotContain("\"texts\"", core, StringComparison.Ordinal);
        Assert.DoesNotContain("description\":\"Residents on 1 January.", core, StringComparison.Ordinal);
        Assert.DoesNotContain("\n", core, StringComparison.Ordinal); // compact
        Assert.Contains("\"schemaVersion\":4", core, StringComparison.Ordinal);
        Assert.Contains("Județ", Text(files, "catalog-texts/ro.json"), StringComparison.Ordinal); // no \u escapes

        var coreTexts = JsonSerializer.Deserialize<CatalogTexts>(Bytes(files, "catalog-texts/ro.json"), Web)!;
        var detailTexts = JsonSerializer.Deserialize<CatalogTexts>(Bytes(files, "catalog-texts/ro.details.json"), Web)!;
        Assert.Equal(("ro", CatalogTextsPart.Core, BuildTime), (coreTexts.Language, coreTexts.Part, coreTexts.GeneratedAt));
        // A text of both files (a title also used as a note) is in the core part only.
        Assert.Equal(["County", "Population"], coreTexts.Texts.Keys);
        Assert.Equal(["Counted on 1 January.", "Residents on 1 January."], detailTexts.Texts.Keys);

        // Each dataset's descriptions (wave 15 amendment): every one in English, only the differing translations.
        var english = JsonSerializer.Deserialize<CatalogDescriptions>(Bytes(files, "catalog-descriptions/pop.json"), Web)!;
        Assert.Equal((ContractVersion.Current, BuildTime, "pop", (string?)null), (english.SchemaVersion, english.GeneratedAt, english.DatasetId, english.Language));
        Assert.Equal(["share", "total"], english.Descriptions.Keys); // sorted by id
        Assert.Equal("Residents on 1 January.", english.Descriptions["total"]);
        Assert.Contains("\"language\":null", Text(files, "catalog-descriptions/pop.json"), StringComparison.Ordinal);
        var romanian = JsonSerializer.Deserialize<CatalogDescriptions>(Bytes(files, "catalog-descriptions/pop.ro.json"), Web)!;
        Assert.Equal("ro", romanian.Language);
        Assert.Equal(new Dictionary<string, string> { ["total"] = "Rezidenți la 1 ianuarie." }, romanian.Descriptions);
        Assert.Empty(JsonSerializer.Deserialize<CatalogDescriptions>(Bytes(files, "catalog-descriptions/empty.ro.json"), Web)!.Descriptions);

        var details = JsonSerializer.Deserialize<CatalogDetails>(Bytes(files, "catalog-details.json"), Web)!;
        Assert.Equal(BuildTime, details.GeneratedAt);
        Assert.Equal(2, details.Datasets.Count);
        var entry = details.Datasets[0];
        Assert.Equal("pop", entry.Id);
        Assert.Equal(["https://example.org/pop.csv"], entry.SourceUrls);
        Assert.Equal(["Counted on 1 January.", "Population"], entry.Notes);
        Assert.Equal([new IndicatorDetails("total", "Residents on 1 January."), new IndicatorDetails("share", "Share of the country.")], entry.Indicators);
        Assert.Equal(["Measured hourly."], Assert.Single(details.Overlays).Notes);
        Assert.Null(details.Overlays[0].Indicators);
        Assert.DoesNotContain("\"indicators\":null", Text(files, "catalog-details.json"), StringComparison.Ordinal);

        var store = new MemoryStore();
        foreach (var (path, bytes) in files)
        {
            store.Write(path, bytes);
        }

        var read = CatalogFiles.Read(store.Read, store.List)!;
        Assert.Equal(catalog.Datasets[0].Provenance.Notes, read.Datasets[0].Provenance.Notes);
        Assert.Equal(catalog.Datasets[0].Provenance.SourceUrls, read.Datasets[0].Provenance.SourceUrls);
        Assert.Equal(catalog.Overlays![0].Provenance.Notes, read.Overlays![0].Provenance.Notes);
        Assert.Equal(["Residents on 1 January.", "Share of the country."], read.Datasets[0].Indicators.Select(i => i.Description));
        Assert.Equal(catalog.Texts!["ro"].OrderBy(kv => kv.Key, StringComparer.Ordinal), read.Texts!["ro"].OrderBy(kv => kv.Key, StringComparer.Ordinal));
    }

    [Fact]
    public void Writes_the_unit_forms_in_the_core_and_the_core_texts_only_and_reads_them_back()
    {
        var forms = new Dictionary<string, IReadOnlyDictionary<string, string>> { ["units"] = new Dictionary<string, string> { ["one"] = "unit" } };
        var ro = new Dictionary<string, IReadOnlyDictionary<string, string>>
        {
            ["units"] = new Dictionary<string, string> { ["one"] = "unitate", ["few"] = "unități", ["other"] = "de unități" },
        };
        var catalog = Catalog() with
        {
            UnitForms = forms,
            LanguageUnitForms = new Dictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>> { ["ro"] = ro },
        };

        var files = CatalogFiles.Serialize(catalog);

        Assert.Contains("\"unitForms\":{\"units\":{\"one\":\"unit\"}}", Text(files, "catalog.json"), StringComparison.Ordinal);
        Assert.Equal(ro["units"], JsonSerializer.Deserialize<CatalogTexts>(Bytes(files, "catalog-texts/ro.json"), Web)!.UnitForms!["units"]);
        Assert.DoesNotContain("unitForms", Text(files, "catalog-texts/ro.details.json"), StringComparison.Ordinal);
        // Without forms (older data, or none) the member is left out, not written as null.
        Assert.DoesNotContain("unitForms", Text(CatalogFiles.Serialize(Catalog()), "catalog.json"), StringComparison.Ordinal);
        Assert.DoesNotContain("unitForms", Text(CatalogFiles.Serialize(Catalog()), "catalog-texts/ro.json"), StringComparison.Ordinal);

        var store = new MemoryStore();
        foreach (var (path, bytes) in files)
        {
            store.Write(path, bytes);
        }

        var read = CatalogFiles.Read(store.Read, store.List)!;
        Assert.Equal("unit", read.UnitForms!["units"]["one"]);
        Assert.Equal("de unități", read.LanguageUnitForms!["ro"]["units"]["other"]);
    }

    [Fact]
    public void Reads_the_single_file_of_schema_version_1_once()
    {
        const string legacy = """
            {"schemaVersion":1,"generatedAt":"2026-12-01T00:00:00+00:00","countries":[],"sources":[],
             "datasets":[{"id":"pop","title":"Population","description":"","category":"demographics","tags":[],"sourceIds":[],
               "countryCode":"XX","geoLevels":[],"temporalResolution":"annual","updateFrequency":"","periods":[],"indicators":[],
               "entityCount":1,"observationCount":1,"status":"published","version":"20261201-aaaaaaaa",
               "observationsPath":"datasets/pop/observations.json",
               "provenance":{"sourceUrls":["https://example.org/a"],"retrievedAt":"2026-12-01T00:00:00+00:00",
                 "sourceUpdatedAt":null,"geographyEdition":"test","notes":["Old note."]}}],
             "overlays":null,"categories":null,"texts":{"ro":{"Old note.":"Notă veche."}}}
            """;
        var store = new MemoryStore();
        store.Write("catalog.json", Encoding.UTF8.GetBytes(legacy));

        var read = CatalogFiles.Read(store.Read, store.List)!;

        Assert.Equal(1, read.SchemaVersion);
        Assert.Equal(["https://example.org/a"], read.Datasets[0].Provenance.SourceUrls);
        Assert.Equal(["Old note."], read.Datasets[0].Provenance.Notes);
        Assert.Equal("Notă veche.", read.Texts!["ro"]["Old note."]);
    }

    [Fact]
    public void Reads_the_descriptions_of_a_core_of_schema_version_2_once()
    {
        const string core = """
            {"schemaVersion":2,"generatedAt":"2026-12-01T00:00:00+00:00","countries":[],"sources":[],
             "datasets":[{"id":"pop","title":"Population","description":"","category":"demographics","tags":[],"sourceIds":[],
               "countryCode":"XX","geoLevels":[],"temporalResolution":"annual","updateFrequency":"","periods":[],
               "indicators":[{"id":"total","name":"Population","description":"Residents on 1 January.","unit":"persons",
                 "aggregation":"sum","decimals":0,"derivedLevels":[]}],
               "entityCount":1,"observationCount":1,"status":"published","version":"20261201-aaaaaaaa",
               "observationsPath":"datasets/pop/observations.json",
               "provenance":{"retrievedAt":"2026-12-01T00:00:00+00:00","sourceUpdatedAt":null,"geographyEdition":"test"}}],
             "overlays":null,"categories":null}
            """;
        const string details = """
            {"schemaVersion":2,"generatedAt":"2026-12-01T00:00:00+00:00",
             "datasets":[{"id":"pop","sourceUrls":["https://example.org/a"],"notes":["Old note."]}],"overlays":[]}
            """;
        var store = new MemoryStore();
        store.Write("catalog.json", Encoding.UTF8.GetBytes(core));
        store.Write("catalog-details.json", Encoding.UTF8.GetBytes(details));

        var read = CatalogFiles.Read(store.Read, store.List)!;

        Assert.Equal("Residents on 1 January.", Assert.Single(read.Datasets[0].Indicators).Description);
        Assert.Equal(["Old note."], read.Datasets[0].Provenance.Notes);
        // Written again, the description moves to the details.
        var written = CatalogFiles.Serialize(read with { SchemaVersion = PublishedCatalog.CurrentSchemaVersion });
        Assert.DoesNotContain("Residents", Text(written, "catalog.json"), StringComparison.Ordinal);
        Assert.Contains("Residents", Text(written, "catalog-details.json"), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(ContractVersion.Previous)]
    [InlineData(ContractVersion.Current)]
    public void Reads_a_catalog_of_the_contract_before_and_of_the_current_one(int version)
    {
        var store = new MemoryStore();
        store.Write("catalog.json", Encoding.UTF8.GetBytes(Core(version)));
        store.Write("catalog-details.json", Encoding.UTF8.GetBytes($$"""
            {"schemaVersion":{{version}},"generatedAt":"2026-12-01T00:00:00+00:00",
             "datasets":[{"id":"pop","sourceUrls":[],"notes":["A note."],"indicators":[]}],"overlays":[]}
            """));

        var read = CatalogFiles.Read(store.Read, store.List)!;

        Assert.Equal(version, read.SchemaVersion);
        Assert.Equal(["A note."], read.Datasets[0].Provenance.Notes);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(ContractVersion.Current + 1)]
    public void Refuses_a_catalog_of_an_unknown_version_rather_than_misreading_it(int version)
    {
        var store = new MemoryStore();
        store.Write("catalog.json", Encoding.UTF8.GetBytes(Core(version)));

        var error = Assert.Throws<InvalidDataException>(() => CatalogFiles.Read(store.Read, store.List));
        Assert.Contains($"schema version {version}", error.Message, StringComparison.Ordinal);
    }

    private static string Core(int version) => $$$"""
        {"schemaVersion":{{{version}}},"generatedAt":"2026-12-01T00:00:00+00:00","countries":[],"sources":[],
         "datasets":[{"id":"pop","title":"Population","description":"","category":"demographics","tags":[],"sourceIds":[],
           "countryCode":"XX","geoLevels":[],"temporalResolution":"annual","updateFrequency":"","periods":[],"indicators":[],
           "entityCount":1,"observationCount":1,"status":"published","version":"20261201-aaaaaaaa",
           "observationsPath":"datasets/pop/observations.json",
           "provenance":{"retrievedAt":"2026-12-01T00:00:00+00:00","sourceUpdatedAt":null,"geographyEdition":"test"}}],
         "overlays":null,"categories":null}
        """;

    [Fact]
    public void An_entry_missing_from_the_details_gets_no_notes_rather_than_failing()
    {
        var store = new MemoryStore();
        foreach (var (path, bytes) in CatalogFiles.Serialize(Catalog()))
        {
            store.Write(path, bytes);
        }

        store.Delete("catalog-details.json");
        var read = CatalogFiles.Read(store.Read, store.List)!;

        Assert.Empty(read.Datasets[0].Provenance.Notes);
        Assert.Empty(read.Datasets[0].Provenance.SourceUrls);
        Assert.Equal("", read.Datasets[0].Indicators[0].Description);
    }

    [Fact]
    public void Publishing_an_unchanged_catalog_keeps_every_file_and_a_new_one_rewrites_all_with_one_time()
    {
        var store = new MemoryStore();
        var publisher = new ArtifactPublisher(store);
        Assert.True(publisher.PublishCatalog(Catalog()));
        var first = store.Files.Where(f => f.Key.StartsWith("catalog", StringComparison.Ordinal)).ToDictionary();

        Assert.False(publisher.PublishCatalog(Catalog() with { GeneratedAt = BuildTime.AddDays(1) }));
        Assert.All(first, f => Assert.Same(f.Value, store.Files[f.Key]));

        // A changed note rewrites every file, all with the new time.
        var changed = Catalog() with { GeneratedAt = BuildTime.AddDays(2) };
        changed = changed with { Datasets = [changed.Datasets[0] with { Provenance = changed.Datasets[0].Provenance with { Notes = ["New."] } }, changed.Datasets[1]] };
        Assert.True(publisher.PublishCatalog(changed));
        foreach (var path in first.Keys)
        {
            using var doc = JsonDocument.Parse(store.Files[path]);
            Assert.Equal(BuildTime.AddDays(2), doc.RootElement.GetProperty("generatedAt").GetDateTimeOffset());
        }

        // Without translations, the texts files of the earlier build go: no file of another build stays.
        Assert.True(publisher.PublishCatalog(changed with { Texts = null }));
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("catalog-texts/", StringComparison.Ordinal));
        Assert.DoesNotContain("catalog-descriptions/pop.ro.json", store.Files.Keys);

        // A dataset gone takes its descriptions with it; the unchanged catalog then keeps every file.
        var fewer = changed with { Texts = null, Datasets = [changed.Datasets[0]] };
        Assert.True(publisher.PublishCatalog(fewer));
        Assert.Equal(["catalog-descriptions/pop.json"], store.Files.Keys.Where(k => k.StartsWith("catalog-descriptions/", StringComparison.Ordinal)));
        Assert.False(publisher.PublishCatalog(fewer with { GeneratedAt = BuildTime.AddDays(3) }));
    }

    [Fact]
    public void The_published_files_are_of_one_build_and_the_details_list_every_entry()
    {
        using var core = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "catalog.json")));
        using var details = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "catalog-details.json")));
        var generatedAt = core.RootElement.GetProperty("generatedAt").GetString();
        Assert.Equal(PublishedCatalog.CurrentSchemaVersion, core.RootElement.GetProperty("schemaVersion").GetInt32());
        Assert.Equal(generatedAt, details.RootElement.GetProperty("generatedAt").GetString());
        foreach (var file in Directory.GetFiles(Path.Combine(RepoPaths.PublishedData, "catalog-texts"), "*.json")
            .Concat(Directory.GetFiles(Path.Combine(RepoPaths.PublishedData, "catalog-descriptions"), "*.json")))
        {
            using var texts = JsonDocument.Parse(File.ReadAllBytes(file));
            Assert.Equal(generatedAt, texts.RootElement.GetProperty("generatedAt").GetString());
        }

        static IEnumerable<string?> Ids(JsonElement root, string member) =>
            root.TryGetProperty(member, out var list) && list.ValueKind == JsonValueKind.Array
                ? list.EnumerateArray().Select(e => e.GetProperty("id").GetString())
                : [];
        Assert.Equal(Ids(core.RootElement, "datasets"), Ids(details.RootElement, "datasets"));
        Assert.Equal(Ids(core.RootElement, "overlays"), Ids(details.RootElement, "overlays"));
        // Every dataset has its English descriptions file, describing every indicator the details describe.
        foreach (var dataset in details.RootElement.GetProperty("datasets").EnumerateArray())
        {
            var id = dataset.GetProperty("id").GetString()!;
            using var descriptions = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "catalog-descriptions", $"{id}.json")));
            var described = descriptions.RootElement.GetProperty("descriptions");
            foreach (var indicator in dataset.GetProperty("indicators").EnumerateArray())
            {
                Assert.Equal(indicator.GetProperty("description").GetString(),
                    described.GetProperty(indicator.GetProperty("id").GetString()!).GetString());
            }
        }
    }

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static PublishedCatalog Catalog()
    {
        var indicator = new IndicatorDefinition("total", "Population", "Residents on 1 January.", "persons", "sum", 0, []);
        var share = new IndicatorDefinition("share", "Share", "Share of the country.", "percent", "none", 1, []);
        var dataset = new DatasetInfo("pop", "Population", "", "demographics", [], [], "XX", [], "annual", "", [], [indicator, share], 1, 1,
            DatasetStatus.Published, "20261204-aaaaaaaa", "datasets/pop/observations.json",
            new Provenance(["https://example.org/pop.csv"], BuildTime, null, "test", ["Counted on 1 January.", "Population"]));
        var overlay = new OverlayInfo("stations", "Stations", "", "environment", "XX", OverlayGeometry.Point, [], "2026", 1,
            DatasetStatus.Published, "20261204-bbbbbbbb", "overlays/stations/features.geojson", [], new OverlayStyle(),
            new Provenance([], BuildTime, null, "test", ["Measured hourly."]));
        var country = new CountryInfo("XX", "Testland", "test", [new GeoLevelInfo("nuts3", "County", true)], "geo/XX/entities.json",
            new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        var empty = dataset with { Id = "empty", Indicators = [share], ObservationsPath = "datasets/empty/observations.json" };
        return new PublishedCatalog(PublishedCatalog.CurrentSchemaVersion, BuildTime, [country], [], [dataset, empty], [overlay],
            Texts: new Dictionary<string, IReadOnlyDictionary<string, string>>
            {
                ["ro"] = new Dictionary<string, string>
                {
                    ["County"] = "Județ",
                    ["Population"] = "Populație",
                    ["Counted on 1 January."] = "Numărată la 1 ianuarie.",
                    ["Residents on 1 January."] = "Rezidenți la 1 ianuarie.",
                },
            });
    }

    private static byte[] Bytes(IReadOnlyList<(string Path, byte[] Bytes)> files, string path) => files.Single(f => f.Path == path).Bytes;

    private static string Text(IReadOnlyList<(string Path, byte[] Bytes)> files, string path) => Encoding.UTF8.GetString(Bytes(files, path));

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal)).Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
