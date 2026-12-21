using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Microsoft.Extensions.Logging.Abstractions;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO;

/// <summary>
/// ADR-0032: the pipeline runs any country through its <see cref="ICountryPack"/>. Fictional countries with two levels,
/// in memory, offline: the raw store refuses every download.
/// </summary>
public class CountryPackTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task A_fictional_country_alone_gets_its_geography_boundaries_and_catalog_entry()
    {
        var store = new MemoryArtifactStore();
        var raw = new OfflineRawStore();
        var pack = new FakePack("XF", "Fictland", "Province");
        var runner = Runner(raw, store, [pack]);

        Assert.Equal(0, await runner.RunAsync(new PipelineOptions(null), TestContext.Current.CancellationToken));

        Assert.Equal(0, raw.Calls);
        var entities = JsonSerializer.Deserialize<GeographyArtifact>(store.Files["geo/XF/entities.json"], Web)!;
        Assert.Equal("XF", entities.CountryCode);
        Assert.Equal(["XF", "XF1", "XF2"], entities.Entities.Select(e => e.Id));
        // The places' codes are in their own file (contract 5), one entry per place, named by the catalog.
        Assert.DoesNotContain("\"codes\"", System.Text.Encoding.UTF8.GetString(store.Files["geo/XF/entities.json"]), StringComparison.Ordinal);
        var codes = JsonSerializer.Deserialize<GeoCodesArtifact>(store.Files["geo/XF/codes.json"], Web)!;
        Assert.Equal((ContractVersion.Current, "XF", entities.Edition, entities.Attribution), (codes.SchemaVersion, codes.CountryCode, codes.Edition, codes.Attribution));
        var loaded = await pack.LoadGeographyAsync(raw, new IssueLog(), TestContext.Current.CancellationToken);
        Assert.Equal(loaded.Entities.Select(e => (e.Id, string.Join(",", e.Codes))), codes.Places.Select(p => (p.Id, string.Join(",", p.Codes))));
        Assert.Contains(codes.Places, p => p.Codes.Count > 0);
        Assert.Contains("geo/XF/boundaries-nuts3.geojson", store.Files.Keys);
        Assert.Contains("geo/XF/boundaries-nuts3.pmtiles", store.Files.Keys);
        Assert.Contains("geo/XF/bounds-nuts3.json", store.Files.Keys);
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("geo/RO", StringComparison.Ordinal));

        var catalog = JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!;
        var country = Assert.Single(catalog.Countries);
        Assert.Equal(("XF", "Fictland", "Fictland register 2026"), (country.Code, country.Name, country.GeographyEdition));
        Assert.Equal([(GeoLevels.Country, "Country", false), (GeoLevels.Nuts3, "Province", true)],
            country.Levels.Select(l => (l.Id, l.Name, l.HasBoundaries)));
        Assert.Equal("geo/XF/entities.json", country.EntitiesPath);
        Assert.Equal("geo/XF/codes.json", country.CodesPath);
        Assert.Equal("geo/XF/boundaries-nuts3.geojson", country.Boundaries[GeoLevels.Nuts3]);
        Assert.Equal("xf-survey", country.BoundarySources[GeoLevels.Nuts3]);
        Assert.Equal([0, 0, 2, 1], country.Bbox!);
        Assert.Equal("geo/XF/boundaries-nuts3.pmtiles", country.BoundaryTiles![GeoLevels.Nuts3].Path);
        // ADR-0047: a category no dataset or overlay uses is not published (the fictional pack has no datasets).
        Assert.Empty(catalog.Categories!);

        var report = JsonSerializer.Deserialize<BuildReport>(store.Files["build-report.json"], Web)!;
        Assert.Equal(["geography", "boundaries-nuts3", "places", "catalog-texts"], report.Steps.Select(s => s.Id));

        // Place files (ADR-0037): one per place at every level, neighbours from the level's polygons.
        Assert.Equal("places/XF", country.Places!.Path);
        Assert.Equal([GeoLevels.Country, GeoLevels.Nuts3], country.Places.Levels);
        var north = JsonSerializer.Deserialize<Domain.Places.PlaceArtifact>(store.Files["places/XF/nuts3/XF1.json"], Web)!;
        Assert.Equal(("North", "XF"), (north.Name, north.ParentId));
        Assert.Equal(["XF2"], north.Neighbours);
        Assert.Contains("places/XF/country/XF.json", store.Files.Keys);
    }

    [Fact]
    public void Published_categories_are_the_used_ones_and_their_parents()
    {
        CategoryInfo[] all =
        [
            new("environment", "Environment"),
            new("climate", "Climate", Parent: "environment"),
            new("hazards", "Hazards", Parent: "environment"),
            new("civic", "Civic life"),
            new("tourism", "Tourism"),
        ];

        var published = CountryPacks.Published(all, ["climate", "tourism", "climate"]);

        Assert.Equal(["environment", "climate", "tourism"], published.Select(c => c.Id));
    }

    [Fact]
    public async Task Two_countries_get_one_entry_each_and_builders_run_against_their_own_geography()
    {
        var store = new MemoryArtifactStore();
        var raw = new OfflineRawStore();
        var runner = Runner(raw, store, [new FakePack("XF", "Fictland", "Province"), new FakePack("XG", "Gondor", "Fief", "Realm")],
            [new FakeDatasetBuilder("xf-people"), new CountryDatasetBuilder("xg-people", "XG")]);

        Assert.Equal(0, await runner.RunAsync(new PipelineOptions(null), TestContext.Current.CancellationToken));

        Assert.Equal(0, raw.Calls);
        var catalog = JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!;
        Assert.Equal(["XF", "XG"], catalog.Countries.Select(c => c.Code));
        Assert.Equal(["Province", "Fief"], catalog.Countries.Select(c => c.Levels[1].Name));
        Assert.Equal([0, 0, 2, 1], catalog.Countries[1].Bbox!);
        Assert.Single(catalog.Categories!); // the same category id from both packs, the first name kept

        // A builder without a country runs against the first pack; one naming its country, against that country's.
        Assert.Equal([("xf-people", "XF"), ("xg-people", "XG")],
            catalog.Datasets.OrderBy(d => d.Id, StringComparer.Ordinal).Select(d => (d.Id, d.CountryCode)));
        Assert.Contains("People: Realm values computed by Locatrix as sums of smaller areas",
            System.Text.Encoding.UTF8.GetString(store.Files["datasets/xg-people/observations.json"]), StringComparison.Ordinal);

        var report = JsonSerializer.Deserialize<BuildReport>(store.Files["build-report.json"], Web)!;
        Assert.Equal(["xf-geography", "xg-geography", "xf-boundaries-nuts3", "xg-boundaries-nuts3", "xf-people", "xg-people", "xf-places", "xg-places", "catalog-texts"],
            report.Steps.Select(s => s.Id));
    }

    [Fact]
    public async Task A_failing_register_stops_the_build_and_is_reported()
    {
        var store = new MemoryArtifactStore();
        var runner = Runner(new OfflineRawStore(), store, [new FakePack("XF", "Fictland", "Province") { Broken = true }]);

        Assert.Equal(1, await runner.RunAsync(new PipelineOptions(null), TestContext.Current.CancellationToken));

        var report = JsonSerializer.Deserialize<BuildReport>(store.Files["build-report.json"], Web)!;
        var step = Assert.Single(report.Steps);
        Assert.Equal(("geography", DatasetStatus.Failed), (step.Id, step.Status));
        Assert.DoesNotContain("catalog.json", store.Files.Keys);
    }

    [Fact]
    public void Romania_is_the_pack_of_the_published_catalog()
    {
        var counties = new CountyBoundaryBuilder(new OfflineRawStore());
        var pack = new RomaniaPack(counties, new RegionBoundaryBuilder(counties), new UatBoundaryBuilder(new OfflineRawStore()));

        Assert.Equal(("RO", "Romania", "Countries/RO/Specs"), (pack.Code, pack.Name, pack.SpecsFolder));
        Assert.Equal([GeoLevels.Nuts3, GeoLevels.Nuts2, GeoLevels.Lau], pack.Boundaries.Select(b => b.Level));
        Assert.Equal([true, false, false], pack.Boundaries.Select(b => b.FramesCountry));
        Assert.Equal(["Country", "Development region", "County", "Municipality (UAT)"], pack.Levels(new Dictionary<string, string>()).Select(l => l.Name));
        Assert.Equal("Countries/RO/Content", pack.ContentFolder);
    }

    private static PipelineRunner Runner(
        IRawStore raw, MemoryArtifactStore store, IReadOnlyList<ICountryPack> packs, IReadOnlyList<IDatasetBuilder>? builders = null) =>
        new(raw, new ArtifactPublisher(store, packs), packs, builders ?? [], [], [], [], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);

    /// <summary>A country with a country level and one boundary level of two square provinces.</summary>
    private sealed class FakePack(string code, string name, string regionName, string countryLevelName = "Country") : ICountryPack
    {
        public bool Broken { get; init; }

        public string Code => code;


        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];


        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => name;

        public string Adjective => name + "ian";

        public string SpecsFolder => $"Countries/{code}/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [new SquareProvinces(code)];

        public IReadOnlyList<CategoryInfo> Categories => [new(Domain.Catalog.Categories.Demographics, "People")];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
        {
            if (Broken)
            {
                throw new InvalidDataException("The register has no rows.");
            }

            GeoEntity[] entities =
            [
                new(code, code, GeoLevels.Country, name, null, RomanianCodes.Of()),
                new($"{code}1", code, GeoLevels.Nuts3, "North", code, RomanianCodes.Of(nuts: $"{code}1")),
                new($"{code}2", code, GeoLevels.Nuts3, "South", code, RomanianCodes.Of()),
            ];
            return Task.FromResult(new GeographyReference(code, $"{name} register 2026", $"test://{code}", entities));
        }

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) =>
        [
            new(GeoLevels.Country, countryLevelName, false),
            new(GeoLevels.Nuts3, regionName, boundaries.ContainsKey(GeoLevels.Nuts3)),
        ];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }

    private sealed class SquareProvinces(string code) : IBoundarySource
    {
        private static readonly GeometryFactory Factory = new();

        public string Level => GeoLevels.Nuts3;

        public bool FramesCountry => true;

        public Task<BoundaryArtifact> BuildAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
        {
            var places = geography.AtLevel(GeoLevels.Nuts3)
                .Select((e, i) => (e, (Geometry)Factory.ToGeometry(new Envelope(i, i + 1, 0, 1))))
                .ToList();
            var envelope = new Envelope(0, 2, 0, 1);
            return Task.FromResult(new BoundaryArtifact(GeoLevels.Nuts3, BoundaryGeoJson.Write(places), BoundaryGeoJson.Bbox(envelope),
                places.Count, $"test://{code}/boundaries", $"{code.ToLowerInvariant()}-survey",
                BoundaryTiling.Build(GeoLevels.Nuts3, "Provinces", places, 0, 2, 2, $"Source: {code} survey")));
        }
    }

    /// <summary>One value per province, summed to the country (a derived level).</summary>
    private class FakeDatasetBuilder(string id) : IDatasetBuilder
    {
        public string DatasetId => id;

        public IReadOnlyCollection<string> IndicatorIds => ["people"];

        public Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
        {
            var geography = context.Geography;
            var observations = geography.AtLevel(GeoLevels.Nuts3).Select(e => new Observation("people", e.Id, "2025", 10))
                .Append(new Observation("people", geography.CountryCode, "2025", 20))
                .ToList();
            var draft = new DatasetDraft(id, "People", "Residents.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition("people", "People", "Residents.", "persons", Aggregation.Sum, 0, [GeoLevels.Country])],
                ["test://people"], DateTimeOffset.UnixEpoch, null, []);
            return Task.FromResult(new DatasetBuildOutput(draft, observations));
        }
    }

    private sealed class CountryDatasetBuilder(string id, string countryCode) : FakeDatasetBuilder(id), ICountrySpecific
    {
        public string CountryCode => countryCode;
    }

    private sealed class OfflineRawStore : IRawStore
    {
        public int Calls { get; private set; }

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            Calls++;
            throw new InvalidOperationException($"No downloads in this test: {url}");
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct)
        {
            Calls++;
            throw new InvalidOperationException($"No downloads in this test: {url}");
        }
    }

    private sealed class MemoryArtifactStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(Normalise(relativePath));

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(Normalise(relativePath));

        public void Write(string relativePath, byte[] bytes) => Files[Normalise(relativePath)] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            Files.Keys.Where(k => k.StartsWith(Normalise(relativeDirectory) + "/", StringComparison.Ordinal)).ToList();

        public void Delete(string relativePath) => Files.Remove(Normalise(relativePath));

        private static string Normalise(string path) => path.Replace('\\', '/');
    }

    /// <summary>No remote probes: these tests never run <c>--changed</c>.</summary>
    private sealed class NoRemoteFiles : IRemoteFiles
    {
        public Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<byte[]> GetAsync(string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
