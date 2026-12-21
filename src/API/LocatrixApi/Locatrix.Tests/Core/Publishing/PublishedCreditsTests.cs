using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// Published observation files and overlay GeoJSON carry their credits as top-level members, in the shape and English
/// wording of the web app's JSON downloads (ADR-0025, 2026-12-04 amendment).
/// </summary>
public sealed class PublishedCreditsTests : IDisposable
{
    private readonly string dir = Path.Combine(Path.GetTempPath(), "locatrix-credits-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(dir))
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void Dataset_credits_list_each_source_once_with_the_computed_notes_and_the_disclaimer()
    {
        var issues = new IssueLog();
        var draft = Draft(
            ["eurostat", "ins-tempo", "eurostat"],
            [
                new IndicatorDefinition("population", "Population", "", "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3, GeoLevels.Country]),
                new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 1, [GeoLevels.Country]),
                new IndicatorDefinition("per_10k", "Doctors per 10,000", "", "per 10,000", Aggregation.None, 1, [], "doctors ÷ population × 10,000"),
                new IndicatorDefinition("plain", "Plain", "", "persons", Aggregation.Sum, 0, []),
            ]);

        var credits = PublishedCredits.ForDataset(draft, SourceRegistry.All, RomaniaCatalogContent.LevelNames, issues);

        Assert.Equal("Source: Eurostat · Source: INS (www.insse.ro), TEMPO-Online", credits.Attribution);
        Assert.Null(credits.Licence);
        Assert.Equal(["eurostat", "ins-tempo"], credits.Sources.Select(s => s.Id));
        Assert.Equal(SourceRegistry.Eurostat.Licence, credits.Sources[0].Licence);
        var content = Assert.Single(credits.Contents);
        Assert.Equal(("dataset", "test", "Test dataset"), (content.Type, content.Id, content.Title));
        Assert.Equal(["eurostat", "ins-tempo", "eurostat"], content.Sources);
        Assert.Equal(
        [
            "Population: County, Country values computed by Locatrix as sums of smaller areas",
            "Rate: Country values computed by Locatrix from smaller areas",
            "Doctors per 10,000: computed by Locatrix: doctors ÷ population × 10,000",
        ], content.Computed);
        Assert.StartsWith("Locatrix is not affiliated with or endorsed by the data publishers.", credits.Disclaimer, StringComparison.Ordinal);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void An_unknown_source_is_reported_and_left_out()
    {
        var issues = new IssueLog();

        var credits = PublishedCredits.ForDataset(Draft(["eurostat", "nowhere"]), SourceRegistry.All, RomaniaCatalogContent.LevelNames, issues);

        Assert.Equal(["eurostat"], credits.Sources.Select(s => s.Id));
        Assert.Equal(["eurostat"], credits.Contents[0].Sources);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueCodes.CreditsSourceUnknown, IssueSeverity.Warning), (issue.Code, issue.Severity));
    }

    [Fact]
    public void An_observations_file_carries_the_credits_before_its_rows_and_reads_back()
    {
        var publisher = Publisher();

        var entry = publisher.PublishDataset(new DatasetResult("test", Output(Draft(["eurostat"]), Rows(3, "2024")), new IssueLog()),
            TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        using var doc = Read(entry.ObservationsPath);
        Assert.Equal(["schemaVersion", "datasetId", "version", "attribution", "sources", "contents", "disclaimer", "indicators", "places", "periods", "series"],
            doc.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal("Source: Eurostat", doc.RootElement.GetProperty("attribution").GetString());
        var source = doc.RootElement.GetProperty("sources")[0];
        Assert.Equal(["id", "name", "publisher", "url", "attribution", "licence"], source.EnumerateObject().Select(p => p.Name));
        Assert.Equal(["id", "name", "url", "commercialUse"], source.GetProperty("licence").EnumerateObject().Select(p => p.Name));
        var content = doc.RootElement.GetProperty("contents")[0];
        Assert.Equal(["type", "id", "title", "sources"], content.EnumerateObject().Select(p => p.Name));
        Assert.Equal(3, publisher.ReadObservations(entry).Count);
    }

    [Fact]
    public void An_odbl_dataset_names_its_own_licence_after_the_attribution()
    {
        var draft = Draft(["osm", "ins-tempo"]) with { Licence = SourceRegistry.OpenStreetMap.Licence };

        var entry = Publisher().PublishDataset(new DatasetResult("test", Output(draft, Rows(3, "2024")), new IssueLog()),
            TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        using var doc = Read(entry.ObservationsPath);
        Assert.Equal("licence", doc.RootElement.EnumerateObject().ElementAt(4).Name);
        var licence = doc.RootElement.GetProperty("licence");
        Assert.Equal(["id", "name", "url"], licence.EnumerateObject().Select(p => p.Name));
        Assert.Equal("ODbL-1.0", licence.GetProperty("id").GetString());
        Assert.Equal("ODbL-1.0", doc.RootElement.GetProperty("contents")[0].GetProperty("licence").GetProperty("id").GetString());
        Assert.Equal("© OpenStreetMap contributors · Source: INS (www.insse.ro), TEMPO-Online", doc.RootElement.GetProperty("attribution").GetString());
    }

    [Fact]
    public void A_manifest_and_each_yearly_part_carry_the_credits()
    {
        var publisher = Publisher();
        var observations = Rows(60_000, "2022").Concat(Rows(60_000, "2023")).ToList();

        var entry = publisher.PublishDataset(new DatasetResult("test", Output(Draft(["eurostat"]), observations), new IssueLog()),
            TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        using var manifest = Read(entry.ObservationsPath);
        Assert.Equal(["schemaVersion", "datasetId", "version", "attribution", "sources", "contents", "disclaimer", "columns", "parts", "coverage", "earlier"],
            manifest.RootElement.EnumerateObject().Select(p => p.Name));
        foreach (var part in manifest.RootElement.GetProperty("parts").EnumerateArray())
        {
            using var file = Read(part.GetProperty("path").GetString()!);
            Assert.Equal(["schemaVersion", "datasetId", "year", "attribution", "sources", "contents", "disclaimer", "indicators", "places", "periods", "series"],
                file.RootElement.EnumerateObject().Select(p => p.Name));
            Assert.Equal(manifest.RootElement.GetProperty("contents").GetRawText(), file.RootElement.GetProperty("contents").GetRawText());
        }

        Assert.Equal(observations.Count, publisher.ReadObservations(entry).Count);
    }

    [Fact]
    public void Credits_are_hashed_content_and_an_unchanged_rebuild_keeps_the_version_and_bytes()
    {
        var publisher = Publisher();
        var rows = Rows(5, "2024").ToList();
        var day1 = DateTimeOffset.UnixEpoch;
        var entry = publisher.PublishDataset(new DatasetResult("test", Output(Draft(["eurostat"]), rows), new IssueLog()), TestGeography.Create(), null, day1)!;
        var bytes = File.ReadAllBytes(Path.Combine(dir, entry.ObservationsPath));
        var previous = new PublishedCatalog(1, day1, [], [], [entry]);

        var again = publisher.PublishDataset(new DatasetResult("test", Output(Draft(["eurostat"]), rows), new IssueLog()),
            TestGeography.Create(), previous, day1.AddDays(1))!;
        Assert.Equal(entry.Version, again.Version);
        Assert.Equal(bytes, File.ReadAllBytes(Path.Combine(dir, entry.ObservationsPath)));

        // Same rows, another source: the credits changed, so the content and the version did.
        var credited = publisher.PublishDataset(new DatasetResult("test", Output(Draft(["eurostat", "ins-tempo"]), rows), new IssueLog()),
            TestGeography.Create(), previous, day1.AddDays(1))!;
        Assert.NotEqual(entry.Version, credited.Version);
        Assert.StartsWith(day1.AddDays(1).ToString("yyyyMMdd", CultureInfo.InvariantCulture), credited.Version, StringComparison.Ordinal);
    }

    [Fact]
    public void An_overlay_geojson_carries_the_credits_as_foreign_members_before_its_features()
    {
        var publisher = Publisher();
        var output = Overlay(SourceRegistry.OpenStreetMap.Licence);
        var day1 = DateTimeOffset.UnixEpoch;

        var entry = publisher.PublishOverlay("test-overlay", output, new IssueLog(), TestGeography.Create(), null, day1)!;

        using var doc = Read(entry.Path);
        Assert.Equal(["type", "schemaVersion", "attribution", "licence", "sources", "contents", "disclaimer", "features"],
            doc.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal("FeatureCollection", doc.RootElement.GetProperty("type").GetString());
        Assert.Equal("© OpenStreetMap contributors", doc.RootElement.GetProperty("attribution").GetString());
        var content = doc.RootElement.GetProperty("contents")[0];
        Assert.Equal(("overlay", "test-overlay", "Test layer"),
            (content.GetProperty("type").GetString(), content.GetProperty("id").GetString(), content.GetProperty("title").GetString()));
        Assert.False(content.TryGetProperty("computed", out _));

        var previous = new PublishedCatalog(1, day1, [], [], [], [entry]);
        Assert.Equal(entry.Version, publisher.PublishOverlay("test-overlay", Overlay(SourceRegistry.OpenStreetMap.Licence), new IssueLog(),
            TestGeography.Create(), previous, day1.AddDays(1))!.Version);
        Assert.NotEqual(entry.Version, publisher.PublishOverlay("test-overlay", Overlay(null), new IssueLog(),
            TestGeography.Create(), previous, day1.AddDays(1))!.Version);
    }

    [Fact]
    public void A_boundary_geojson_carries_the_credits_between_type_and_features()
    {
        var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }), [Romania()]);
        var square = new GeometryFactory().ToGeometry(new Envelope(23.5, 23.7, 46.0, 46.2));
        var geoJson = BoundaryGeoJson.Write([(new GeoEntity("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of()), square)]);
        var issues = new IssueLog();

        var path = publisher.PublishBoundaries("RO", new BoundaryArtifact(GeoLevels.Nuts3, geoJson, [23.5, 46.0, 23.7, 46.2], 1, "test://hdx", SourceRegistry.HdxAncpi.Id), issues);

        Assert.Equal("geo/RO/boundaries-nuts3.geojson", path);
        using var doc = Read(path);
        Assert.Equal(["type", "schemaVersion", "attribution", "sources", "contents", "disclaimer", "features"], doc.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal(SourceRegistry.HdxAncpi.Attribution, doc.RootElement.GetProperty("attribution").GetString());
        var content = doc.RootElement.GetProperty("contents")[0];
        Assert.Equal(("boundaries", "nuts3", "County boundaries"),
            (content.GetProperty("type").GetString(), content.GetProperty("id").GetString(), content.GetProperty("title").GetString()));
        Assert.Equal(PublishedCredits.Disclaimer, doc.RootElement.GetProperty("disclaimer").GetString());
        // The features are the country pack's bytes, unchanged.
        using var original = JsonDocument.Parse(geoJson);
        Assert.Equal(original.RootElement.GetProperty("features").GetRawText(), doc.RootElement.GetProperty("features").GetRawText());
        Assert.Empty(issues.Issues);

        var unknown = new IssueLog();
        publisher.PublishBoundaries("RO", new BoundaryArtifact(GeoLevels.Lau, geoJson, [0, 0, 1, 1], 1, "test://x", "nowhere"), unknown);
        Assert.Equal(IssueCodes.CreditsSourceUnknown, Assert.Single(unknown.Issues).Code);
        Assert.Throws<InvalidDataException>(() => BoundaryCredits.Add("{\"features\":[]}"u8.ToArray(), PublishedCredits.ForBoundaries(
            GeoLevels.Lau, "Municipality", SourceRegistry.AncpiUat.Id, SourceRegistry.All, new IssueLog()), JsonSerializerOptions.Web));
    }

    [Fact]
    public void Entities_json_carries_the_registers_credits_between_its_ids_and_the_entities()
    {
        var publisher = Publisher();
        var geography = TestGeography.Create();
        var issues = new IssueLog();

        publisher.PublishGeography(new GeographyReference(
            geography.CountryCode, geography.Edition, geography.SourceUrl, geography.Entities, sourceIds: [SirutaRegister.Source.Id]), issues);

        using var doc = Read("geo/RO/entities.json");
        Assert.Equal(["schemaVersion", "countryCode", "edition", "source", "attribution", "sources", "contents", "disclaimer", "entities"],
            doc.RootElement.EnumerateObject().Select(p => p.Name));
        Assert.Equal(SirutaRegister.Source.Attribution, doc.RootElement.GetProperty("attribution").GetString());
        var content = doc.RootElement.GetProperty("contents")[0];
        Assert.Equal(("geography", "RO", "Places of Romania: ids, names, levels and codes"),
            (content.GetProperty("type").GetString(), content.GetProperty("id").GetString(), content.GetProperty("title").GetString()));
        Assert.Equal(geography.Entities.Count, doc.RootElement.GetProperty("entities").GetArrayLength());
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Tile_archives_name_the_attribution_in_their_metadata()
    {
        var places = new List<(GeoEntity, Geometry)>
        {
            (new GeoEntity("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of()), new GeometryFactory().ToGeometry(new Envelope(23.5, 23.7, 46.0, 46.2))),
        };
        var boundary = BoundaryTiling.Build(GeoLevels.Nuts3, "Counties", places, 0, 3, 2, SourceRegistry.HdxAncpi.Attribution);
        Assert.Equal(SourceRegistry.HdxAncpi.Attribution, MetadataOf(boundary.Archive).GetProperty("attribution").GetString());

        var output = Overlay(SourceRegistry.OpenStreetMap.Licence);
        var tiled = output with { Overlay = output.Overlay with { Tiles = new OverlayTileSpec(0, 3) } };
        var metadata = MetadataOf(OverlayTiling.Archive(tiled));
        Assert.Equal("© OpenStreetMap contributors", metadata.GetProperty("attribution").GetString());
        Assert.Equal(PublishedCredits.ForOverlay(tiled.Overlay, SourceRegistry.All, new IssueLog()).Attribution, OverlayTiling.Attribution(tiled.Overlay));
        Assert.Equal("Source: Eurostat · Source: INS (www.insse.ro), TEMPO-Online",
            PublishedCredits.AttributionOf(["eurostat", "nowhere", "ins-tempo", "eurostat"], SourceRegistry.All));
    }

    private static JsonElement MetadataOf(byte[] archive)
    {
        var header = PmTilesReader.ReadHeader(archive);
        var bytes = archive.AsSpan((int)header.MetadataOffset, (int)header.MetadataLength).ToArray();
        return JsonDocument.Parse(PmTilesReader.Metadata(bytes, header.InternalCompression)).RootElement.Clone();
    }

    private static RomaniaPack Romania()
    {
        var counties = new CountyBoundaryBuilder(new NoDownloads());
        return new RomaniaPack(counties, new RegionBoundaryBuilder(counties), new UatBoundaryBuilder(new NoDownloads()));
    }

    private sealed class NoDownloads : Locatrix.BusinessLogic.Core.Abstractions.IRawStore
    {
        public Task<Locatrix.BusinessLogic.Core.Abstractions.RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
            throw new InvalidOperationException($"No downloads in this test: {url}");

        public Task<Locatrix.BusinessLogic.Core.Abstractions.RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
            throw new InvalidOperationException($"No downloads in this test: {url}");
    }

    /// <summary>
    /// The files' English notes and disclaimer are the web app's English download texts (<c>core/data/download-credits.ts</c>),
    /// so a file and its /en/ download say the same; a rewording on one side fails here.
    /// </summary>
    [Fact]
    public void The_wording_is_the_web_apps_download_wording()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "src", "UI", "src", "app", "core", "data", "download-credits.ts")))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);
        var app = File.ReadAllText(Path.Combine(directory.FullName, "src", "UI", "src", "app", "core", "data", "download-credits.ts"));
        string Message(string id, string indicator = "", string levels = "", string formula = "")
        {
            var match = Regex.Match(app, "@@" + Regex.Escape(id) + ":(.*?)`", RegexOptions.Singleline);
            Assert.True(match.Success, id);
            return Regex.Replace(match.Groups[1].Value, @"\$\{[^}]*\}:(\w+):", m => m.Groups[1].Value switch
            {
                "app" => PublishedCredits.AppName,
                "indicator" => indicator,
                "levels" => levels,
                "formula" => formula,
                var other => throw new InvalidDataException($"{id}: unexpected placeholder {other}"),
            });
        }

        var names = RomaniaCatalogContent.LevelNames;
        Assert.Equal(Message("core.credits.disclaimer"), PublishedCredits.Disclaimer);
        Assert.Equal(Message("core.credits.computedFormula", "Rate", formula: "a ÷ b"), PublishedCredits.ComputedNote(
            new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 1, [], "a ÷ b"), names));
        Assert.Equal(Message("core.credits.computedSums", "Count", "County, Country"), PublishedCredits.ComputedNote(
            new IndicatorDefinition("count", "Count", "", "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3, GeoLevels.Country]), names));
        Assert.Equal(Message("core.credits.computedFromSmaller", "Rate", "Country"), PublishedCredits.ComputedNote(
            new IndicatorDefinition("rate", "Rate", "", "percent", Aggregation.None, 1, [GeoLevels.Country]), names));
    }

    private ArtifactPublisher Publisher() => new(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));

    private JsonDocument Read(string relativePath) => JsonDocument.Parse(File.ReadAllBytes(Path.Combine(dir, relativePath)));

    private static DatasetDraft Draft(IReadOnlyList<string> sourceIds, IReadOnlyList<IndicatorDefinition>? indicators = null) => new(
        "test", "Test dataset", "", Categories.Demographics, [], sourceIds, TemporalResolution.Annual, "Annual",
        indicators ?? [new IndicatorDefinition("indicator", "Indicator", "", "persons", Aggregation.Sum, 0, [])],
        [], DateTimeOffset.UnixEpoch, null, []);

    private static DatasetBuildOutput Output(DatasetDraft draft, IEnumerable<Observation> observations) => new(draft, [.. observations]);

    private static IEnumerable<Observation> Rows(int count, string period) =>
        Enumerable.Range(0, count).Select(i =>
            new Observation("indicator_" + i.ToString("D6", CultureInfo.InvariantCulture), "RO_1017", period, i + 0.5));

    private static OverlayBuildOutput Overlay(Licence? licence) => new(
        new OverlayDraft("test-overlay", "Test layer", "", Categories.Health, OverlayGeometry.Point, ["osm"], "as of 2026-12-01",
            [], new OverlayStyle(), [], DateTimeOffset.UnixEpoch, null, [], 5, Licence: licence),
        [new OverlayFeature("a", "A", new GeometryFactory().CreatePoint(new Coordinate(26.1, 44.4)), new Dictionary<string, object?>())]);
}
