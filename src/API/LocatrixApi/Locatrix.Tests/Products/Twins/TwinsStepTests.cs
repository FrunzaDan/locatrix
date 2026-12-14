using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Twins;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Twins;

/// <summary>
/// The twins step (ADR-0066) over a small published store: the basis read at its period nearest the start year, refused
/// entries (sensitive, modelled, categorical, over the cap) and a missing one reported and left out, places without a
/// basis value counted, a level with too few places skipped, distances that match a recomputation, credits, a file that
/// matches its schema, and an unchanged rerun that leaves the file alone.
/// </summary>
public class TwinsStepTests
{
    private const int Uats = 40;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly string[] Columns = ["indicator", "geo", "period", "value"];
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 6, 0, 0, 0, TimeSpan.Zero);

    private static string Uat(int p) => $"XF_{p:00}";

    [Fact]
    public void The_step_writes_each_places_nearest_places_at_the_start_and_reports_what_it_left_out()
    {
        var (store, step, datasets) = Setup(new Pack());

        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var file = JsonSerializer.Deserialize<TwinsArtifact>(store.Files[TwinsStep.FileOf("XF", GeoLevels.Lau)], Web)!;
        Assert.Equal(("XF", GeoLevels.Lau, 2014, 1), (file.CountryCode, file.Level, file.StartYear, file.ToleranceYears));
        // Population at 2014; density has no 2014, so 2013 (before the start) over 2015; wealth at 2014.
        Assert.Equal(
            [new TwinBasisIndicator("population", "people", "2014"), new TwinBasisIndicator("density", "density", "2013"), new TwinBasisIndicator("wealth", "revenue", "2014")],
            file.Basis);
        // XF_39 has no wealth value: no twins, counted.
        Assert.Equal((Uats - 1, 1), (file.Places.Count, file.PlacesWithout));
        Assert.DoesNotContain(file.Places, p => p.Id == Uat(39));
        Assert.All(file.Places, p => Assert.Equal(TwinsStep.TwinCount, p.Twins.Count));
        Assert.All(file.Places, p => Assert.DoesNotContain(p.Twins, t => t.Id == p.Id || t.Id == Uat(39)));

        // Recompute one place's distances from the published values.
        var place = file.Places.Single(p => p.Id == Uat(10));
        Assert.Equal([10 * 1000.0, 10 * 10.0, 100 - 10.0], place.Values);
        var ranks = TwinFinder.PercentileRanks([.. file.Places.Select(p => p.Values)]);
        var mine = ranks[file.Places.ToList().IndexOf(place)];
        foreach (var twin in place.Twins)
        {
            var other = ranks[file.Places.ToList().FindIndex(p => p.Id == twin.Id)];
            Assert.Equal(TwinFinder.Round(Math.Sqrt(mine.Zip(other).Sum(z => (z.First - z.Second) * (z.First - z.Second)))), twin.Distance);
        }

        // Places on a line: each place's twins are the ones beside it, nearest first.
        var ids = place.Twins.Select(t => t.Id).ToList();
        Assert.Equal([Uat(9), Uat(11)], ids.Take(2).Order(StringComparer.Ordinal));
        Assert.Equal([Uat(8), Uat(12)], ids.Skip(2).Take(2).Order(StringComparer.Ordinal));
        Assert.Contains(ids[4], new[] { Uat(7), Uat(13) });

        Assert.Contains(result.Issues, i => i.Code == TwinsStep.RefusedCode && i.Message.Contains("crimes/rate", StringComparison.Ordinal) && i.Message.Contains("justice", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == TwinsStep.RefusedCode && i.Message.Contains("projection/projected", StringComparison.Ordinal) && i.Message.Contains("modelled", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == TwinsStep.RefusedCode && i.Message.Contains("party/party", StringComparison.Ordinal) && i.Message.Contains("categorical", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == TwinsStep.MissingCode && i.Message.Contains("late/late", StringComparison.Ordinal));
        // Only the wealth part of 2014 was read: the 2020 part is not even valid JSON.
        Assert.DoesNotContain(result.Issues, i => i.Message.Contains("could not be read", StringComparison.Ordinal));
        Assert.Contains(result.Issues, i => i.Code == TwinsStep.LevelCode && i.Context == "XF/lau" && i.Message.Contains("1 of 40 places lack", StringComparison.Ordinal));
        var skipped = Assert.Single(result.Issues, i => i.Code == TwinsStep.LevelSkippedCode);
        Assert.Equal("XF/nuts3", skipped.Context);
        Assert.Equal((DatasetStatus.Partial, Uats - 1), (result.Status, result.RowsPublished));

        // The skipped level still has its file, without places.
        var counties = JsonSerializer.Deserialize<TwinsArtifact>(store.Files[TwinsStep.FileOf("XF", GeoLevels.Nuts3)], Web)!;
        Assert.Empty(counties.Places);

        Assert.Equal(["density", "population", "wealth"], file.Credits!.Contents.Select(c => c.Id));
        Assert.Equal(["eurostat"], file.Credits.Sources.Select(s => s.Id));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.TwinsFile).Text);
        foreach (var path in step.Files)
        {
            using var instance = JsonDocument.Parse(store.Files[path]);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
        }
    }

    [Fact]
    public void An_unchanged_rerun_leaves_the_files_and_the_fingerprint_and_dependencies_name_only_the_basis()
    {
        var (store, step, datasets) = Setup(new Pack());
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        var bytes = store.Files[TwinsStep.FileOf("XF", GeoLevels.Lau)];

        step.Run(Geographies(), datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);

        Assert.Same(bytes, store.Files[TwinsStep.FileOf("XF", GeoLevels.Lau)]);
        var parts = step.Fingerprint(new Dictionary<string, string> { ["XF"] = "geo" }, datasets);
        Assert.Equal(StepCode.HashOf(typeof(TwinsStep)), parts.Code);
        Assert.Equal(["crimes", "density", "late", "party", "population", "projection", "wealth"], parts.Datasets!.Keys.Order(StringComparer.Ordinal));
        IPipelineStep[] steps = [new FakeStep("population"), new FakeStep("unrelated"), new FakeStep("wealth")];
        Assert.Equal(["population", "wealth"], ((IPipelineStep)step).DependsOn(steps)!.Order(StringComparer.Ordinal));
        Assert.Equal([TwinsStep.FileOf("XF", GeoLevels.Nuts3), TwinsStep.FileOf("XF", GeoLevels.Lau)], step.Files);
    }

    [Fact]
    public void A_large_level_is_split_per_parent_into_an_index_and_parts_that_hold_the_same_twins()
    {
        var (whole, wholeStep, datasets) = Setup(new Pack());
        wholeStep.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        var all = JsonSerializer.Deserialize<TwinsArtifact>(whole.Files[TwinsStep.FileOf("XF", GeoLevels.Lau)], Web)!;
        var (store, step, _) = Setup(new Pack(), splitBytes: 1);

        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        var index = JsonSerializer.Deserialize<TwinsArtifact>(store.Files[TwinsStep.FileOf("XF", GeoLevels.Lau)], Web)!;
        Assert.Empty(index.Places);
        Assert.Equal(all.Basis, index.Basis);
        Assert.Equal((all.StartYear, all.PlacesWithout), (index.StartYear, index.PlacesWithout));
        Assert.Equal(["XF0", "XF1", "XF2", "XF3", "XF4"], index.Parts!.Select(p => p.ParentId));
        Assert.Equal([8, 8, 8, 8, 7], index.Parts!.Select(p => p.Places));
        Assert.Contains(result.Issues, i => i.Code == TwinsStep.LevelCode && i.Message.Contains("split into 5 parts", StringComparison.Ordinal));
        // The skipped county level has no places: not split.
        Assert.Null(JsonSerializer.Deserialize<TwinsArtifact>(store.Files[TwinsStep.FileOf("XF", GeoLevels.Nuts3)], Web)!.Parts);

        var values = all.Places.ToDictionary(p => p.Id, p => p.Values);
        var places = new List<TwinPlace>();
        foreach (var part in index.Parts!)
        {
            Assert.Equal(TwinsStep.PartOf("XF", GeoLevels.Lau, part.ParentId), part.Path);
            var bytes = store.Files[part.Path];
            Assert.Equal(Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(bytes))[..8], part.Hash);
            var file = JsonSerializer.Deserialize<TwinsArtifact>(bytes, Web)!;
            Assert.Equal((part.ParentId, part.ParentId == "XF4" ? 1 : 0), (file.ParentId, file.PlacesWithout));
            Assert.All(file.Places, p => Assert.Equal(part.ParentId, $"XF{int.Parse(p.Id[3..], CultureInfo.InvariantCulture) / 8}"));
            // Every twin's start values are in the part: its own places or the others, never both.
            var own = file.Places.Select(p => p.Id).ToHashSet();
            var others = file.Others!.ToDictionary(o => o.Id, o => o.Values);
            Assert.All(file.Places.SelectMany(p => p.Twins), t => Assert.True(own.Contains(t.Id) ^ others.ContainsKey(t.Id)));
            Assert.All(others, o => Assert.Equal(values[o.Key], o.Value));
            places.AddRange(file.Places);
        }

        // The parts hold the whole file's places and twins, nothing more.
        Assert.Equal(JsonSerializer.Serialize(all.Places, Web), JsonSerializer.Serialize(places.OrderBy(p => p.Id, StringComparer.Ordinal), Web));

        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.TwinsFile).Text);
        Assert.Equal(2 + 5, step.Files.Count);
        foreach (var path in step.Files)
        {
            using var instance = JsonDocument.Parse(store.Files[path]);
            Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
        }

        // An unchanged rerun leaves every file; a level no longer split drops its parts.
        var before = step.Files.ToDictionary(f => f, f => store.Files[f]);
        step.Run(Geographies(), datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);
        Assert.All(before, f => Assert.Same(f.Value, store.Files[f.Key]));
        var (_, unsplit, _) = Setup(new Pack(), into: store);
        unsplit.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith(TwinsStep.PartsFolderOf("XF", GeoLevels.Lau) + "/", StringComparison.Ordinal));
        Assert.Equal(all.Places.Count, JsonSerializer.Deserialize<TwinsArtifact>(store.Files[TwinsStep.FileOf("XF", GeoLevels.Lau)], Web)!.Places.Count);
    }

    [Fact]
    public void A_country_without_a_basis_has_no_step_and_a_basis_without_a_population_is_a_warning()
    {
        var (_, none, _) = Setup(new Pack { Basis = [] });
        Assert.False(none.Active);

        var (_, step, datasets) = Setup(new Pack
        {
            Basis = [new(GeoLevels.Lau, 2014, 1, [new("density", "density"), new("wealth", "revenue")])],
        });
        var result = step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

        Assert.Contains(result.Issues, i => i.Code == TwinsStep.RefusedCode && i.Message.Contains("no basis indicator is a population", StringComparison.Ordinal));
    }

    [Fact]
    public void At_most_six_basis_indicators_are_used_and_the_next_is_refused()
    {
        var (_, _, datasets) = Setup(new Pack());
        var issues = new IssueLog();
        var copies = Enumerable.Range(0, 7).Select(i => datasets[0] with { Id = $"p{i}" }).ToList();

        var accepted = TwinBasisRules.Accepted("XF", new(GeoLevels.Lau, 2014, 1, [.. copies.Select(c => new IndicatorRef(c.Id, "people"))]), copies, issues);

        Assert.Equal(["p0", "p1", "p2", "p3", "p4", "p5"], accepted.Select(a => a.Indicator.DatasetId));
        var refused = Assert.Single(issues.Issues);
        Assert.Contains("p6/people is over the basis cap of 6", refused.Message, StringComparison.Ordinal);
    }

    private static Dictionary<string, GeographyReference> Geographies() => new() { ["XF"] = Geography() };

    private static (MemoryStore Store, TwinsStep Step, IReadOnlyList<DatasetInfo> Datasets) Setup(Pack pack, int splitBytes = TwinsStep.DefaultSplitBytes, MemoryStore? into = null)
    {
        var store = into ?? new MemoryStore();
        ICountryPack[] packs = [pack];
        var step = new TwinsStep(store, new ArtifactPublisher(store, packs), packs, splitBytes);
        var all = Enumerable.Range(0, Uats).ToList();
        var datasets = new List<DatasetInfo>
        {
            Publish(store, "population", Indicator("people") with { Aggregation = Aggregation.Sum, Concept = IndicatorConcept.PopulationDomicile },
                all.Select(p => (p, "2014", p * 1000.0)).Concat(all.Select(p => (p, "2020", 1.0)))),
            Publish(store, "density", Indicator("density"), all.Select(p => (p, "2013", p * 10.0)).Concat(all.Select(p => (p, "2015", 5.0)))),
            PublishSplit(store, "wealth", Indicator("revenue"), all.Take(Uats - 1).Select(p => (p, "2014", 100.0 - p))),
            Publish(store, "crimes", Indicator("rate") with { Sensitivity = IndicatorSensitivity.Justice }, all.Select(p => (p, "2014", 1.0))),
            Publish(store, "projection", Indicator("projected") with { Kind = IndicatorKind.Modelled }, all.Select(p => (p, "2014", 1.0))),
            Publish(store, "party", Indicator("party") with { Categories = [new ValueCategory(1, "A", null)] }, all.Select(p => (p, "2014", 1.0))),
            Publish(store, "late", Indicator("late"), all.Select(p => (p, "2020", 1.0))),
        };
        return (store, step, datasets);
    }

    private static IndicatorDefinition Indicator(string id) => new(id, id, "", "unit", Aggregation.None, 1, []);

    private static DatasetInfo Publish(MemoryStore store, string id, IndicatorDefinition indicator, IEnumerable<(int Place, string Period, double Value)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            datasetId = id,
            version = "v1",
            columns = Columns,
            rows = rows.Select(r => new object[] { indicator.Id, Uat(r.Place), r.Period, r.Value }),
        });
        return new DatasetInfo(id, id, "", id, [], ["eurostat"], "XF", [GeoLevels.Lau], TemporalResolution.Annual, "yearly", ["2014"], [indicator], 0, 0,
            DatasetStatus.Published, "v1", path, new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []));
    }

    /// <summary>A dataset in yearly parts whose 2020 part is broken: the step must read only the parts near the start year.</summary>
    private static DatasetInfo PublishSplit(MemoryStore store, string id, IndicatorDefinition indicator, IEnumerable<(int Place, string Period, double Value)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        store.Files[$"datasets/{id}/years/2020.json"] = "{ not json"u8.ToArray();
        store.Files[$"datasets/{id}/years/2014.json"] = JsonSerializer.SerializeToUtf8Bytes(new
        {
            datasetId = id,
            year = "2014",
            columns = Columns,
            rows = rows.Select(r => new object[] { indicator.Id, Uat(r.Place), r.Period, r.Value }),
        });
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["datasetId"] = id,
            ["version"] = "v1",
            ["columns"] = Columns,
            ["parts"] = new[]
            {
                new { year = "2014", path = $"datasets/{id}/years/2014.json", observationCount = 39, hash = "00000000" },
                new { year = "2020", path = $"datasets/{id}/years/2020.json", observationCount = 40, hash = "00000000" },
            },
        });
        return new DatasetInfo(id, id, "", id, [], ["eurostat"], "XF", [GeoLevels.Lau], TemporalResolution.Annual, "yearly", ["2014", "2020"], [indicator], 0, 0,
            DatasetStatus.Published, "v1", path, new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []));
    }

    /// <summary>Fictland: 5 provinces of 8 municipalities each.</summary>
    private static GeographyReference Geography()
    {
        var entities = new List<GeoEntity> { new("XF", "XF", GeoLevels.Country, "Fictland", null, RomanianCodes.Of()) };
        entities.AddRange(Enumerable.Range(0, 5).Select(g => new GeoEntity($"XF{g}", "XF", GeoLevels.Nuts3, $"Province {g}", "XF", RomanianCodes.Of())));
        entities.AddRange(Enumerable.Range(0, Uats).Select(p => new GeoEntity(Uat(p), "XF", GeoLevels.Lau, $"Town {p.ToString(CultureInfo.InvariantCulture)}", $"XF{p / 8}", RomanianCodes.Of())));
        return new GeographyReference("XF", "Fictland register 2026", "test://XF", entities);
    }

    private sealed class FakeStep(string id) : IPipelineStep
    {
        public string Id => id;

        public PipelinePhase Phase => PipelinePhase.Datasets;

        public bool Active => true;

        public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

        public Task ExecuteAsync(StepContext context, CancellationToken ct) => Task.CompletedTask;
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

        public IReadOnlyList<TwinBasisLevel> Basis { get; init; } =
        [
            new(GeoLevels.Nuts3, 2014, 1, [new("population", "people"), new("density", "density")]),
            new(GeoLevels.Lau, 2014, 1,
            [
                new("population", "people"),
                new("crimes", "rate"),
                new("density", "density"),
                new("projection", "projected"),
                new("party", "party"),
                new("wealth", "revenue"),
                new("late", "late"),
            ]),
        ];

        public IReadOnlyList<TwinBasisLevel> TwinBasis => Basis;

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => Task.FromResult(Geography());

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) =>
            [new(GeoLevels.Country, "Country", false), new(GeoLevels.Nuts3, "Province", false), new(GeoLevels.Lau, "Town", false)];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/', StringComparison.Ordinal)).Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
