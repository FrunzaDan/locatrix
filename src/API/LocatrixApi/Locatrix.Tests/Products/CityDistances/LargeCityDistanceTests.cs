using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.CityDistances;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.CityDistances;

/// <summary>The distance from the nearest large city (ADR-0146): a small country, and Romania's rule on the published data.</summary>
public sealed class LargeCityDistanceTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private const string Census = "xf-census";

    [Fact]
    public void Kilometres_are_measured_on_the_sphere()
    {
        // One degree of latitude on a sphere of radius 6,371.0088 km; at 60° north a degree of longitude is about half of it.
        Assert.Equal(111.195, LargeCities.Km(25, 45, 25, 46), 3);
        Assert.Equal(55.597, LargeCities.Km(25, 60, 26, 60), 2);
        Assert.Equal(0, LargeCities.Km(25, 45, 25, 45));
    }

    [Fact]
    public void Each_place_gets_the_nearest_city_and_a_large_city_gets_itself_and_zero()
    {
        var issues = new IssueLog();

        var output = Build(issues, new() { ["big"] = 900, ["second"] = 500, ["under"] = 499, ["village"] = 10, ["far"] = 20 });

        Assert.Equal((0d, 1d), Of(output, "big"));
        Assert.Equal((0d, 2d), Of(output, "second"));
        // 0.1° and 0.9° of latitude from the first city, 1° between the two.
        Assert.Equal((11.1, 1d), Of(output, "village"));
        Assert.Equal((11.1, 2d), Of(output, "far"));
        Assert.Equal((55.6, 1d), Of(output, "under"));
        Assert.All(output.Observations, o => Assert.Equal("2021", o.Period));
        Assert.DoesNotContain(issues.Issues, i => i.Severity != IssueSeverity.Info);
    }

    [Fact]
    public void The_cities_are_named_the_largest_first_in_the_categories_and_the_note()
    {
        var output = Build(new IssueLog(), new() { ["big"] = 500, ["second"] = 900, ["under"] = 499, ["village"] = 10, ["far"] = 20 });

        var nearest = Assert.Single(output.Dataset.Indicators, i => i.Id == LargeCityDistanceBuilder.NearestId);
        Assert.Equal([(1, "Second"), (2, "Big")], nearest.Categories!.Select(c => (c.Code, c.Label)));
        Assert.Contains("A large city has at least 500 residents at the 2021 census. There are 2, the largest first: Second, Big.", output.Dataset.Notes);
        Assert.All(output.Dataset.Indicators, i => Assert.Equal((null, Aggregation.None, 0), (i.Direction, i.Aggregation, i.DerivedLevels.Count)));
        Assert.Equal("xf-large-city-distance", output.Dataset.Id);
        Assert.Equal(["grid", "polygons", "census"], output.Dataset.SourceIds);
    }

    [Fact]
    public void A_place_without_a_centre_or_without_residents_is_reported_and_never_guessed()
    {
        var issues = new IssueLog();
        var centres = Centres();
        centres.Remove("village");

        var output = Build(issues, new() { ["big"] = 900, ["second"] = 500, ["under"] = 499, ["village"] = 10 }, centres);

        Assert.DoesNotContain(output.Observations, o => o.GeoId == "village");
        Assert.Equal((11.1, 2d), Of(output, "far"));
        Assert.Contains("village", Assert.Single(issues.Issues, i => i.Code == LargeCityDistanceBuilder.NoCentreCode).Message, StringComparison.Ordinal);
        Assert.Contains("far", Assert.Single(issues.Issues, i => i.Code == LargeCityDistanceBuilder.NoResidentsCode).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Stops_without_a_large_city_or_when_one_has_no_centre()
    {
        var centres = Centres();
        centres.Remove("big");
        Assert.Throws<InvalidDataException>(() => Build(new IssueLog(), new() { ["big"] = 900, ["second"] = 500 }, centres));
        Assert.Throws<InvalidDataException>(() => Build(new IssueLog(), new() { ["big"] = 499 }));
    }

    [Theory]
    [InlineData("Municipiul București", "municipiu", "București")]
    [InlineData("Oraș  Abrud", "oraș", "Abrud")]
    [InlineData("Satu Mare", "municipiu", "Satu Mare")]
    [InlineData("Town", "town", "Town")]
    [InlineData("Town of Wells", null, "Town of Wells")]
    public void The_kind_is_left_out_of_a_citys_name(string name, string? kind, string expected) =>
        Assert.Equal(expected, LargeCities.ShortName(new GeoEntity("x", "XF", GeoLevels.Lau, name, null, [], kind)));

    [Fact]
    public void Romania_counts_a_city_as_large_from_150000_census_residents()
    {
        var pack = new RomaniaPack(null!, null!, null!);

        Assert.Equal(new LargeCityRule(new("ro-census-2021-uat", "resident_population"), "2021", 150_000), pack.LargeCities);
        var builder = new LargeCityDistanceBuilder(pack);
        Assert.Equal(("ro-large-city-distance", "place-centres", "geo/RO/centres.json"), (builder.DatasetId, builder.FileStepId, builder.FilePath));
        Assert.Equal(["ro-census-2021-uat"], builder.InputDatasetIds);
        Assert.Contains(pack.LinkPairRules.NotTested, m => m.Matches(builder.DatasetId, LargeCityDistanceBuilder.DistanceId));
    }

    // Reads the published census and centres: the numbers ADR-0146 rests on (communes only, the places that are not urban).
    [Fact]
    [Trait("Category", "PublishedData")]
    public void Romanias_eleven_cities_and_the_communes_in_each_band()
    {
        static byte[]? Read(string path) =>
            File.Exists(Path.Combine(RepoPaths.PublishedData, path)) ? File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, path)) : null;
        var entities = JsonSerializer.Deserialize<GeographyArtifact>(Read("geo/RO/entities.json")!, Web)!.Entities
            .Select(e => new GeoEntity(e.Id, e.CountryCode, e.Level, e.Name, e.ParentId, [], e.Kind, e.Urban)).ToList();
        var geography = new GeographyReference("RO", "published", "test://published", entities);
        var info = RepoPaths.Catalog.Datasets.Single(d => d.Id == "ro-census-2021-uat");
        var census = new PublishedDataset(info, new ArtifactPublisher(new ReadOnlyStore(Read)).ReadObservations(info));

        var output = new LargeCityDistanceBuilder(new RomaniaPack(null!, null!, null!)).Build(
            new Dictionary<string, PublishedDataset> { [info.Id] = census }, Read("geo/RO/centres.json")!, geography, new IssueLog());

        Assert.Equal(["București", "Cluj-Napoca", "Iași", "Constanța", "Timișoara", "Brașov", "Craiova", "Galați", "Oradea", "Ploiești", "Brăila"],
            output.Dataset.Indicators[1].Categories!.Select(c => c.Label));
        var communes = entities.Where(e => e is { Level: GeoLevels.Lau, Urban: not true }).Select(e => e.Id).ToHashSet(StringComparer.Ordinal);
        var km = output.Observations.Where(o => o.IndicatorId == LargeCityDistanceBuilder.DistanceId && communes.Contains(o.GeoId)).Select(o => o.Value).ToList();
        double[] from = [0, 10, 15, 20, 25, 30, 40, 60, double.MaxValue];
        // Of the published values, at 1 decimal: unrounded, 9 communes lie just under a limit (24.996 km) and the counts are
        // 48, 56, 81, 91, 103, 229, 597, 1,657.
        Assert.Equal([48, 56, 81, 88, 104, 229, 597, 1659], from.Zip(from.Skip(1), (a, b) => km.Count(d => d >= a && d < b)));
        Assert.Equal(11, output.Observations.Count(o => o.IndicatorId == LargeCityDistanceBuilder.DistanceId && o.Value == 0));
    }

    private static (double Km, double City) Of(DatasetBuildOutput output, string id) => (
        Assert.Single(output.Observations, o => o.GeoId == id && o.IndicatorId == LargeCityDistanceBuilder.DistanceId).Value,
        Assert.Single(output.Observations, o => o.GeoId == id && o.IndicatorId == LargeCityDistanceBuilder.NearestId).Value);

    /// <summary>All on one meridian: big at 45°, village at 45.1°, under at 45.5°, far at 45.9°, second at 46°.</summary>
    private static Dictionary<string, double[]> Centres() => new(StringComparer.Ordinal)
    {
        ["big"] = [25, 45],
        ["village"] = [25, 45.1],
        // A little south of the middle, so the two cities are never equally near.
        ["under"] = [25, 45.4999],
        ["far"] = [25, 45.9],
        ["second"] = [25, 46],
    };

    private static DatasetBuildOutput Build(IssueLog issues, Dictionary<string, double> residents, Dictionary<string, double[]>? centres = null)
    {
        GeoEntity[] entities =
        [
            new("XF", "XF", GeoLevels.Country, "Fictland", null, []),
            .. Centres().Keys.Select(id => new GeoEntity(id, "XF", GeoLevels.Lau, $"Town {char.ToUpperInvariant(id[0])}{id[1..]}", "XF", [], "town")),
        ];
        CreditSource Credit(string id) => new(id, id, "Publisher", $"https://example.org/{id}", $"Source: {id}", new Licence("CC-BY-4.0", "CC BY 4.0", "https://example.org/licence", CommercialUse.Allowed));
        var file = new PlaceCentresArtifact(PlaceCentresArtifact.CurrentSchemaVersion, "20261231-00000000", "XF", GeoLevels.Lau, centres ?? Centres(),
            new ArtifactCredits("Source: grid", null, [Credit("grid"), Credit("polygons")], [], "No warranty."));
        var info = new DatasetInfo(Census, "Census", "", Categories.Demographics, [], ["census"], "XF", [GeoLevels.Lau], TemporalResolution.Snapshot, "", ["2011", "2021"],
            [], 5, 5, DatasetStatus.Published, "20261231-11111111", "", new Provenance(["https://example.org/census.xlsx"], DateTimeOffset.UnixEpoch, null, "e", []));
        // The people of 2011 and another indicator must not decide.
        var observations = residents.Select(r => new Observation("residents", r.Key, "2021", r.Value))
            .Append(new Observation("residents", "village", "2011", 5000)).Append(new Observation("registered", "village", "2021", 5000)).ToList();
        return new LargeCityDistanceBuilder(new Pack()).Build(
            new Dictionary<string, PublishedDataset> { [Census] = new(info, observations) },
            JsonSerializer.SerializeToUtf8Bytes(file, Web), new GeographyReference("XF", "e", "test://XF", entities), issues);
    }

    private sealed class ReadOnlyStore(Func<string, byte[]?> read) : IArtifactStore
    {
        public bool Exists(string relativePath) => read(relativePath) is not null;

        public byte[]? Read(string relativePath) => read(relativePath);

        public void Write(string relativePath, byte[] bytes) => throw new NotSupportedException();

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => throw new NotSupportedException();
    }

    private sealed class Pack : ICountryPack
    {
        public string Code => "XF";

        public string Name => "Fictland";

        public string Adjective => "Fictlandic";

        public string SpecsFolder => "";

        public string TranslationsFolder => "";

        public IReadOnlyList<string> CodeSchemes => [];

        public string LocalCodeScheme => "";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public IReadOnlyList<CategoryInfo> Categories => [];

        public LargeCityRule LargeCities => new(new(Census, "residents"), "2021", 500);

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => throw new NotSupportedException();

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) => throw new NotSupportedException();
    }
}
