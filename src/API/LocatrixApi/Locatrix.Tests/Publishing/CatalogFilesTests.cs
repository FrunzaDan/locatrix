using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Publishing;

/// <summary>The catalog split (ADR-0044): core, details and texts per language, written together and read back as one.</summary>
public class CatalogFilesTests
{
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Splits_the_catalog_into_core_details_and_texts_and_reads_it_back_as_one()
    {
        var catalog = Catalog();
        var files = CatalogFiles.Serialize(catalog);

        Assert.Equal(["catalog-texts/ro.json", "catalog-texts/ro.details.json", "catalog-details.json", "catalog.json"], files.Select(f => f.Path));
        var core = Text(files, "catalog.json");
        Assert.DoesNotContain("notes", core, StringComparison.Ordinal);
        Assert.DoesNotContain("sourceUrls", core, StringComparison.Ordinal);
        Assert.DoesNotContain("\"texts\"", core, StringComparison.Ordinal);
        Assert.DoesNotContain("\n", core, StringComparison.Ordinal); // compact
        Assert.Contains("\"schemaVersion\":2", core, StringComparison.Ordinal);
        Assert.Contains("Județ", Text(files, "catalog-texts/ro.json"), StringComparison.Ordinal); // no \u escapes

        var coreTexts = JsonSerializer.Deserialize<CatalogTexts>(Bytes(files, "catalog-texts/ro.json"), Web)!;
        var detailTexts = JsonSerializer.Deserialize<CatalogTexts>(Bytes(files, "catalog-texts/ro.details.json"), Web)!;
        Assert.Equal(("ro", CatalogTextsPart.Core, BuildTime), (coreTexts.Language, coreTexts.Part, coreTexts.GeneratedAt));
        // A text of both files (a title also used as a note) is in the core part only.
        Assert.Equal(["County", "Population"], coreTexts.Texts.Keys);
        Assert.Equal(["Counted on 1 January."], detailTexts.Texts.Keys);

        var details = JsonSerializer.Deserialize<CatalogDetails>(Bytes(files, "catalog-details.json"), Web)!;
        Assert.Equal(BuildTime, details.GeneratedAt);
        var entry = Assert.Single(details.Datasets);
        Assert.Equal("pop", entry.Id);
        Assert.Equal(["https://example.org/pop.csv"], entry.SourceUrls);
        Assert.Equal(["Counted on 1 January.", "Population"], entry.Notes);
        Assert.Equal(["Measured hourly."], Assert.Single(details.Overlays).Notes);

        var store = new MemoryStore();
        foreach (var (path, bytes) in files)
        {
            store.Write(path, bytes);
        }

        var read = CatalogFiles.Read(store.Read, store.List)!;
        Assert.Equal(catalog.Datasets[0].Provenance.Notes, read.Datasets[0].Provenance.Notes);
        Assert.Equal(catalog.Datasets[0].Provenance.SourceUrls, read.Datasets[0].Provenance.SourceUrls);
        Assert.Equal(catalog.Overlays![0].Provenance.Notes, read.Overlays![0].Provenance.Notes);
        Assert.Equal(catalog.Texts!["ro"].OrderBy(kv => kv.Key, StringComparer.Ordinal), read.Texts!["ro"].OrderBy(kv => kv.Key, StringComparer.Ordinal));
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
        changed = changed with { Datasets = [changed.Datasets[0] with { Provenance = changed.Datasets[0].Provenance with { Notes = ["New."] } }] };
        Assert.True(publisher.PublishCatalog(changed));
        foreach (var path in first.Keys)
        {
            using var doc = JsonDocument.Parse(store.Files[path]);
            Assert.Equal(BuildTime.AddDays(2), doc.RootElement.GetProperty("generatedAt").GetDateTimeOffset());
        }

        // Without translations, the texts files of the earlier build go: no file of another build stays.
        Assert.True(publisher.PublishCatalog(changed with { Texts = null }));
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("catalog-texts/", StringComparison.Ordinal));
    }

    [Fact]
    public void The_published_files_are_of_one_build_and_the_details_list_every_entry()
    {
        using var core = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "catalog.json")));
        using var details = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "catalog-details.json")));
        var generatedAt = core.RootElement.GetProperty("generatedAt").GetString();
        Assert.Equal(PublishedCatalog.CurrentSchemaVersion, core.RootElement.GetProperty("schemaVersion").GetInt32());
        Assert.Equal(generatedAt, details.RootElement.GetProperty("generatedAt").GetString());
        foreach (var file in Directory.GetFiles(Path.Combine(RepoPaths.PublishedData, "catalog-texts"), "*.json"))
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
    }

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static PublishedCatalog Catalog()
    {
        var dataset = new DatasetInfo("pop", "Population", "", "demographics", [], [], "XX", [], "annual", "", [], [], 1, 1,
            DatasetStatus.Published, "20261204-aaaaaaaa", "datasets/pop/observations.json",
            new Provenance(["https://example.org/pop.csv"], BuildTime, null, "test", ["Counted on 1 January.", "Population"]));
        var overlay = new OverlayInfo("stations", "Stations", "", "environment", "XX", OverlayGeometry.Point, [], "2026", 1,
            DatasetStatus.Published, "20261204-bbbbbbbb", "overlays/stations/features.geojson", [], new OverlayStyle(),
            new Provenance([], BuildTime, null, "test", ["Measured hourly."]));
        var country = new CountryInfo("XX", "Testland", "test", [new GeoLevelInfo("nuts3", "County", true)], "geo/XX/entities.json",
            new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        return new PublishedCatalog(PublishedCatalog.CurrentSchemaVersion, BuildTime, [country], [], [dataset], [overlay],
            Texts: new Dictionary<string, IReadOnlyDictionary<string, string>>
            {
                ["ro"] = new Dictionary<string, string>
                {
                    ["County"] = "Județ",
                    ["Population"] = "Populație",
                    ["Counted on 1 January."] = "Numărată la 1 ianuarie.",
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
