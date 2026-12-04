using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Places;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Domain.Places;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Places;

/// <summary>The place files (ADR-0037): ranks as the web app ranks, bands, neighbours, unchanged files and removals.</summary>
public class PlaceFilesTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset Day1 = new(2026, 12, 4, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Day2 = new(2026, 12, 5, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Rank_one_is_the_best_with_a_direction_and_the_highest_without()
    {
        double[] values = [3, 1, 2];

        Assert.Equal([1, 3, 2], values.Select(v => new RankTable(values, null).RankOf(v)));
        Assert.Equal([1, 3, 2], values.Select(v => new RankTable(values, IndicatorDirection.HigherIsBetter).RankOf(v)));
        Assert.Equal([3, 1, 2], values.Select(v => new RankTable(values, IndicatorDirection.LowerIsBetter).RankOf(v)));
        Assert.Equal(2, new RankTable(values, null).Mean);
    }

    [Fact]
    public void Tied_values_share_the_better_rank()
    {
        var table = new RankTable([5, 7, 7, 1, 7], null);

        Assert.Equal([1, 1, 4, 5], new double[] { 7, 7, 5, 1 }.Select(table.RankOf));
        Assert.Equal(5, table.Count);
    }

    [Theory]
    [InlineData(1, 5, 100.0)]
    [InlineData(2, 5, 75.0)]
    [InlineData(5, 5, 0.0)]
    [InlineData(3, 7, 66.7)]
    [InlineData(2, 3, 50.0)]
    [InlineData(1, 1, null)]
    public void Percentile_is_the_share_of_peers_ranked_below_with_one_decimal(int rank, int of, double? expected) =>
        Assert.Equal(expected, RankTable.Percentile(rank, of));

    [Fact]
    public void No_rank_has_no_percentile() => Assert.Null(RankTable.Percentile(null, 10));

    [Fact]
    public void Bands_are_quintiles_and_ties_stay_in_one_band()
    {
        var places = Enumerable.Range(1, 10).Select(i => ($"P{i}", (double)i * 100)).ToList();
        places[2] = ("P3", 200); // tied with P2: both in band 1

        var bands = PopulationBands.Cut(places);

        Assert.Equal([1, 1, 1, 2, 3, 3, 4, 4, 5, 5], places.Select(p => bands[p.Item1].Index));
        Assert.Equal(new PopulationBands.BandOf(1, 100, 200, 3), bands["P1"]);
        Assert.Equal(new PopulationBands.BandOf(5, 900, 1000, 2), bands["P10"]);
    }

    [Fact]
    public void Neighbours_share_a_line_not_a_point()
    {
        var factory = new GeometryFactory();
        Geometry Square(double x, double y) => factory.ToGeometry(new Envelope(x, x + 1, y, y + 1));
        var neighbours = PlaceNeighbours.Of([("A", Square(0, 0)), ("B", Square(1, 0)), ("C", Square(1, 1)), ("D", Square(5, 5))]);

        Assert.Equal(["B"], neighbours["A"]); // C touches A at a corner only
        Assert.Equal(["A", "C"], neighbours["B"]);
        Assert.Equal(["B"], neighbours["C"]);
        Assert.Empty(neighbours["D"]);
    }

    [Fact]
    public void Latest_values_are_ranked_among_the_level_with_gaps_left_out()
    {
        var world = World.Create();
        var result = world.Build(Day1);

        Assert.NotNull(result);
        Assert.Equal(1 + 2 + 60, result.Written);
        var u1 = world.Place("lau", "XX_1");

        // Population: U1 is the smallest; no direction, so rank 1 is the highest.
        var population = u1.Datasets.Single(d => d.Id == "xx-population");
        Assert.Equal(["2023", "2024"], population.Periods);
        var people = Assert.Single(population.Indicators);
        Assert.Equal([1000, 1010], people.Values);
        Assert.Null(people.Flags);
        Assert.Equal(("2024", 1010, 60, 60, 0.0), (people.Latest!.Period, people.Latest.Value, people.Latest.Rank, people.Latest.Of, people.Latest.Percentile));
        Assert.Equal(100_000, people.Latest.CountryValue);
        Assert.Equal(Math.Round(Enumerable.Range(1, 60).Average(i => 1000 + (i * 10.0)), 2), people.Latest.Average);

        // The band: 60 places in five bands of 12; U1 is in band 1, ranked last of 12.
        Assert.Equal(new PopulationBand("xx-population", "people", "2024", 1, 5, 1010, 1120, 12), u1.Peers.Band);
        Assert.Equal((12, 12), (people.Latest.BandRank, people.Latest.BandOf));
        Assert.Equal(60, u1.Peers.Count);

        // Pharmacies per 10k: higher is better; U2–U4 are coverage gaps (no rank, not counted), U1 has no value in 2024.
        var pharmacies = u1.Datasets.Single(d => d.Id == "xx-pharmacies").Indicators.Single();
        Assert.Equal(("2023", 5.0, 1, 2, 100.0), (pharmacies.Latest!.Period, pharmacies.Latest.Value, pharmacies.Latest.Rank, pharmacies.Latest.Of, pharmacies.Latest.Percentile));
        var u2 = world.Place("lau", "XX_2").Datasets.Single(d => d.Id == "xx-pharmacies");
        Assert.Equal(["2023", "2024"], u2.Periods);
        var gap = u2.Indicators.Single();
        Assert.Equal([null, "unmapped"], gap.Flags);
        Assert.Equal((0, (int?)null, 56, (double?)null, (int?)null, 8), (gap.Latest!.Value, gap.Latest.Rank, gap.Latest.Of, gap.Latest.Percentile, gap.Latest.BandRank, gap.Latest.BandOf));
        Assert.Equal("unmapped", gap.Latest.Flag);
        var u60 = world.Place("lau", "XX_60").Datasets.Single(d => d.Id == "xx-pharmacies").Indicators.Single().Latest!;
        Assert.Equal((1, 100.0), (u60.Rank, u60.Percentile));

        // Lower is better: the smallest value ranks first; ties share it.
        var waits = world.Place("lau", "XX_5").Datasets.Single(d => d.Id == "xx-waits").Indicators.Single().Latest!;
        Assert.Equal((1, 59), (waits.Rank, waits.Of));
        Assert.Equal(1, world.Place("lau", "XX_6").Datasets.Single(d => d.Id == "xx-waits").Indicators.Single().Latest!.Rank);
        Assert.Equal(3, world.Place("lau", "XX_1").Datasets.Single(d => d.Id == "xx-waits").Indicators.Single().Latest!.Rank);

        // Datasets at the level without a value; counties: no band (fewer than 50), their own peers.
        Assert.Empty(u1.Missing);
        Assert.Equal(["xx-waits"], world.Place("lau", "XX_60").Missing);
        var county = world.Place("nuts3", "XX1");
        Assert.Empty(county.Missing); // the other datasets have no county values: not published at the level
        Assert.Null(county.Peers.Band);
        Assert.Equal((2, 2), (county.Datasets.Single().Indicators.Single().Latest!.Rank, county.Datasets.Single().Indicators.Single().Latest!.Of));
        Assert.Equal("XX", county.ParentId);
        Assert.Equal("XX1", u1.ParentId);
    }

    [Fact]
    public void Files_carry_credits_neighbours_and_nulls_only_in_value_lists()
    {
        var world = World.Create();
        world.Build(Day1);

        var text = System.Text.Encoding.UTF8.GetString(world.Store.Files["places/XX/lau/XX_2.json"]);
        using var document = JsonDocument.Parse(text);
        var root = document.RootElement;
        Assert.Equal(["id", "name", "level", "countryCode", "parentId", "version", "attribution", "licence", "sources", "contents", "disclaimer", "peers", "neighbours", "datasets", "missing"],
            root.EnumerateObject().Select(p => p.Name));
        Assert.Equal(["xx-population", "xx-pharmacies", "xx-waits"], root.GetProperty("contents").EnumerateArray().Select(c => c.GetProperty("id").GetString()));
        Assert.Equal("ODbL-1.0", root.GetProperty("licence").GetProperty("id").GetString()); // the one own licence of its datasets
        Assert.Equal(PublishedCredits.Disclaimer, root.GetProperty("disclaimer").GetString());
        Assert.DoesNotContain("\"rank\":null", text, StringComparison.Ordinal);
        Assert.Contains("\"flags\":[null,\"unmapped\"]", text, StringComparison.Ordinal);

        var county = world.Place("nuts3", "XX1");
        Assert.Equal(["XX2"], county.Neighbours);
        Assert.Empty(world.Place("lau", "XX_1").Neighbours); // no UAT boundaries published
        Assert.Contains("People: County values computed by Locatrix as sums of smaller areas", county.Contents.Single().Computed!);
        Assert.Null(world.Place("lau", "XX_1").Contents[0].Computed);
    }

    [Fact]
    public void Unchanged_files_keep_their_version_and_bytes_and_gone_places_are_removed()
    {
        var world = World.Create();
        world.Build(Day1);
        var before = world.Store.Files["places/XX/lau/XX_1.json"];
        world.Store.Files["places/XX/lau/XX_999.json"] = [1];
        world.Store.Writes.Clear();

        var again = world.Build(Day2)!;

        Assert.Equal((0, 63, 1), (again.Written, again.Unchanged, again.Removed));
        Assert.Empty(world.Store.Writes);
        Assert.Same(before, world.Store.Files["places/XX/lau/XX_1.json"]);
        Assert.False(world.Store.Exists("places/XX/lau/XX_999.json"));
        Assert.StartsWith("20261204-", world.Place("lau", "XX_1").Version, StringComparison.Ordinal);

        // A changed value changes the files that hold it (all UATs: ranks and averages) with the new date.
        world.Publish(World.Population(bump: 1));
        var changed = world.Build(Day2)!;
        Assert.True(changed.Written >= 61);
        Assert.StartsWith("20261205-", world.Place("lau", "XX_1").Version, StringComparison.Ordinal);
    }

    [Fact]
    public void A_missing_observations_file_fails_and_writes_nothing()
    {
        var world = World.Create();
        world.Store.Files.Remove("datasets/xx-waits/observations.json");
        var issues = new IssueLog();

        var result = new PlaceFilesBuilder(world.Store).Build(world.Input(Day1), issues, TestContext.Current.CancellationToken);

        Assert.Null(result);
        Assert.Contains(issues.Issues, i => i.Code == "places.read_failed");
        Assert.DoesNotContain(world.Store.Files.Keys, k => k.StartsWith("places/", StringComparison.Ordinal));
    }

    [Fact]
    public void Version_is_read_from_a_published_file() =>
        Assert.Equal("20261204-abcdef12", PlaceFilesBuilder.VersionOf("""{"id":"X","peers":{"count":1,"version":"no"},"version":"20261204-abcdef12"}"""u8.ToArray()));

    /// <summary>A country XX with two counties and 60 UATs, three datasets published through the real publisher.</summary>
    private sealed class World
    {
        public MemoryStore Store { get; } = new();

        public GeographyReference Geography { get; } = new("XX", "test", "test://", Entities());

        public List<DatasetInfo> Datasets { get; } = [];

        public static World Create()
        {
            var world = new World();
            world.Publish(Population(bump: 0));
            world.Publish(Pharmacies());
            world.Publish(Waits());
            var factory = new GeometryFactory();
            world.Store.Files["geo/XX/boundaries-nuts3.geojson"] = BoundaryGeoJson.Write(
                [(world.Geography.Matcher.ById("XX1")!, factory.ToGeometry(new Envelope(0, 1, 0, 1))),
                 (world.Geography.Matcher.ById("XX2")!, factory.ToGeometry(new Envelope(1, 2, 0, 1)))]);
            return world;
        }

        public void Publish(DatasetBuildOutput output)
        {
            var previous = new PublishedCatalog(1, Day1, [], [], Datasets);
            var entry = new ArtifactPublisher(Store).PublishDataset(new DatasetResult(output.Dataset.Id, output, new IssueLog()), Geography, previous, Day1)!;
            var at = Datasets.FindIndex(d => d.Id == entry.Id);
            if (at >= 0)
            {
                Datasets[at] = entry;
            }
            else
            {
                Datasets.Add(entry);
            }
        }

        public PlaceFilesInput Input(DateTimeOffset buildTime) => new(
            Geography, Datasets, new Dictionary<string, string> { [GeoLevels.Nuts3] = "geo/XX/boundaries-nuts3.geojson" },
            [new IndicatorRef("xx-missing", "people"), new IndicatorRef("xx-population", "people")], ArtifactPublisher.Sources,
            new Dictionary<string, string> { [GeoLevels.Nuts3] = "County", [GeoLevels.Country] = "Country" }, buildTime);

        public PlaceFilesResult? Build(DateTimeOffset buildTime)
        {
            var issues = new IssueLog();
            var result = new PlaceFilesBuilder(Store).Build(Input(buildTime), issues, TestContext.Current.CancellationToken);
            Assert.False(issues.HasErrors, string.Join("; ", issues.Issues.Select(i => i.Message)));
            return result;
        }

        public PlaceArtifact Place(string level, string id) =>
            JsonSerializer.Deserialize<PlaceArtifact>(Store.Files[$"places/XX/{level}/{id}.json"], Web)!;

        private static List<GeoEntity> Entities() =>
        [
            new("XX", "XX", GeoLevels.Country, "Testland", null, new GeoCodes()),
            new("XX1", "XX", GeoLevels.Nuts3, "North", "XX", new GeoCodes()),
            new("XX2", "XX", GeoLevels.Nuts3, "South", "XX", new GeoCodes()),
            .. Enumerable.Range(1, 60).Select(i => new GeoEntity($"XX_{i}", "XX", GeoLevels.Lau, $"Town {i}", i <= 30 ? "XX1" : "XX2", new GeoCodes())),
        ];

        private static DatasetDraft Draft(string id, IndicatorDefinition indicator, Licence? licence = null, IReadOnlyCollection<string>? gaps = null) =>
            new(id, id, "", Categories.Demographics, [], ["ins-tempo"], TemporalResolution.Annual, "Annual", [indicator], [], DateTimeOffset.UnixEpoch, null, [],
                gaps is null ? null : gaps.ToDictionary(g => g, _ => "none mapped"), licence, null, gaps);

        /// <summary>UAT i: 1000 + 10 i in 2024 (1000 in 2023 for U1 only); counties and the country as given.</summary>
        public static DatasetBuildOutput Population(int bump) => new(
            Draft("xx-population", new IndicatorDefinition("people", "People", "", "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3])),
            [
                new Observation("people", "XX_1", "2023", 1000),
                .. Enumerable.Range(1, 60).Select(i => new Observation("people", $"XX_{i}", "2024", 1000 + (i * 10) + bump)),
                new Observation("people", "XX1", "2024", 40_000),
                new Observation("people", "XX2", "2024", 60_000),
                new Observation("people", "XX", "2024", 100_000),
            ]);

        /// <summary>UAT i: i per 10k; U2–U4 in 2024 a coverage gap of 0; U1 only in 2023.</summary>
        private static DatasetBuildOutput Pharmacies() => new(
            Draft("xx-pharmacies", new IndicatorDefinition("per_10k", "Pharmacies per 10k", "", "per 10k", Aggregation.None, 1, [], Direction: IndicatorDirection.HigherIsBetter),
                new Licence("ODbL-1.0", "Open Database License 1.0", "https://opendatacommons.org/licenses/odbl/1-0/", CommercialUse.Allowed), ["unmapped"]),
            [
                new Observation("per_10k", "XX_1", "2023", 5),
                new Observation("per_10k", "XX_2", "2023", 1.5),
                .. Enumerable.Range(2, 59).Select(i => i is >= 2 and <= 4
                    ? new Observation("per_10k", $"XX_{i}", "2024", 0, "unmapped")
                    : new Observation("per_10k", $"XX_{i}", "2024", i)),
            ]);

        /// <summary>Lower is better: U5 and U6 tie for the best value; U60 has none.</summary>
        private static DatasetBuildOutput Waits() => new(
            Draft("xx-waits", new IndicatorDefinition("days", "Waiting days", "", "days", Aggregation.None, 0, [], Direction: IndicatorDirection.LowerIsBetter)),
            [.. Enumerable.Range(1, 59).Select(i => new Observation("days", $"XX_{i}", "2024", i is 5 or 6 ? 1 : 10 + i))]);
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public List<string> Writes { get; } = [];

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes)
        {
            Files[relativePath] = bytes;
            Writes.Add(relativePath);
        }

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/'))
                .Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
