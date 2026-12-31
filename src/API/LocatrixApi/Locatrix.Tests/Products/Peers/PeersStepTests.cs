using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Peers;
using Locatrix.Cli.Schema;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Products.Peers;

/// <summary>
/// The peers step (ADR-0147) over a small published store: the finest level every trait has, the latest period with enough
/// places, means over years with their breaks, what is refused or missing, a file that matches its schema and an unchanged
/// rerun that leaves it alone.
/// </summary>
public class PeersStepTests
{
    private const int Towns = 30;
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 31, 0, 0, 0, TimeSpan.Zero);
    private static readonly IEnumerable<int> All = Enumerable.Range(0, Towns);
    private readonly MemoryStore _store = new();

    private static string Town(int p) => $"XF_{p:00}";

    [Fact]
    public void The_file_has_the_traits_measures_and_checks_of_the_finest_level_every_trait_has()
    {
        var datasets = Traits();
        datasets.Add(Publish("jobs", Rate("rate"), [.. All.Select(p => (p, "2024", p + 0.26, (string?)null)), (0, "2025", 9, null)]));
        datasets.Add(Publish("away", Rate("share"), All.Select(p => (p, "2021", (double)p, (string?)null))));
        var step = Step(Residents, Older, Figure("jobs", "measure", "jobs/rate"), Figure("away", "check", "away/share", "\"number\": 20"));

        var result = Run(step, datasets);

        Assert.Equal([PeersStep.FileOf("XF", GeoLevels.Lau)], step.Files(Geographies(), datasets));
        var file = Published();
        Assert.Equal(("XF", GeoLevels.Lau, 20), (file.CountryCode, file.Level, file.Count));
        Assert.Equal(All.Select(Town), file.Places);
        Assert.Equal(["residents", "older"], file.Traits.Select(t => t.Id));
        // 2025 has one place of 30: the latest period with values for half of them is 2024; one decimal.
        var jobs = Assert.Single(file.Measures);
        Assert.Equal(("jobs", "rate", "2024", null, 0.3), (jobs.DatasetId, jobs.IndicatorId, jobs.Period, jobs.FromPeriod, jobs.Values[0]));
        Assert.Equal("away", Assert.Single(file.Checks!).Id);
        Assert.Equal(["age", "away", "jobs", "people"], file.Credits!.Contents.Select(c => c.Id));
        Assert.Equal(DatasetStatus.Published, result.Status);
        Assert.Contains(result.Issues, i => i.Code == PeersStep.LevelCode && i.Message.Contains("30 of 30 places have every trait", StringComparison.Ordinal));
        using var schema = JsonDocument.Parse(ArtifactSchemas.Build().Single(s => s.FileName == ArtifactSchemas.PeersFile).Text);
        using var instance = JsonDocument.Parse(_store.Files[PeersStep.FileOf("XF", GeoLevels.Lau)]);
        Assert.Empty(new JsonSchemaValidator(schema.RootElement).Validate(instance.RootElement));
    }

    [Fact]
    public void A_trait_that_is_not_published_is_a_warning_and_the_file_has_the_others()
    {
        var step = Step(Residents, Figure("city-distance", "trait", "distance/km"), Older);

        var result = Run(step, Traits());

        Assert.Equal(["residents", "older"], Published().Traits.Select(t => t.Id));
        var missing = Assert.Single(result.Issues, i => i.Severity == IssueSeverity.Warning);
        Assert.Equal(PeersStep.MissingCode, missing.Code);
        Assert.Contains("'city-distance' (distance/km) is not published", missing.Message, StringComparison.Ordinal);
        Assert.Equal(DatasetStatus.Partial, result.Status);
    }

    [Fact]
    public void One_trait_alone_compares_nothing()
    {
        var result = Run(Step(Residents), Traits());

        Assert.Empty(Published().Places);
        Assert.Empty(Published().Traits);
        Assert.Contains(result.Issues, i => i.Code == PeersStep.LevelSkippedCode && i.Severity == IssueSeverity.Warning);
    }

    [Fact]
    public void Sensitive_modelled_and_categorical_figures_a_measure_that_is_a_trait_and_misread_figures_are_refused()
    {
        var datasets = Traits();
        var values = All.Select(p => (p, "2024", (double)p, (string?)null)).ToList();
        datasets.Add(Publish("crime", Rate("rate") with { Sensitivity = IndicatorSensitivity.Justice }, values));
        datasets.Add(Publish("forecast", Rate("rate") with { Kind = IndicatorKind.Modelled }, values));
        datasets.Add(Publish("party", Rate("party") with { Categories = [new ValueCategory(1, "A", null)] }, values));
        // Six places at 0: no logarithm.
        datasets.Add(Publish("zeros", Rate("rate"), All.Select(p => (p, "2024", p < 6 ? 0.0 : p, (string?)null))));

        var result = Run(Step(
            Residents, Older, Figure("crime", "trait", "crime/rate"), Figure("forecast", "measure", "forecast/rate"), Figure("party", "measure", "party/party"),
            Figure("same", "measure", "age/share"), Figure("zeros", "trait", "zeros/rate", "\"op\": \"log\""),
            Figure("other", "colour", "age/share"), Figure("one-year", "measure", "age/share", "\"number\": 1"), Figure("no-limit", "check", "age/share")), datasets);

        Assert.Equal(["residents", "older"], Published().Traits.Select(t => t.Id));
        Assert.Empty(Published().Measures);
        Assert.Null(Published().Checks);
        var refused = result.Issues.Where(i => i.Code == PeersStep.RefusedCode).Select(i => i.Message).ToList();
        Assert.Equal(5, refused.Count);
        Assert.All(["sensitive", "modelled", "categorical", "also a trait", "which 6 places"], why => Assert.Single(refused, m => m.Contains(why, StringComparison.Ordinal)));
        Assert.Equal(3, result.Issues.Count(i => i.Code == PeersStep.InvalidCode));
    }

    [Fact]
    public void A_mean_covers_the_last_years_and_a_place_needs_each_of_them()
    {
        var datasets = Traits();
        datasets.Add(Publish("homes", Rate("rate"),
        [
            .. All.Select(p => (p, "2022", 100.0, (string?)null)),
            .. All.Select(p => (p, "2023", 1.0, (string?)null)),
            .. All.Where(p => p != 1).Select(p => (p, "2024", p == 2 ? 5.0 : 2.0, p is 2 or 3 ? "gap" : (string?)null)),
            .. All.Where(p => p != 3).Select(p => (p, "2025", 4.0, p == 4 ? "small" : (string?)null)),
        ]));

        Run(Step(Residents, Older, Figure("homes", "measure", "homes/rate", "\"number\": 3")), datasets);

        var homes = Assert.Single(Published().Measures);
        Assert.Equal(("2023", "2025"), (homes.FromPeriod, homes.Period));
        // All three years; one missing; a coverage gap; two missing (a gap and no value); a small group; all three.
        Assert.Equal([2.3, null, null, null, null, 2.3], homes.Values.Take(6));
    }

    [Fact]
    public void Years_of_a_small_group_count_in_a_mean_when_they_have_twenty_people_together()
    {
        // Town 0: 12 + 11 + 10 people; town 1: 6 + 5 + 4; town 2: 15 + 15 and a year without a value; town 3: two large years and a small one.
        var datasets = Traits();
        var people = new Dictionary<int, double[]> { [0] = [12, 11, 10], [1] = [6, 5, 4], [2] = [15, 15, 0], [3] = [25, 25, 10] };
        double Of(int p, int y) => people.TryGetValue(p, out var n) ? n[y] : 30;
        IEnumerable<(int, int, string)> years = All.SelectMany(p => Enumerable.Range(0, 3).Select(y => (p, y, (2025 - y).ToString(CultureInfo.InvariantCulture))));
        var rows = years.Where(r => Of(r.Item1, r.Item2) > 0).Select(r =>
            new Observation("mark", Town(r.Item1), r.Item3, r.Item2 + 5, Of(r.Item1, r.Item2) < 20 ? "small" : null)).ToList();
        var info = Publish("exam", Rate("mark"), []);
        _store.Files[info.ObservationsPath] = ObservationFiles.Whole("exam", "v1",
            [.. rows, .. years.Select(r => new Observation("sat", Town(r.Item1), r.Item3, Of(r.Item1, r.Item2)))]);
        datasets.Add(info with { Indicators = [Rate("mark"), Rate("sat")] });
        const string Pooled = "{\"id\": \"marks\", \"group\": \"measure\", \"number\": 3, \"refs\": [{\"datasetId\": \"exam\", \"indicatorId\": \"mark\"}, {\"datasetId\": \"exam\", \"indicatorId\": \"sat\"}]}";

        Run(Step(Residents, Older, Pooled), datasets);
        Assert.Equal([6.0, null, null, 6.0, 6.0], Assert.Single(Published().Measures).Values.Take(5));

        // Without the counts a small group is left out of the mean.
        Run(Step(Residents, Older, Figure("marks", "measure", "exam/mark", "\"number\": 3")), datasets);
        Assert.Equal([null, null, null, null, 6.0], Assert.Single(Published().Measures).Values.Take(5));
    }

    [Theory]
    [InlineData("2024", "2024", 3.0)]
    [InlineData("2023", "2023", 2.3)]
    [InlineData("2025", null, null)]
    public void A_mean_starts_at_the_last_break_in_the_series(string breakAt, string? from, double? mean)
    {
        var datasets = Traits();
        datasets.Add(Publish("homes", Rate("rate"), new[] { ("2023", 1.0), ("2024", 2.0), ("2025", 4.0) }
            .SelectMany(y => All.Select(p => (p, y.Item1, y.Item2, y.Item1 == breakAt ? "break" : (string?)null)))));

        var result = Run(Step(Residents, Older, Figure("homes", "measure", "homes/rate", "\"number\": 3")), datasets);

        var homes = Published().Measures.SingleOrDefault();
        Assert.Equal((from, mean), (homes?.FromPeriod, homes?.Values[0]));
        Assert.Equal(from is null ? 1 : 0, result.Issues.Count(i => i.Code == PeersStep.MissingCode && i.Message.Contains("a break in its series in 2025", StringComparison.Ordinal)));
    }

    [Fact]
    public void Of_a_dataset_in_yearly_files_only_the_years_needed_are_read()
    {
        var datasets = Traits();
        var info = Publish("homes", Rate("rate"), []);
        foreach (var year in new[] { "2023", "2024", "2025" })
        {
            _store.Files[$"datasets/homes/years/{year}.json"] = ObservationFiles.Year("homes", year, All.Select(p => new Observation("rate", Town(p), year, 1)));
        }

        _store.Files["datasets/homes/years/2022.json"] = "{ not json"u8.ToArray();
        _store.Files[info.ObservationsPath] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["schemaVersion"] = ContractVersion.Current,
            ["datasetId"] = "homes",
            ["version"] = "v1",
            ["parts"] = Enumerable.Range(2022, 4).Select(y => y.ToString(CultureInfo.InvariantCulture)).Select(y => new { year = y, path = $"datasets/homes/years/{y}.json", observationCount = Towns, hash = "00000000" }),
        });
        datasets.Add(info);

        var result = Run(Step(Residents, Older, Figure("homes", "measure", "homes/rate", "\"number\": 3")), datasets);

        Assert.Equal("2023", Assert.Single(Published().Measures).FromPeriod);
        Assert.Equal(DatasetStatus.Published, result.Status);
    }

    [Fact]
    public void An_unchanged_rerun_leaves_the_file_and_the_step_depends_on_the_views_datasets_only()
    {
        var (step, datasets) = (Step(Residents, Older), Traits());
        Run(step, datasets);
        var bytes = _store.Files[PeersStep.FileOf("XF", GeoLevels.Lau)];
        _store.Files[PeersStep.FileOf("XF", GeoLevels.Nuts3)] = bytes;

        step.Run(Geographies(), datasets, BuildTime.AddDays(1), TestContext.Current.CancellationToken);

        Assert.Same(bytes, _store.Files[PeersStep.FileOf("XF", GeoLevels.Lau)]);
        Assert.False(_store.Files.ContainsKey(PeersStep.FileOf("XF", GeoLevels.Nuts3)));
        var hashes = new Dictionary<string, string> { ["XF"] = "geo" };
        var parts = step.Fingerprint(hashes, [.. datasets, datasets[0] with { Id = "unrelated" }]);
        Assert.Equal(StepCode.HashOf(typeof(PeersStep)), parts.Code);
        Assert.Equal(["age", "people"], parts.Datasets!.Keys.Order(StringComparer.Ordinal));
        Assert.NotEqual(parts.Spec, Step(Older, Residents).Fingerprint(hashes, datasets).Spec);
        IPipelineStep[] steps = [new FakeStep("people"), new FakeStep("unrelated")];
        Assert.Equal(["people"], ((IPipelineStep)step).DependsOn(steps)!);
    }

    [Fact]
    public void An_unreadable_view_is_an_error_and_a_country_without_one_has_no_step()
    {
        Assert.False(new PeersStep(_store, new ArtifactPublisher(_store, []), (IReadOnlyList<ContentFileText>)[]).Active);

        var result = Run(new PeersStep(_store, new ArtifactPublisher(_store, []), [new ContentFileText("XF", "Countries/XF/Content/views/similar-places.json", "{ \"figures\": 1 }")]), Traits());

        Assert.Equal((DatasetStatus.Failed, PeersStep.InvalidCode), (result.Status, Assert.Single(result.Issues).Code));
    }

    [Fact]
    public void The_committed_view_has_at_least_two_traits_and_nothing_misread()
    {
        var view = PeersView.Read(Assert.Single(ContentFiles.EmbeddedFiles([new RomaniaPack(null!, null!, null!)], [PeersView.FileName])));

        Assert.Null(view.Unreadable);
        Assert.Empty(view.Problems);
        Assert.True(view.Traits.Count >= PeersStep.MinTraits);
        Assert.NotEmpty(view.Measures);
    }

    private static string Residents => Figure("residents", "trait", "people/residents", "\"op\": \"log\"");

    private static string Older => Figure("older", "trait", "age/share");

    private static string Figure(string id, string group, string of, string? more = null) =>
        $"{{\"id\": \"{id}\", \"group\": \"{group}\", \"refs\": [{{\"datasetId\": \"{of.Split('/')[0]}\", \"indicatorId\": \"{of.Split('/')[1]}\"}}]{(more is null ? "" : $", {more}")}}}";

    private PeersStep Step(params string[] figures) =>
        new(_store, new ArtifactPublisher(_store, []), [new ContentFileText("XF", "Countries/XF/Content/views/similar-places.json", $"{{\"figures\": [{string.Join(", ", figures)}]}}")]);

    private static BuildStepResult Run(PeersStep step, IReadOnlyList<DatasetInfo> datasets) =>
        step.Run(Geographies(), datasets, BuildTime, TestContext.Current.CancellationToken);

    private PeersArtifact Published() => JsonSerializer.Deserialize<PeersArtifact>(_store.Files[PeersStep.FileOf("XF", GeoLevels.Lau)], Web)!;

    /// <summary>Residents at provinces and towns, the older at towns only: the shared level is the towns.</summary>
    private List<DatasetInfo> Traits() =>
    [
        Publish("people", Rate("residents"), All.Select(p => (p, "2021", 1000.0 * (p + 1), (string?)null))) with { GeoLevels = [GeoLevels.Nuts3, GeoLevels.Lau] },
        Publish("age", Rate("share"), All.Select(p => (p, "2026", 10.0 + p, (string?)null))),
    ];

    private static IndicatorDefinition Rate(string id) => new(id, id, "", "unit", Aggregation.None, 1, []);

    private DatasetInfo Publish(string id, IndicatorDefinition indicator, IEnumerable<(int Place, string Period, double Value, string? Flag)> rows)
    {
        var path = $"datasets/{id}/observations.json";
        _store.Files[path] = ObservationFiles.Whole(id, "v1", rows.Select(r => new Observation(indicator.Id, Town(r.Place), r.Period, r.Value, r.Flag)));
        return new DatasetInfo(id, id, "", id, [], ["eurostat"], "XF", [GeoLevels.Lau], TemporalResolution.Annual, "yearly", ["2024"], [indicator], 0, 0,
            DatasetStatus.Published, "v1", path, new Provenance([], DateTimeOffset.UnixEpoch, null, "e", []),
            [new("gap", "none recorded", 1, CoverageGap: true), new("small", "small group", 1, SmallGroup: true), new("break", "break", 1, SeriesBreak: true)]);
    }

    /// <summary>Fictland: 3 provinces of 10 towns each.</summary>
    private static Dictionary<string, GeographyReference> Geographies() => new()
    {
        ["XF"] = new GeographyReference("XF", "Fictland register 2026", "test://XF",
        [
            new("XF", "XF", GeoLevels.Country, "Fictland", null, []),
            .. Enumerable.Range(0, 3).Select(g => new GeoEntity($"XF{g}", "XF", GeoLevels.Nuts3, $"Province {g}", "XF", [])),
            .. All.Select(p => new GeoEntity(Town(p), "XF", GeoLevels.Lau, $"Town {p}", $"XF{p / 10}", [])),
        ]),
    };

    private sealed class FakeStep(string id) : IPipelineStep
    {
        public string Id => id;

        public PipelinePhase Phase => PipelinePhase.Datasets;

        public bool Active => true;

        public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

        public Task ExecuteAsync(StepContext context, CancellationToken ct) => Task.CompletedTask;
    }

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
