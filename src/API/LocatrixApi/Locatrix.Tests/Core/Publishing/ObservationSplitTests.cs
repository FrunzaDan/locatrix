using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>Large observation files are published as one file per year plus a manifest (ADR-0009, 2026-12-03 amendment).</summary>
public sealed class ObservationSplitTests : IDisposable
{
    private readonly string dir = Path.Combine(Path.GetTempPath(), "locatrix-split-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(dir))
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void A_large_dataset_is_published_per_year_and_reads_back_whole()
    {
        var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
        // About 2.3 MB of rows (each year under 1 MiB): above the split size. A quarter and a month go into their year's file.
        var observations = Rows(15_000, "2022").Concat(Rows(15_000, "2023-Q1")).Concat(Rows(15_000, "2024-06")).ToList();
        var issues = new IssueLog();

        var entry = publisher.PublishDataset(new DatasetResult("test", Output(observations), issues), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        using var manifest = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(dir, entry.ObservationsPath)));
        Assert.False(manifest.RootElement.TryGetProperty("rows", out _));
        Assert.Equal(entry.Version, manifest.RootElement.GetProperty("version").GetString());
        var parts = manifest.RootElement.GetProperty("parts").EnumerateArray().ToList();
        Assert.Equal(["2022", "2023", "2024"], parts.Select(p => p.GetProperty("year").GetString()));
        Assert.Equal("datasets/test/years/2023.json", parts[1].GetProperty("path").GetString());
        Assert.All(parts, p => Assert.Equal(15_000, p.GetProperty("observationCount").GetInt32()));
        Assert.All(parts, p => Assert.True(new FileInfo(Path.Combine(dir, p.GetProperty("path").GetString()!)).Length < ObservationsWriter.SplitBytes));
        // Each indicator's periods per level, so a view can list periods before loading any year.
        var coverage = manifest.RootElement.GetProperty("coverage");
        Assert.Equal(15_000, coverage.EnumerateObject().Count());
        Assert.Equal(["2022", "2023-Q1", "2024-06"],
            coverage.GetProperty("indicator_000007").GetProperty("lau").EnumerateArray().Select(p => p.GetString()));
        // Every place has a row in its indicator's last year.
        Assert.Empty(manifest.RootElement.GetProperty("earlier").EnumerateObject());
        Assert.Equal(IssueCodes.ObservationsSplit, Assert.Single(issues.Issues).Code);
        Assert.Equal(DatasetStatus.Published, entry.Status);

        var read = publisher.ReadObservations(entry);
        Assert.Equal(observations.OrderBy(o => o.Period, StringComparer.Ordinal).ThenBy(o => o.IndicatorId, StringComparer.Ordinal),
            read.OrderBy(o => o.Period, StringComparer.Ordinal).ThenBy(o => o.IndicatorId, StringComparer.Ordinal));
    }

    [Fact]
    public void An_unchanged_year_keeps_its_bytes_and_dropped_years_are_deleted()
    {
        var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
        var first = Rows(60_000, "2022").Concat(Rows(60_000, "2023")).ToList();
        var entry = publisher.PublishDataset(new DatasetResult("test", Output(first), new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;
        var year2023 = File.ReadAllBytes(Path.Combine(dir, "datasets/test/years/2023.json"));
        var catalog = new PublishedCatalog(1, DateTimeOffset.UnixEpoch, [], [], [entry]);

        // A changed 2022 and a new 2024: 2023's file keeps its bytes although the dataset's version changes.
        var second = Rows(60_000, "2022", offset: 1).Concat(Rows(60_000, "2023")).Concat(Rows(60_000, "2024")).ToList();
        var next = publisher.PublishDataset(new DatasetResult("test", Output(second), new IssueLog()), TestGeography.Create(), catalog, DateTimeOffset.UnixEpoch)!;
        Assert.NotEqual(entry.Version, next.Version);
        Assert.Equal(year2023, File.ReadAllBytes(Path.Combine(dir, "datasets/test/years/2023.json")));

        // Small enough for one file again: the yearly files go, and their emptied folder with them.
        publisher.PublishDataset(new DatasetResult("test", Output([.. Rows(10, "2024")]), new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch);
        Assert.False(Directory.Exists(Path.Combine(dir, "datasets/test/years")));
        Assert.Equal(10, publisher.ReadObservations(next).Count);
    }

    [Fact]
    public void Coverage_lists_each_indicators_periods_per_level()
    {
        var coverage = ObservationManifest.Coverage(
        [
            new Observation("a", "RO_1017", "2021", 1),
            new Observation("a", "RO_1213", "2023", 2),
            new Observation("a", "RO121", "2022", 3),
            new Observation("a", "RO_1017", "2023", 4),
            new Observation("b", "RO", "2020", 5),
        ], TestGeography.Create());

        Assert.Equal(["a", "b"], coverage.Keys);
        Assert.Equal(["2021", "2023"], coverage["a"]["lau"]);
        Assert.Equal(["2022"], coverage["a"]["nuts3"]);
        Assert.Equal(["country"], coverage["b"].Keys);
    }

    [Fact]
    public void Earlier_lists_the_places_whose_last_row_is_before_the_indicators_last_year()
    {
        var earlier = ObservationManifest.Earlier(
        [
            new Observation("a", "RO_1017", "2021", 1),
            new Observation("a", "RO_1213", "2023-06", 2),
            new Observation("a", "RO121", "2022", 3),
            new Observation("a", "RO_1017", "2022-Q4", 4),
            new Observation("a", "RO_54975", "2019", 5),
            new Observation("b", "RO", "2020", 6),
            new Observation("b", "RO121", "2020", 7),
        ]);

        // b's places all have their last row in b's last year: nothing to list.
        Assert.Equal(["a"], earlier.Keys);
        Assert.Equal(["2019", "2022"], earlier["a"].Keys);
        Assert.Equal(["RO_54975"], earlier["a"]["2019"]);
        Assert.Equal(["RO121", "RO_1017"], earlier["a"]["2022"]);
    }

    [Fact]
    public void Published_files_that_are_cut_of_another_version_or_missing_a_year_are_a_problem()
    {
        var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir });
        var publisher = new ArtifactPublisher(store);
        var split = publisher.PublishDataset(new DatasetResult("test", Output([.. Rows(60_000, "2022"), .. Rows(60_000, "2023")]), new IssueLog()),
            TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;
        Assert.Null(publisher.PublishedProblem(split));
        Assert.Contains("is not the catalog's", publisher.PublishedProblem(split with { Version = "other" }));

        File.Delete(Path.Combine(dir, "datasets/test/years/2023.json"));
        Assert.Equal("published yearly file missing: datasets/test/years/2023.json", publisher.PublishedProblem(split));

        var single = publisher.PublishDataset(new DatasetResult("small", Output([.. Rows(100, "2024")]), new IssueLog()),
            TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;
        Assert.Null(publisher.PublishedProblem(single));
        var bytes = File.ReadAllBytes(Path.Combine(dir, single.ObservationsPath));
        foreach (var cut in new[] { bytes.Length - 1, bytes.Length / 2, 1 })
        {
            store.Write(single.ObservationsPath, bytes[..cut]);
            Assert.StartsWith("published file unreadable", publisher.PublishedProblem(single), StringComparison.Ordinal);
        }

        store.Write(single.ObservationsPath, [.. bytes, .. "{}"u8.ToArray()]);
        Assert.StartsWith("published file unreadable", publisher.PublishedProblem(single), StringComparison.Ordinal);
        store.Delete(single.ObservationsPath);
        Assert.Equal($"published file missing: {single.ObservationsPath}", publisher.PublishedProblem(single));
    }

    [Fact]
    public void A_small_dataset_stays_one_file()
    {
        var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));

        var entry = publisher.PublishDataset(new DatasetResult("test", Output([.. Rows(100, "2024")]), new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        using var doc = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(dir, entry.ObservationsPath)));
        Assert.Equal(100, doc.RootElement.GetProperty("rows").GetArrayLength());
        Assert.False(Directory.Exists(Path.Combine(dir, "datasets/test/years")));
    }

    private static IEnumerable<Observation> Rows(int count, string period, int offset = 0) =>
        Enumerable.Range(0, count).Select(i =>
            new Observation("indicator_" + i.ToString("D6", CultureInfo.InvariantCulture), "RO_1017", period, i + offset + 0.5));

    private static DatasetBuildOutput Output(IReadOnlyList<Observation> observations) => new(
        new DatasetDraft("test", "Test", "", Categories.Demographics, [], [], TemporalResolution.Annual, "Annual",
            [new IndicatorDefinition("indicator", "Indicator", "", "persons", Aggregation.Sum, 0, [])], [], DateTimeOffset.UnixEpoch, null, []),
        observations);
}
