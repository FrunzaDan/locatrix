using System.Text.Json;
using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// A problem in one step fails that step and is reported; the run still writes its report and catalog. A kept step's
/// published files are looked at, and the checks that run on every build run when nothing changed too.
/// </summary>
public partial class StepKeepTests
{
    [Fact]
    public async Task A_non_finite_value_fails_its_step_and_the_build_still_writes_its_report()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var bad = new BadValueBuilder(double.NaN, Aggregation.Sum, null);

        var exit = await Runner(raw, store, [people, bad], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(1, exit);
        var report = Report(store);
        var step = report.Steps.First(s => s.Id == "bad");
        Assert.Equal(DatasetStatus.Failed, step.Status);
        Assert.Contains(step.Issues, i => i.Code == ArtifactPublisher.ObservationNonFinite && i.Severity == IssueSeverity.Error);
        Assert.Contains(step.Issues, i => i.Code == ArtifactPublisher.BuildEmpty && i.Severity == IssueSeverity.Error);
        Assert.Contains(report.Steps, s => s.Id == "people" && s.Status == DatasetStatus.Published);
        Assert.Contains(report.Steps, s => s.Id == "places");
        Assert.True(store.Files.ContainsKey("catalog.json"));
    }

    [Fact]
    public async Task Non_finite_values_are_dropped_with_an_error_that_counts_them_and_names_examples()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        // North is +Infinity, South a number: South is published, North reported.
        var bad = new BadValueBuilder(5, Aggregation.Sum, null) { First = double.PositiveInfinity };

        var exit = await Runner(raw, store, [people, bad], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(1, exit);
        var step = Report(store).Steps.First(s => s.Id == "bad");
        Assert.Equal((DatasetStatus.Partial, 1), (step.Status, step.RowsPublished));
        var issue = Assert.Single(step.Issues, i => i.Code == ArtifactPublisher.ObservationNonFinite);
        Assert.Equal(IssueSeverity.Error, issue.Severity);
        Assert.StartsWith("1 value(s) are not finite", issue.Message, StringComparison.Ordinal);
        Assert.Contains("bad/XF1/2025 = Infinity", issue.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("XF1", System.Text.Encoding.UTF8.GetString(store.Files["datasets/bad/observations.json"]), StringComparison.Ordinal);
    }

    [Fact]
    public async Task An_invalid_indicator_direction_fails_its_step_and_the_build_still_writes_its_report()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        // higher-is-better on a summed count: ArtifactPublisher.ValidateIndicators throws.
        var bad = new BadValueBuilder(1, Aggregation.Sum, IndicatorDirection.HigherIsBetter);

        var exit = await Runner(raw, store, [people, bad], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(1, exit);
        var step = Report(store).Steps.First(s => s.Id == "bad");
        Assert.Equal(DatasetStatus.Failed, step.Status);
        Assert.Contains(step.Issues, i => i.Code == IssueCodes.BuildFailed && i.Message.Contains("needs a rate, per-person value or share", StringComparison.Ordinal));
        Assert.True(store.Files.ContainsKey("catalog.json"));
        Assert.DoesNotContain(JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!.Datasets, d => d.Id == "bad");
    }

    [Fact]
    public async Task A_builder_that_returns_no_rows_says_why_its_step_failed_or_went_stale()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var empty = new BadValueBuilder(1, Aggregation.Sum, null) { Empty = true };

        await Runner(raw, store, [people, empty], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);

        var step = Report(store).Steps.First(s => s.Id == "bad");
        Assert.Equal(DatasetStatus.Failed, step.Status);
        var issue = Assert.Single(step.Issues, i => i.Code == ArtifactPublisher.BuildEmpty);
        Assert.Equal(IssueSeverity.Error, issue.Severity);
        Assert.Contains("nothing was published", issue.Message, StringComparison.Ordinal);

        // Published once, then empty: the previous version stays, stale, and the report says so.
        var filled = new BadValueBuilder(1, Aggregation.Sum, null);
        await Runner(raw, store, [people, filled], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);
        await Runner(raw, store, [people, empty], [ratio], TimeProvider.System).RunAsync(PipelineOptions.FromArgs(["build", "--only", "bad"]), ct);

        step = Report(store).Steps.First(s => s.Id == "bad");
        Assert.Equal(DatasetStatus.Stale, step.Status);
        Assert.Contains(step.Issues, i => i.Code == ArtifactPublisher.BuildEmpty && i.Message.Contains("previous version is kept", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_truncated_published_file_is_not_kept_by_the_next_plain_build()
    {
        // A run killed while writing (exit 137, Ctrl+C) could leave a cut observations.json; when that run was "--only
        // people" (same inputs, so the recorded fingerprint still matches), the next plain build must not keep it.
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var path = "datasets/people/observations.json";
        var whole = store.Files[path];
        store.Files[path] = whole[..(whole.Length / 2)];

        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(2, people.Builds);
        Assert.Equal(whole, store.Files[path]);
        Assert.Equal(1, ratio.Builds); // the same version again: the ratio is kept
    }

    [Fact]
    public async Task A_published_file_of_another_version_is_not_kept()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var path = "datasets/people/observations.json";
        var file = JsonNode.Parse(store.Files[path])!.AsObject();
        file["version"] = "19990101-00000000";
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(file);

        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(2, people.Builds);
        Assert.Null(Report(store).Steps.First(s => s.Id == "people").KeptSince);
    }

    [Fact]
    public async Task A_changed_build_that_finds_nothing_changed_still_checks_the_validity_dates()
    {
        // "source.expired" is replaced on every build, kept steps too: also when --changed finds no source changed.
        var (store, raw, people, ratio) = Setup();
        var flood = new NamedBuilder("flood", Validity(-3));
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day.AddDays(-1000))).RunAsync(new PipelineOptions(null), ct);
        var catalog = store.Files["catalog.json"];

        var exit = await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day))
            .RunAsync(PipelineOptions.FromArgs(["build", "--changed=strict"]), ct);

        Assert.Contains(Report(store).Steps.First(s => s.Id == "flood").Issues, i => i.Code == ValidityCheck.Expired);
        Assert.Equal(1, exit);
        Assert.Equal(1, flood.Builds);
        Assert.Equal(catalog, store.Files["catalog.json"]);
    }

    [Fact]
    public async Task A_validity_check_that_throws_leaves_an_unknown_warning_on_the_step()
    {
        var (store, raw, people, ratio) = Setup();
        var flood = new ThrowingValidityBuilder { Validity = Validity(30) };
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);
        Assert.Contains(Report(store).Steps.First(s => s.Id == "flood").Issues, i => i.Code == ValidityCheck.Expiring);

        flood.Throw = true;
        var exit = await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(0, exit);
        var issues = Report(store).Steps.First(s => s.Id == "flood").Issues;
        Assert.DoesNotContain(issues, i => i.Code == ValidityCheck.Expiring);
        var unknown = Assert.Single(issues, i => i.Code == ValidityCheck.Unknown);
        Assert.Equal(IssueSeverity.Warning, unknown.Severity);
        Assert.Contains("analysis not cached", unknown.Message, StringComparison.Ordinal);

        // Readable again: the unknown warning goes, the date's issue comes back.
        flood.Throw = false;
        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);
        issues = Report(store).Steps.First(s => s.Id == "flood").Issues;
        Assert.DoesNotContain(issues, i => i.Code == ValidityCheck.Unknown);
        Assert.Contains(issues, i => i.Code == ValidityCheck.Expiring);
    }

    [Fact]
    public async Task A_validity_check_that_throws_leaves_a_step_never_published_as_it_is()
    {
        var (store, raw, people, ratio) = Setup();
        var flood = new ThrowingValidityBuilder { Throw = true, FailBuild = true };
        var ct = TestContext.Current.CancellationToken;

        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);

        var step = Report(store).Steps.First(s => s.Id == "flood");
        Assert.Equal(DatasetStatus.Failed, step.Status);
        Assert.DoesNotContain(step.Issues, i => i.Code == ValidityCheck.Unknown);
    }

    [Fact]
    public async Task A_plain_build_with_one_changed_dataset_writes_the_place_files_incrementally()
    {
        // ADR-0037 amendment: only datasets that ran are recomputed; kept ones are copied from the published place files.
        var (store, raw, people, ratio) = Setup();
        var extra = new NamedBuilder("extra", null);
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, [people, extra], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);

        // people runs (its sidecar entry is gone, as after any change of its source) with a new value, so its version
        // changes and the place files run; extra is kept.
        people.Value = 12;
        var sidecar = Sidecar(store);
        store.Files[BuildInputs.FileName] = JsonSerializer.SerializeToUtf8Bytes(
            sidecar with { Steps = [.. sidecar.Steps.Where(e => e.Id != "people")] }, Web);
        await Runner(raw, store, [people, extra], [ratio], TimeProvider.System).RunAsync(new PipelineOptions(null), ct);

        Assert.NotNull(Report(store).Steps.First(s => s.Id == "extra").KeptSince);
        var mode = Report(store).Steps.First(s => s.Id == "places").Issues.Single(i => i.Code == "places.mode").Message;
        Assert.StartsWith("Incremental", mode, StringComparison.Ordinal);
    }

    /// <summary>One value per province (the first province's value can differ); the aggregation and direction are the test's.</summary>
    private sealed class BadValueBuilder(double value, string aggregation, string? direction) : IDatasetBuilder
    {
        public bool Empty { get; init; }

        public double? First { get; init; }

        public string DatasetId => "bad";

        public IReadOnlyCollection<string> IndicatorIds => ["bad"];

        public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
        {
            await context.Raw.GetAsync("xf-stats", "https://example.org/bad.csv", ct);
            var observations = Empty
                ? []
                : context.Geography.AtLevel(GeoLevels.Nuts3).Select((e, i) => new Observation("bad", e.Id, "2025", i == 0 ? First ?? value : value)).ToList();
            var draft = new DatasetDraft("bad", "Bad", "Test.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition("bad", "Bad", "Test.", "persons", aggregation, 0, [], Direction: direction)],
                ["test://bad"], DateTimeOffset.UnixEpoch, null, []);
            return new DatasetBuildOutput(draft, observations);
        }
    }

    /// <summary>A dataset whose validity check can fail, as the flood check does when its cached analysis is unreadable.</summary>
    private sealed class ThrowingValidityBuilder : IDatasetBuilder, IValidityChecked
    {
        public SourceValidity? Validity { get; set; }

        public bool Throw { get; set; }

        public bool FailBuild { get; set; }

        public string DatasetId => "flood";

        public IReadOnlyCollection<string> IndicatorIds => ["flood"];

        public Task<SourceValidity?> ValidUntilAsync(IRawStore raw, GeographyReference geography, CancellationToken ct) =>
            Throw ? throw new IOException("analysis not cached") : Task.FromResult(Validity);

        public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
        {
            await context.Raw.GetAsync("xf-stats", "https://example.org/flood.csv", ct);
            if (FailBuild)
            {
                throw new InvalidDataException("the package cannot be read");
            }

            var observations = context.Geography.AtLevel(GeoLevels.Nuts3).Select(e => new Observation("flood", e.Id, "2025", 1)).ToList();
            var draft = new DatasetDraft("flood", "flood", "Test.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition("flood", "flood", "Test.", "persons", Aggregation.Sum, 0, [])], ["test://flood"], DateTimeOffset.UnixEpoch, null, []);
            return new DatasetBuildOutput(draft, observations);
        }
    }
}
