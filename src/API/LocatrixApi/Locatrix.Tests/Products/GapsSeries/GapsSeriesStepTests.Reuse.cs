using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Products.GapsSeries;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Products.GapsSeries;

/// <summary>
/// The incremental run (<see cref="GapsSeriesState"/>) over four datasets: "yearly" (a rate weighted by "pop"), "pop" (the
/// population), "plain" (no rate) and "onefile". A dataset is read again only when something its files are computed from
/// changed or a file is not the recorded one; every other keeps its files and repeats its issues; nothing half written is
/// ever vouched for.
/// </summary>
public partial class GapsSeriesStepTests
{
    private static readonly string YearlyPath = GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "yearly");
    private static readonly string StatePath = GapsSeriesState.PathOf("XF");

    [Fact]
    public void Nothing_changed_reads_no_dataset_and_reports_the_same()
    {
        var (store, step, datasets) = Published();
        var first = Run(step, datasets);
        store.Writes.Clear();
        store.Reads.Clear();

        var second = Run(step, datasets);

        Assert.Empty(store.Writes);
        Assert.Empty(Read(store));
        Assert.Contains("0 of 4 datasets computed, 4 with files reused", Mode(second), StringComparison.Ordinal);
        Assert.Equal((first.RowsRead, first.RowsPublished, first.Status), (second.RowsRead, second.RowsPublished, second.Status));
        Assert.True(first.RowsRead > 0);
    }

    /// <summary>What a dataset's files are computed from, changed one part at a time: only that dataset is read again.</summary>
    public static TheoryData<string> DatasetChanges => [.. Changes.Keys];

    private static readonly Dictionary<string, Func<DatasetInfo, DatasetInfo>> Changes = new(StringComparer.Ordinal)
    {
        ["version"] = d => d with { Version = "20261215-ffffffff" },
        ["status"] = d => d with { Status = DatasetStatus.Partial },
        ["indicator definition"] = d => d with { Indicators = [.. d.Indicators.Select(i => i with { Unit = "persons" })] },
        ["indicator no longer ranked"] = d => d with { Indicators = [.. d.Indicators.Select(i => i with { Sensitivity = IndicatorSensitivity.Civic }), Indicator("other")] },
        ["flag meaning"] = d => d with { Flags = [new ObservationFlag("g", "none mapped", 2)] },
        ["category"] = d => d with { Category = "economy" },
        ["licence"] = d => d with { Licence = new Licence("x", "X", "https://example.org", CommercialUse.Allowed) },
        ["title in the credits"] = d => d with { Title = "Another title" },
        ["sources in the credits"] = d => d with { SourceIds = ["ins-tempo"] },
        ["levels"] = d => d with { GeoLevels = [GeoLevels.Lau] },
        ["file"] = d => d with { ObservationsPath = "datasets/plain/other.json" },
    };

    [Theory]
    [MemberData(nameof(DatasetChanges))]
    public void A_changed_dataset_alone_is_computed_again(string change)
    {
        var (store, step, datasets) = Published();
        store.Files["datasets/plain/other.json"] = store.Files["datasets/plain/observations.json"];
        Run(step, datasets);
        store.Reads.Clear();
        List<DatasetInfo> changed = [.. datasets.Select(d => d.Id == "plain" ? Changes[change](d) : d)];

        var result = Run(step, changed);

        Assert.Equal(["plain"], Read(store));
        Assert.Contains("1 of 4 datasets computed (1 changed: plain), 3 with files reused", Mode(result), StringComparison.Ordinal);
        AssertAsFromScratch(store, changed);
    }

    public static TheoryData<string> PopulationChanges => ["version", "status", "periods", "levels", "file", "definition", "gone", "order"];

    [Theory]
    [MemberData(nameof(PopulationChanges))]
    public void A_changed_population_computes_the_rates_it_may_weight_and_nothing_else(string change)
    {
        var (store, step, datasets) = Published();
        store.Files["datasets/pop/other.json"] = store.Files["datasets/pop/observations.json"];
        var second = datasets.Single(d => d.Id == "pop") with { Id = "pop2", ObservationsPath = "datasets/pop/other.json" };
        datasets = [.. datasets, second];
        Run(step, datasets);
        store.Reads.Clear();
        List<DatasetInfo> changed = change switch
        {
            "gone" => [.. datasets.Where(d => d.Id != "pop")],
            "order" => [second, .. datasets.Where(d => d.Id != "pop2")], // the last tie-break between two populations
            _ => [.. datasets.Select(d => d.Id != "pop" ? d : change switch
            {
                "version" => d with { Version = "20261215-ffffffff" },
                "status" => d with { Status = DatasetStatus.Partial },
                "periods" => d with { Periods = ["2024"] },
                "levels" => d with { GeoLevels = [GeoLevels.Nuts3] },
                "file" => d with { ObservationsPath = "datasets/pop/other.json" },
                _ => d with { Indicators = [.. d.Indicators.Select(i => i with { Concept = null })] },
            })],
        };

        var result = Run(step, changed);

        Assert.Contains("yearly", Mode(result), StringComparison.Ordinal);
        Assert.DoesNotContain("plain", Read(store));
        AssertAsFromScratch(store, changed);
    }

    [Fact]
    public void A_file_missing_or_changed_is_computed_again()
    {
        var (store, step, datasets) = Published();
        Run(step, datasets);
        var whole = store.Files[YearlyPath];

        foreach (var damage in new Action[] { () => store.Files.Remove(YearlyPath), () => store.Files[YearlyPath] = whole[..^10] })
        {
            damage();
            store.Reads.Clear();

            var result = Run(step, datasets);

            Assert.Equal(["pop", "yearly"], Read(store)); // and the population it is weighted by
            Assert.Contains("1 with a file missing or changed: yearly", Mode(result), StringComparison.Ordinal);
            Assert.Equal(whole, store.Files[YearlyPath]);
        }
    }

    [Theory]
    [InlineData("gone", "no state of the published files")]
    [InlineData("cut short", "no state of the published files")]
    [InlineData("empty object", "no state of the published files")]
    [InlineData("code", "the step's code changed")]
    [InlineData("places", "the country's places changed")]
    public void A_state_that_does_not_fit_computes_everything(string change, string reason)
    {
        var (store, step, datasets) = Published();
        Run(step, datasets);
        var bytes = store.Files[StatePath];
        var state = GapsSeriesState.Read(bytes)!;
        switch (change)
        {
            case "gone": store.Files.Remove(StatePath); break;
            case "cut short": store.Files[StatePath] = bytes[..^10]; break;
            case "empty object": store.Files[StatePath] = "{}"u8.ToArray(); break;
            case "code": store.Files[StatePath] = (state with { Code = "0" }).ToBytes(); break;
            default: store.Files[StatePath] = (state with { Places = "0" }).ToBytes(); break;
        }

        store.Reads.Clear();
        var result = Run(step, datasets);

        Assert.Equal(["onefile", "plain", "pop", "yearly"], Read(store));
        Assert.Contains($"all 4 datasets computed ({reason})", Mode(result), StringComparison.Ordinal);
        Assert.Equal(bytes, store.Files[StatePath]);
    }

    [Fact]
    public void The_places_are_keyed_by_level_id_and_order()
    {
        static string Of(params (string Level, string[] Ids)[] levels) => GapsSeriesState.PlacesOf(levels.Select(l => KeyValuePair.Create(l.Level, l.Ids.ToList())));
        string[] hashes = [Of(("lau", ["a", "b"])), Of(("lau", ["b", "a"])), Of(("lau", ["a", "c"])), Of(("nuts3", ["a", "b"])), Of(("lau", ["a", "b"]), ("nuts3", ["c"]))];
        Assert.Equal(hashes.Length, hashes.Distinct().Count());
    }

    [Fact]
    public async Task Asked_for_by_name_or_forced_it_computes_everything_and_as_a_dependent_only_what_changed()
    {
        var (store, step, datasets) = Published();
        Run(step, datasets);
        var publisher = new ArtifactPublisher(store, [new Pack()]);

        foreach (var (options, requested, all) in new (PipelineOptions, string, bool)[]
        {
            (new PipelineOptions(new HashSet<string> { GapsSeriesStep.StepId }), GapsSeriesStep.StepId, true),
            (new PipelineOptions(OnlyIds: null) { Force = true }, "plain", true),
            (new PipelineOptions(new HashSet<string> { "plain" }), "plain", false),
        })
        {
            var selection = new StepSelection(new HashSet<string> { requested }, [GapsSeriesStep.StepId], []);
            var context = new StepContext(new NoRaw(), publisher, NullLogger.Instance, options, selection, null, null, null, BuildTime, [new Pack()]);
            context.Geographies["XF"] = Geography();
            context.GeographyHashes["XF"] = "g";
            context.Datasets.AddRange(datasets);

            await step.ExecuteAsync(context, TestContext.Current.CancellationToken);

            Assert.Contains(all ? "all 4 datasets computed (asked for)" : "0 of 4 datasets computed", Mode(Assert.Single(context.Steps)), StringComparison.Ordinal);
        }
    }

    [Fact]
    public void Issues_of_reused_datasets_are_reported_again()
    {
        var (store, step, datasets) = Published();
        // A population published as one file weights nothing (an info), a source not in the registry is a warning.
        store.Files["datasets/pop/observations.json"] = store.Files["datasets/onefile/observations.json"];
        datasets = [.. datasets.Select(d => d.Id == "plain" ? d with { SourceIds = ["eurostat", "no-such-source"] } : d)];

        var first = Run(step, datasets);
        store.Reads.Clear();
        var second = Run(step, datasets);

        Assert.Empty(Read(store));
        Assert.Single(second.Issues, i => i.Code == GapsPopulations.UnusedCode);
        Assert.Single(second.Issues, i => i.Code == IssueCodes.CreditsSourceUnknown);
        Assert.Equal(DatasetStatus.Partial, second.Status);
        Assert.Equal(AboutTheData(first), AboutTheData(second));
    }

    [Fact]
    public void A_dataset_or_population_that_could_not_be_read_is_tried_again_by_the_next_run()
    {
        foreach (var id in new[] { "plain", "pop" })
        {
            var (store, step, datasets) = Published();
            var path = $"datasets/{id}/years/2025.json";
            var part = store.Files[path];
            store.Files.Remove(path);

            var result = Run(step, datasets);
            Assert.Equal(DatasetStatus.Partial, result.Status);
            // What needed the file is not in the state; the others are.
            Assert.Equal(id == "plain" ? ["onefile", "pop", "yearly"] : ["onefile", "plain"], GapsSeriesState.Read(store.Files[StatePath])!.Datasets.Select(d => d.Id));

            store.Files[path] = part;
            Assert.Equal(DatasetStatus.Published, Run(step, datasets).Status);
            AssertAsFromScratch(store, datasets);
        }
    }

    [Fact]
    public void A_run_killed_while_writing_leaves_no_state_vouching_for_what_it_wrote()
    {
        foreach (var killedAt in new[] { YearlyPath, GapsSeriesStep.IndexOf("XF"), StatePath })
        {
            var (store, step, datasets) = Published();
            Run(step, datasets);
            var state = store.Files[StatePath];
            // Every dataset changes and the run is killed: "plain" and "pop" (before "yearly") are already written.
            List<DatasetInfo> changed = [.. datasets.Select(d => d with { Version = "20261215-ffffffff" })];
            store.KilledAt = killedAt;
            Assert.Throws<IOException>(() => Run(step, changed));
            store.KilledAt = null;
            Assert.Equal(state, store.Files[StatePath]);

            // The inputs go back to what the old state describes: the files written since are not taken for its own.
            var result = Run(step, datasets);
            Assert.Contains("with a file missing or changed: plain, pop", Mode(result), StringComparison.Ordinal);
            AssertAsFromScratch(store, datasets);
        }
    }

    [Fact]
    public void The_first_run_killed_leaves_no_state()
    {
        var (store, step, datasets) = Published();
        store.KilledAt = YearlyPath;
        Assert.Throws<IOException>(() => Run(step, datasets));
        Assert.False(store.Files.ContainsKey(StatePath));
    }

    [Fact]
    public void A_dataset_that_left_the_catalog_loses_its_file_and_its_state()
    {
        var (store, step, datasets) = Published();
        Run(step, datasets);
        store.Reads.Clear();

        Run(step, [.. datasets.Where(d => d.Id != "plain")]);

        Assert.Empty(Read(store));
        Assert.False(store.Files.ContainsKey(GapsSeriesStep.FileOf("XF", GeoLevels.Lau, "plain")));
        Assert.DoesNotContain("plain", Encoding.UTF8.GetString(store.Files[StatePath]), StringComparison.Ordinal);
    }

    /// <summary>The published files are those a run with no earlier file writes.</summary>
    private static void AssertAsFromScratch(MemoryStore store, IReadOnlyList<DatasetInfo> datasets)
    {
        var fresh = new MemoryStore();
        foreach (var (path, bytes) in store.Files.Where(f => !f.Key.StartsWith("gaps/", StringComparison.Ordinal)))
        {
            fresh.Files[path] = bytes;
        }

        ICountryPack[] packs = [new Pack()];
        Run(new GapsSeriesStep(fresh, new ArtifactPublisher(fresh, packs), packs), datasets);
        Assert.Equal(Text(fresh), Text(store));

        static SortedDictionary<string, string> Text(MemoryStore s) => new(s.Files.Where(f => f.Key.StartsWith("gaps/", StringComparison.Ordinal))
            .ToDictionary(f => f.Key, f => Encoding.UTF8.GetString(f.Value)), StringComparer.Ordinal);
    }

    private static BuildStepResult Run(GapsSeriesStep step, IReadOnlyList<DatasetInfo> datasets) =>
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

    private static string Mode(BuildStepResult result) => Assert.Single(result.Issues, i => i.Code == GapsSeriesStep.ModeCode).Message;

    /// <summary>The issues without the two that say what this run did and how long it took.</summary>
    private static IEnumerable<BuildIssue> AboutTheData(BuildStepResult result) =>
        result.Issues.Where(i => i.Code is not (GapsSeriesStep.ModeCode or GapsSeriesStep.SummaryCode));

    /// <summary>The datasets whose files were read.</summary>
    private static List<string> Read(MemoryStore store) =>
        [.. store.Reads.Where(r => r.StartsWith("datasets/", StringComparison.Ordinal)).Select(r => r.Split('/')[1]).Distinct().Order(StringComparer.Ordinal)];

    /// <summary>The four datasets of the class summary, readable, over the store of <see cref="Setup"/>.</summary>
    private static (MemoryStore Store, GapsSeriesStep Step, IReadOnlyList<DatasetInfo> Datasets) Published()
    {
        var (store, step, datasets) = Setup();
        var places = Enumerable.Range(0, Uats).ToList();
        var yearly = datasets.Single(d => d.Id == "yearly");
        yearly = yearly with { Indicators = [.. yearly.Indicators.Select(i => i.Id == "rate" ? i with { Unit = "% of people" } : i)] };
        var population = PublishYearly(store, "pop",
            [Indicator("population") with { Unit = "persons", Aggregation = Aggregation.Sum, Concept = IndicatorConcept.PopulationDomicile }],
            new()
            {
                ["2024"] = [.. places.Select(p => new object[] { "population", Uat(p), "2024", 100.0 * (p + 1), null! })],
                ["2025"] = [.. places.Select(p => new object[] { "population", Uat(p), "2025", 90.0 * (p + 2), null! })],
            }, new() { ["population"] = new() { [GeoLevels.Lau] = ["2024", "2025"] } }) with
        { Periods = ["2024", "2025"] };
        var plain = PublishYearly(store, "plain", [Indicator("count")], new()
        {
            ["2025"] = [.. places.Select(p => new object[] { "count", Uat(p), "2025", p * 3.0, p == 0 ? "g" : null! })],
        }, new() { ["count"] = new() { [GeoLevels.Lau] = ["2025"] } }) with
        { Flags = [new ObservationFlag("g", "none mapped", 1, CoverageGap: true)] };
        return (store, step, [plain, population, yearly, datasets.Single(d => d.Id == "onefile")]);
    }

    /// <summary>The step reads no source file.</summary>
    private sealed class NoRaw : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
