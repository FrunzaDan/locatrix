using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Microsoft.Extensions.Logging.Abstractions;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// ADR-0038 end to end, in memory: a plain build keeps every unchanged step and writes the same files; <c>--force</c>,
/// <c>--only</c> and a changed source file run what they should, and dependents follow their inputs' versions.
/// </summary>
public partial class StepKeepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    [Fact]
    public async Task A_second_plain_build_keeps_every_step_and_every_file()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct));
        var first = new Dictionary<string, byte[]>(store.Files);
        var firstReport = Report(store);
        Assert.All(firstReport.Steps.Where(s => s.Kind is "dataset" or "places"), s => Assert.NotNull(s.Inputs?.Code));

        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct));

        Assert.Equal((1, 1), (people.Builds, ratio.Builds));
        var report = Report(store);
        Assert.Equal(firstReport.Steps.Select(s => s.Id), report.Steps.Select(s => s.Id));
        Assert.All(report.Steps.Where(s => s.Kind is not ("geography" or "texts")), s => Assert.NotNull(s.KeptSince));
        Assert.Equal(firstReport.Steps.First(s => s.Id == "people").StartedAt, report.Steps.First(s => s.Id == "people").KeptSince);
        Assert.Contains(report.Steps.First(s => s.Id == "places").Issues, i => i.Code == IssueCodes.BuildUnchanged);

        // Every published file has the same bytes, the catalog (its time included) and the changelog too; only the report differs.
        Assert.Equal(first.Keys.Order(StringComparer.Ordinal), store.Files.Keys.Order(StringComparer.Ordinal));
        Assert.All(first.Where(f => !IsReport(f.Key)), f => Assert.Equal(f.Value, store.Files[f.Key]));
    }

    [Fact]
    public async Task Force_runs_every_step()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--force"]), ct);

        Assert.Equal((2, 2), (people.Builds, ratio.Builds));
        Assert.All(Report(store).Steps, s => Assert.Null(s.KeptSince));
    }

    [Fact]
    public async Task Only_runs_the_ids_named_and_their_dependents_follow_the_versions()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        // The same content: people runs (asked for), keeps its version, so the ratio and the place files are kept.
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);
        Assert.Equal((2, 1), (people.Builds, ratio.Builds));
        var report = Report(store);
        Assert.Null(report.Steps.First(s => s.Id == "people").KeptSince);
        Assert.NotNull(report.Steps.First(s => s.Id == "people-share").KeptSince);
        Assert.NotNull(report.Steps.First(s => s.Id == "places").KeptSince);

        // A new value: a new version, so the ratio and the place files run as dependents.
        people.Value = 12;
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);
        Assert.Equal((3, 2), (people.Builds, ratio.Builds));
        report = Report(store);
        Assert.Null(report.Steps.First(s => s.Id == "people-share").KeptSince);
        Assert.Null(report.Steps.First(s => s.Id == "places").KeptSince);
    }

    [Fact]
    public async Task A_flag_that_becomes_a_coverage_gap_reruns_the_steps_that_read_it_though_the_version_stays()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        people.Flag = "z";
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var version = Catalog(store).Datasets.Single(d => d.Id == "people").Version;

        // The dataset runs again with the same meaning of its flag: what reads it is kept.
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);
        Assert.Equal((2, 1), (people.Builds, ratio.Builds));
        Assert.NotNull(Report(store).Steps.First(s => s.Id == "places").KeptSince);

        people.FlagIsCoverageGap = true;
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);

        Assert.Equal(version, Catalog(store).Datasets.Single(d => d.Id == "people").Version);
        Assert.Equal((3, 2), (people.Builds, ratio.Builds));
        Assert.Null(Report(store).Steps.First(s => s.Id == "places").KeptSince);
    }

    [Fact]
    public async Task A_changed_or_missing_source_file_runs_the_step()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        raw.Sha = "changed";
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal(2, people.Builds);
        Assert.Equal(1, ratio.Builds); // same values, same version: the ratio is kept

        raw.Cached = false; // not in the cache (or --refresh): it runs, and downloads
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal(3, people.Builds);
    }

    [Fact]
    public async Task A_deleted_published_file_runs_the_step()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        store.Files.Remove("datasets/people/observations.json");
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(2, people.Builds);
        Assert.True(store.Files.ContainsKey("datasets/people/observations.json"));
    }

    [Fact]
    public async Task A_step_that_went_on_without_a_file_records_no_fingerprint_and_runs_again()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        people.FailingRequest = true;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Null(Report(store).Steps.First(s => s.Id == "people").Inputs);

        people.FailingRequest = false;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal(2, people.Builds);
        Assert.NotNull(Report(store).Steps.First(s => s.Id == "people").Inputs);
    }

    [Fact]
    public async Task The_report_leaves_the_source_file_lists_to_its_sidecar_and_kept_steps_keep_their_entry()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        var report = Report(store);
        var sidecar = Sidecar(store);
        Assert.All(report.Steps.Where(s => s.Inputs is not null), s => Assert.Null(s.Inputs!.Files));
        Assert.DoesNotContain("\"files\"", System.Text.Encoding.UTF8.GetString(store.Files["build-report.json"]), StringComparison.Ordinal);
        Assert.Equal(report.Steps.Where(s => s.Inputs is not null).Select(s => (s.Id, s.Inputs!.Hash)), sidecar.Steps.Select(e => (e.Id, e.Hash)));
        Assert.Equal(["https://example.org/people.csv"], sidecar.Steps.Single(e => e.Id == "people").Files.Select(f => f.Url));

        // --only people runs it (same file, same hash); every other step is kept with its entry, and the sidecar is unchanged.
        var before = store.Files[BuildInputs.FileName];
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);
        Assert.Equal(2, people.Builds);
        Assert.Equal(before, store.Files[BuildInputs.FileName]);
    }

    [Fact]
    public async Task A_step_without_its_sidecar_entry_runs_once_then_has_one()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        // One step's entry missing: that step runs (and writes it); the ratio, whose input kept its version, is kept.
        var sidecar = Sidecar(store);
        store.Files[BuildInputs.FileName] = JsonSerializer.SerializeToUtf8Bytes(sidecar with { Steps = [.. sidecar.Steps.Where(e => e.Id != "people")] }, Web);
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal((2, 1), (people.Builds, ratio.Builds));
        Assert.Null(Report(store).Steps.First(s => s.Id == "people").KeptSince);
        Assert.NotNull(Report(store).Steps.First(s => s.Id == "people-share").KeptSince);
        Assert.Equal(sidecar.Steps.Select(e => e.Id), Sidecar(store).Steps.Select(e => e.Id));

        // No sidecar at all (a report published without it): no file lists, so every step runs once.
        store.Files.Remove(BuildInputs.FileName);
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal((3, 2), (people.Builds, ratio.Builds));
        Assert.Equal(sidecar.Steps.Select(e => e.Id), Sidecar(store).Steps.Select(e => e.Id));

        // The next plain build keeps every step again.
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal((3, 2), (people.Builds, ratio.Builds));
        Assert.All(Report(store).Steps.Where(s => s.Kind is not ("geography" or "texts")), s => Assert.NotNull(s.KeptSince));
    }

    [Fact]
    public async Task An_old_report_with_its_file_lists_inside_keeps_its_steps_and_moves_the_lists_out()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        // Write the report as it was before the sidecar: every step's file list inside, no build-inputs.json.
        var publisher = new ArtifactPublisher(store);
        var full = publisher.ReadPreviousReport()!;
        Assert.All(full.Steps.Where(s => s.Inputs is not null), s => Assert.NotNull(s.Inputs!.Files));
        store.Files["build-report.json"] = JsonSerializer.SerializeToUtf8Bytes(full, Web);
        store.Files.Remove(BuildInputs.FileName);

        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal((1, 1), (people.Builds, ratio.Builds));
        Assert.All(Report(store).Steps.Where(s => s.Kind is not ("geography" or "texts")), s => Assert.NotNull(s.KeptSince));
        Assert.All(Report(store).Steps.Where(s => s.Inputs is not null), s => Assert.Null(s.Inputs!.Files));
        Assert.Contains(Sidecar(store).Steps, e => e.Id == "people");
    }

    private static BuildInputs Sidecar(MemoryArtifactStore store) =>
        JsonSerializer.Deserialize<BuildInputs>(store.Files[BuildInputs.FileName], Web)!;

    // ---- "Valid until" of a kept step, and the changelog's "removed" ----

    private static readonly DateTimeOffset Day = new(2027, 1, 1, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(400, null)]
    [InlineData(30, IssueSeverity.Warning)]
    [InlineData(-3, IssueSeverity.Error)]
    public async Task A_kept_step_gets_its_validity_issue_from_the_clock_and_its_files_stay_the_same(int daysLeft, string? severity)
    {
        var (store, raw, people, ratio) = Setup();
        var flood = new NamedBuilder("flood", Validity(daysLeft));
        var ct = TestContext.Current.CancellationToken;
        var farClock = new FixedClock(Day.AddDays(-1000));
        Assert.Equal(0, await Runner(raw, store, [people, flood], [ratio], farClock).RunAsync(new PipelineOptions(null), ct));
        var first = new Dictionary<string, byte[]>(store.Files);
        Assert.DoesNotContain(Report(store).Steps.First(s => s.Id == "flood").Issues, i => i.Code.StartsWith("source.exp", StringComparison.Ordinal));

        var exit = await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(1, flood.Builds);
        var step = Report(store).Steps.First(s => s.Id == "flood");
        Assert.NotNull(step.KeptSince);
        var found = step.Issues.Where(i => i.Code is ValidityCheck.Expired or ValidityCheck.Expiring).ToList();
        Assert.Equal(severity is null ? 0 : 1, found.Count);
        Assert.Equal(severity is null ? 0 : (severity == IssueSeverity.Error ? 1 : 0), exit);
        if (severity is not null)
        {
            Assert.Equal(severity, found[0].Severity);
            Assert.Contains(Validity(daysLeft).Until.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), found[0].Message);
        }

        Assert.Equal(first.Keys.Order(StringComparer.Ordinal), store.Files.Keys.Order(StringComparer.Ordinal));
        Assert.All(first.Where(f => !IsReport(f.Key)), f => Assert.Equal(f.Value, store.Files[f.Key]));

        // The issue is replaced, not repeated, by the next build; a later date clears nothing it should not.
        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal(found.Count, Report(store).Steps.First(s => s.Id == "flood").Issues.Count(i => i.Code is ValidityCheck.Expired or ValidityCheck.Expiring));
    }

    [Fact]
    public async Task A_step_carried_over_by_only_is_checked_too()
    {
        var (store, raw, people, ratio) = Setup();
        var flood = new NamedBuilder("flood", Validity(-1));
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day.AddDays(-1000))).RunAsync(new PipelineOptions(null), ct);

        await Runner(raw, store, [people, flood], [ratio], new FixedClock(Day)).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);

        Assert.Equal(1, flood.Builds);
        Assert.Contains(Report(store).Steps.First(s => s.Id == "flood").Issues, i => i.Code == ValidityCheck.Expired);
    }

    [Fact]
    public async Task A_builder_that_is_gone_is_removed_once_in_the_changelog_and_stays_in_the_catalog()
    {
        var (store, raw, people, ratio) = Setup();
        var extra = new NamedBuilder("extra", null);
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, [people, extra], [ratio], new FixedClock(Day)).RunAsync(new PipelineOptions(null), ct);
        Assert.DoesNotContain(Changelog(store).Entries, e => e.Change == ChangelogChanges.Removed);

        await Runner(raw, store, [people], [ratio], new FixedClock(Day.AddDays(1))).RunAsync(new PipelineOptions(null), ct);

        var removed = Changelog(store).Entries.Where(e => e.Change == ChangelogChanges.Removed).ToList();
        var entry = Assert.Single(removed);
        Assert.Equal(("extra", ChangelogKinds.Dataset, "2027-01-02"), (entry.Id, entry.Kind, entry.Date));
        Assert.Contains(JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!.Datasets, d => d.Id == "extra");

        var bytes = store.Files["changelog.json"];
        await Runner(raw, store, [people], [ratio], new FixedClock(Day.AddDays(2))).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal(bytes, store.Files["changelog.json"]);
    }

    private static ChangelogArtifact Changelog(MemoryArtifactStore store) =>
        JsonSerializer.Deserialize<ChangelogArtifact>(store.Files["changelog.json"], Web)!;

    private static SourceValidity Validity(int daysAfterDay) => new(DateOnly.FromDateTime(Day.UtcDateTime).AddDays(daysAfterDay), "The test source");

    private static PipelineRunner Runner(
        IRawStore raw, MemoryArtifactStore store, IReadOnlyList<IDatasetBuilder> builders, IReadOnlyList<IDerivedDatasetBuilder> derived, TimeProvider clock)
    {
        ICountryPack[] packs = [new Pack()];
        return new(raw, new ArtifactPublisher(store, packs), packs, builders, derived, [], [], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, clock, NullLogger<PipelineRunner>.Instance);
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    /// <summary>A dataset of its own id that can state how long its source is valid.</summary>
    private sealed class NamedBuilder(string id, SourceValidity? validity) : IDatasetBuilder, IValidityChecked
    {
        public int Builds { get; private set; }

        public string DatasetId => id;

        public IReadOnlyCollection<string> IndicatorIds => [id];

        public Task<SourceValidity?> ValidUntilAsync(IRawStore raw, GeographyReference geography, CancellationToken ct) => Task.FromResult(validity);

        public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
        {
            Builds++;
            await context.Raw.GetAsync("xf-stats", $"https://example.org/{id}.csv", ct);
            var observations = context.Geography.AtLevel(GeoLevels.Nuts3).Select(e => new Observation(id, e.Id, "2025", 1)).ToList();
            var draft = new DatasetDraft(id, id, "Test.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition(id, id, "Test.", "persons", Aggregation.Sum, 0, [])], ["test://" + id], DateTimeOffset.UnixEpoch, null, []);
            return new DatasetBuildOutput(draft, observations);
        }
    }

    private static (MemoryArtifactStore, CachingRawStore, PeopleBuilder, ShareBuilder) Setup() =>
        (new MemoryArtifactStore(), new CachingRawStore(), new PeopleBuilder(), new ShareBuilder());

    private static PublishedCatalog Catalog(MemoryArtifactStore store) =>
        JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!;

    private static BuildReport Report(MemoryArtifactStore store) =>
        JsonSerializer.Deserialize<BuildReport>(store.Files["build-report.json"], Web)!;

    private static PipelineRunner Runner(IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, ShareBuilder ratio)
    {
        ICountryPack[] packs = [new Pack()];
        return new(raw, new ArtifactPublisher(store, packs), packs, [people], [ratio], [], [], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);
    }

    /// <summary>Two provinces, one boundary level made of two squares.</summary>
    private sealed class Pack : ICountryPack
    {
        public string Code => "XF";

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => "Fictland";

        public string Adjective => "Fictlandic";

        public string SpecsFolder => "Countries/XF/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [new Squares()];

        public IReadOnlyList<CategoryInfo> Categories => [new(Domain.Catalog.Categories.Demographics, "People")];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
        {
            GeoEntity[] entities =
            [
                new("XF", "XF", GeoLevels.Country, "Fictland", null, RomanianCodes.Of()),
                new("XF1", "XF", GeoLevels.Nuts3, "North", "XF", RomanianCodes.Of()),
                new("XF2", "XF", GeoLevels.Nuts3, "South", "XF", RomanianCodes.Of()),
            ];
            return Task.FromResult(new GeographyReference("XF", "Fictland register 2026", "test://XF", entities));
        }

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) =>
            [new(GeoLevels.Country, "Country", false), new(GeoLevels.Nuts3, "Province", boundaries.ContainsKey(GeoLevels.Nuts3))];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }

    /// <summary>One square per province, moved up by <paramref name="shift"/>; counts its builds.</summary>
    private sealed class Squares(double shift = 0) : IBoundarySource
    {
        private static readonly GeometryFactory Factory = new();

        public int Builds { get; private set; }

        public string Level => GeoLevels.Nuts3;

        public bool FramesCountry => true;

        public Task<BoundaryArtifact> BuildAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
        {
            Builds++;
            var places = geography.AtLevel(GeoLevels.Nuts3).Select((e, i) => (e, (Geometry)Factory.ToGeometry(new Envelope(i, i + 1, shift, shift + 1)))).ToList();
            return Task.FromResult(new BoundaryArtifact(GeoLevels.Nuts3, BoundaryGeoJson.Write(places), BoundaryGeoJson.Bbox(new Envelope(0, 2, 0, 1)),
                places.Count, "test://XF/boundaries", "xf-survey", BoundaryTiling.Build(GeoLevels.Nuts3, "Provinces", places, 0, 2, 2, "Source: XF survey")));
        }
    }

    /// <summary>Reads one source file, then publishes one value per province.</summary>
    private sealed class PeopleBuilder : IDatasetBuilder
    {
        public int Builds { get; private set; }

        /// <summary>Whether the last build was told to ask the source again rather than read the cache.</summary>
        public bool Refreshed { get; private set; }

        public double Value { get; set; } = 10;

        /// <summary>The status flag of every value, and whether the source calls it a coverage gap.</summary>
        public string? Flag { get; set; }

        public bool FlagIsCoverageGap { get; set; }

        /// <summary>Also asks for a file the source does not deliver (HTTP 503), and goes on without it.</summary>
        public bool FailingRequest { get; set; }

        public string DatasetId => "people";

        public IReadOnlyCollection<string> IndicatorIds => ["people"];

        public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
        {
            Builds++;
            Refreshed = RawRequestLog.Current!.Refresh;
            await context.Raw.GetAsync("xf-stats", "https://example.org/people.csv", ct);
            if (FailingRequest)
            {
                RawRequestLog.Current?.AddFailure(new RawFailure("xf-stats", "https://example.org/extra.csv", null, 503));
                context.Issues.Warning(IssueCodes.SourceHttpError, "extra.csv: HTTP 503; published without it.");
            }

            var observations = context.Geography.AtLevel(GeoLevels.Nuts3).Select(e => new Observation("people", e.Id, "2025", Value, Flag)).ToList();
            var draft = new DatasetDraft("people", "People", "Residents.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition("people", "People", "Residents.", "persons", Aggregation.Sum, 0, [])],
                ["test://people"], DateTimeOffset.UnixEpoch, null, [],
                FlagLabels: Flag is null ? null : new Dictionary<string, string> { [Flag] = "none recorded" },
                CoverageGapFlags: FlagIsCoverageGap ? [Flag!] : null);
            return new DatasetBuildOutput(draft, observations);
        }
    }

    /// <summary>A derived dataset of people: each province's share of 100.</summary>
    private sealed class ShareBuilder : IDerivedDatasetBuilder
    {
        public int Builds { get; private set; }

        public string DatasetId => "people-share";

        public IReadOnlyCollection<string> IndicatorIds => ["share"];

        public IReadOnlyList<string> InputDatasetIds => ["people"];

        public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues)
        {
            Builds++;
            var observations = inputs["people"].Observations.Select(o => new Observation("share", o.GeoId, o.Period, o.Value / 100)).ToList();
            var draft = new DatasetDraft("people-share", "Share", "People per 100.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition("share", "Share", "People per 100.", "ratio", Aggregation.None, 2, [])],
                ["test://people"], DateTimeOffset.UnixEpoch, null, []);
            return new DatasetBuildOutput(draft, observations);
        }
    }

    /// <summary>One cached source file whose hash a test can change, or drop from the cache.</summary>
    private sealed class CachingRawStore : IRawStore
    {
        private readonly string _path = Path.GetTempFileName();

        public string Sha { get; set; } = "original";

        public bool Cached { get; set; } = true;

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            var file = new RawFile(url, _path, Sha, DateTimeOffset.UnixEpoch, Cached);
            RawRequestLog.Current?.Add(new RawRequest(sourceId, url, null, file));
            Cached = true;
            return Task.FromResult(file);
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            Task.FromResult(Cached ? new RawFile(url, _path, Sha, DateTimeOffset.UnixEpoch, true) : null);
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

    private sealed class NoRemoteFiles : IRemoteFiles
    {
        public Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<byte[]> GetAsync(string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct) =>
            throw new NotSupportedException();
    }

    /// <summary>The build report and the issue files of its steps with many issues: written anew by every build.</summary>
    private static bool IsReport(string path) =>
        path == "build-report.json" || path.StartsWith(PublishedBuildIssues.Folder + "/", StringComparison.Ordinal);
}
