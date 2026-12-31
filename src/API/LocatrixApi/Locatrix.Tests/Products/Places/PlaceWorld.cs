using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Domain.Places;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Products.Places;

/// <summary>The test world of the place-file tests: a country XX with two counties and 60 UATs, datasets published through the real publisher.</summary>
internal sealed class PlaceWorld
{
    public static readonly DateTimeOffset Day1 = new(2026, 12, 4, 0, 0, 0, TimeSpan.Zero);
    public static readonly DateTimeOffset Day2 = new(2026, 12, 5, 0, 0, 0, TimeSpan.Zero);

    public PlaceMemoryStore Store { get; } = new();

    public GeographyReference Geography { get; } = new("XX", "test", "test://", Entities());

    public List<DatasetInfo> Datasets { get; } = [];

    public static PlaceWorld Create()
    {
        var world = new PlaceWorld();
        world.Publish(Population(bump: 0));
        world.Publish(Pharmacies());
        world.Publish(Waits());
        var factory = new GeometryFactory();
        world.Store.Files["geo/XX/boundaries-nuts3.geojson"] = Boundaries(
            [(world.Geography.Matcher.ById("XX1")!, factory.ToGeometry(new Envelope(0, 1, 0, 1))),
             (world.Geography.Matcher.ById("XX2")!, factory.ToGeometry(new Envelope(1, 2, 0, 1)))]);
        return world;
    }

    /// <summary>A level's polygons as the publisher writes them (with the contract's version).</summary>
    public static byte[] Boundaries(IReadOnlyList<(GeoEntity Entity, Geometry Geometry)> features) =>
        BoundaryCredits.Add(BoundaryGeoJson.Write(features), new ArtifactCredits("test", null, [], [], "test"), JsonSerializerOptions.Web);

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

    public PlaceFilesInput Input(DateTimeOffset buildTime, IReadOnlySet<string>? rebuilt = null) => new(
        Geography, Datasets, new Dictionary<string, string> { [GeoLevels.Nuts3] = "geo/XX/boundaries-nuts3.geojson" },
        [new IndicatorRef("xx-missing", "people"), new IndicatorRef("xx-population", "people")], ArtifactPublisher.Sources,
        new Dictionary<string, string> { [GeoLevels.Nuts3] = "County", [GeoLevels.Country] = "Country" }, buildTime, rebuilt);

    public PlaceFilesResult? Build(DateTimeOffset buildTime) => Run(buildTime, null).Result;

    /// <param name="rebuilt">The datasets the run rebuilt (incremental); null: a full run.</param>
    public (PlaceFilesResult Result, IssueLog Issues) Run(DateTimeOffset buildTime, IReadOnlySet<string>? rebuilt)
    {
        var issues = new IssueLog();
        var result = new PlaceFilesBuilder(Store).Build(Input(buildTime, rebuilt), issues, TestContext.Current.CancellationToken);
        Assert.False(issues.HasErrors, string.Join("; ", issues.Issues.Select(i => i.Message)));
        return (result!, issues);
    }

    /// <summary>Another world with the same files and catalog (files are replaced on write, never changed in place).</summary>
    public PlaceWorld Copy()
    {
        var copy = new PlaceWorld();
        foreach (var (path, bytes) in Store.Files)
        {
            copy.Store.Files[path] = bytes;
        }

        copy.Datasets.AddRange(Datasets);
        return copy;
    }

    /// <summary>Every place file and the state, by path.</summary>
    public SortedDictionary<string, byte[]> PlaceFiles() =>
        new(Store.Files.Where(f => f.Key.StartsWith("places/", StringComparison.Ordinal)).ToDictionary(), StringComparer.Ordinal);

    /// <summary>A place with what it shares with others, as one place file held it before contract 5.</summary>
    public WholePlace Place(string level, string id) => WholePlace.Read(Store.Files, $"places/XX/{level}/{id}.json");

    private static List<GeoEntity> Entities() =>
    [
        new("XX", "XX", GeoLevels.Country, "Testland", null, RomanianCodes.Of()),
        new("XX1", "XX", GeoLevels.Nuts3, "North", "XX", RomanianCodes.Of()),
        new("XX2", "XX", GeoLevels.Nuts3, "South", "XX", RomanianCodes.Of()),
        .. Enumerable.Range(1, 60).Select(i => new GeoEntity($"XX_{i}", "XX", GeoLevels.Lau, $"Town {i}", i <= 30 ? "XX1" : "XX2", RomanianCodes.Of())),
    ];

    private static DatasetDraft Draft(string id, IndicatorDefinition indicator, Licence? licence = null, IReadOnlyCollection<string>? gaps = null) =>
        new(id, id, "", Categories.Demographics, [], ["ins-tempo"], TemporalResolution.Annual, "Annual", [indicator], [], DateTimeOffset.UnixEpoch, null, [],
            gaps is null ? null : gaps.ToDictionary(g => g, _ => "none mapped"), licence, null, gaps);

    /// <summary>UAT i: 1000 + 10 i in 2024 (1000 in 2023 for U1 only); counties and the country as given.</summary>
    public static DatasetBuildOutput Population(int bump, string? concept = IndicatorConcept.PopulationResident) => new(
        Draft("xx-population", new IndicatorDefinition("people", "People", "", "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3]) with { Concept = concept }),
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

    /// <summary>Lower is better: U5 and U6 tie for the best value; U60 has none. <paramref name="bump"/> moves U7 to the top.</summary>
    public static DatasetBuildOutput Waits(int bump = 0) => new(
        Draft("xx-waits", new IndicatorDefinition("days", "Waiting days", "", "days", Aggregation.None, 0, [], Direction: IndicatorDirection.LowerIsBetter)),
        [.. Enumerable.Range(1, 59).Select(i => new Observation("days", $"XX_{i}", "2024", i is 5 or 6 ? 1 : i == 7 ? 10 + i - bump : 10 + i))]);

    /// <summary>A pass rate: UAT i has i %; U58–U60, the highest, are small groups (ADR-0103).</summary>
    public static DatasetBuildOutput PassRates() => new(
        Draft("xx-pass", new IndicatorDefinition("pass_rate", "Pass rate", "", "%", Aggregation.None, 1, [], Direction: IndicatorDirection.HigherIsBetter))
            with
        { FlagLabels = new Dictionary<string, string> { [SmallGroups.Flag] = SmallGroups.Label }, SmallGroupFlags = [SmallGroups.Flag] },
        [.. Enumerable.Range(1, 60).Select(i => new Observation("pass_rate", $"XX_{i}", "2024", i, i >= 58 ? SmallGroups.Flag : null))]);

    /// <summary>
    /// Modelled (ADR-0041): two scenarios as two indicators over three 30-year periods; UAT i: 30 + i ÷ 100 (RCP4.5)
    /// and 31 + i ÷ 100 (RCP8.5) in 2021-2050, U1 highest in 2071-2100; the country 31 and 32.
    /// </summary>
    public static DatasetBuildOutput Projections()
    {
        IndicatorDefinition Tmax(string id, string scenario) =>
            new(id, $"Hottest day ({scenario})", "", "°C", Aggregation.None, 2, [], Kind: IndicatorKind.Modelled, Scenario: scenario);
        return new DatasetBuildOutput(
            Draft("xx-projections", Tmax("tmax_rcp45", "RCP4.5")) with { Indicators = [Tmax("tmax_rcp45", "RCP4.5"), Tmax("tmax_rcp85", "RCP8.5")] },
            [
                .. new[] { ("tmax_rcp45", 0.0), ("tmax_rcp85", 1.0) }.SelectMany(s => Enumerable.Range(1, 60).SelectMany(i => new[]
                {
                    new Observation(s.Item1, $"XX_{i}", "1971-2000", 25 + s.Item2),
                    new Observation(s.Item1, $"XX_{i}", "2021-2050", 30 + s.Item2 + (i / 100.0)),
                    new Observation(s.Item1, $"XX_{i}", "2071-2100", 40 + s.Item2 - (i / 100.0)),
                })),
                new Observation("tmax_rcp45", "XX", "2021-2050", 31),
                new Observation("tmax_rcp85", "XX", "2021-2050", 32),
            ]);
    }

    /// <summary>
    /// Wave 15 traits (ADR-0048): turnout (civic) 40 + i ÷ 10 %, the mayor's party (categorical, code i mod 3) and
    /// voters (plain, 100 i) in UAT i; the country's turnout 45.
    /// </summary>
    public static DatasetBuildOutput Banded()
    {
        var mid = new IndicatorDefinition("mid", "Central value", "", "days", Aggregation.None, 1, [],
            Band: new IndicatorBand("low", "high", "10th–90th percentile of the models"));
        var low = new IndicatorDefinition("low", "Low edge", "", "days", Aggregation.None, 1, []);
        var high = new IndicatorDefinition("high", "High edge", "", "days", Aggregation.None, 1, []);
        return new DatasetBuildOutput(
            Draft("xx-banded", mid) with { Indicators = [mid, low, high] },
            [
                .. Enumerable.Range(1, 60).SelectMany(i => new[]
                {
                    new Observation("mid", $"XX_{i}", "2024", i),
                    new Observation("low", $"XX_{i}", "2024", i - 1),
                    new Observation("high", $"XX_{i}", "2024", i + 1),
                }),
            ]);
    }

    public static DatasetBuildOutput Elections()
    {
        var turnout = new IndicatorDefinition("turnout", "Turnout", "", "%", Aggregation.None, 1, [], Sensitivity: IndicatorSensitivity.Civic);
        var party = new IndicatorDefinition("party", "Mayor's party", "", "", Aggregation.None, 0, [], Sensitivity: IndicatorSensitivity.Civic,
            Categories: [new ValueCategory(0, "A"), new ValueCategory(1, "B"), new ValueCategory(2, "C")]);
        var voters = new IndicatorDefinition("voters", "Voters", "", "persons", Aggregation.Sum, 0, []);
        return new DatasetBuildOutput(
            Draft("xx-elections", turnout) with { Indicators = [turnout, party, voters] },
            [
                .. Enumerable.Range(1, 60).SelectMany(i => new[]
                {
                    new Observation("turnout", $"XX_{i}", "2024", 40 + (i / 10.0)),
                    new Observation("party", $"XX_{i}", "2024", i % 3),
                    new Observation("voters", $"XX_{i}", "2024", 100 * i),
                }),
                new Observation("turnout", "XX", "2024", 45),
            ]);
    }

    /// <summary>A dataset published after the first run: doctors in half the UATs and both counties.</summary>
    public static DatasetBuildOutput Doctors() => new(
        Draft("xx-doctors", new IndicatorDefinition("doctors", "Doctors", "", "persons", Aggregation.Sum, 0, [])),
        [
            .. Enumerable.Range(1, 30).Select(i => new Observation("doctors", $"XX_{i * 2}", "2025", i % 7)),
            new Observation("doctors", "XX1", "2025", 40),
            new Observation("doctors", "XX2", "2025", 60),
        ]);
}

internal sealed class PlaceMemoryStore : IArtifactStore
{
    public Dictionary<string, byte[]> Files { get; } = [];

    public List<string> Writes { get; } = [];

    /// <summary>The write after which the store fails, as a run killed half-way; null: never.</summary>
    public int? FailAfter { get; set; }

    /// <summary>Called with the path before each read; null: nothing.</summary>
    public Action<string>? Reading { get; set; }

    public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

    public byte[]? Read(string relativePath)
    {
        Reading?.Invoke(relativePath);
        return Files.GetValueOrDefault(relativePath);
    }

    public void Write(string relativePath, byte[] bytes)
    {
        if (Writes.Count >= FailAfter)
        {
            throw new IOException("The run stops here.");
        }

        Files[relativePath] = bytes;
        Writes.Add(relativePath);
    }

    public IReadOnlyList<string> List(string relativeDirectory) =>
        [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/'))
            .Order(StringComparer.Ordinal)];

    public void Delete(string relativePath) => Files.Remove(relativePath);
}
