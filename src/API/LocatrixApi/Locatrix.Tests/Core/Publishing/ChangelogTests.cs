using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>The changelog of the published data (ADR-0034, 2026-12-04 amendment).</summary>
public sealed class ChangelogTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly DateTimeOffset BuildTime = new(2026, 12, 4, 23, 30, 0, TimeSpan.FromHours(-2)); // 2026-12-05 UTC

    [Fact]
    public void A_missing_file_is_seeded_from_the_version_dates_newest_first()
    {
        var catalog = Catalog([Dataset("b", "20261101-aaaaaaaa", 10), Dataset("a", "20261203-bbbbbbbb", 20)], [Overlay("o", "20261203-cccccccc", 5)]);

        var log = PublishedChangelog.Update(null, null, catalog)!;

        Assert.Equal(["a", "o", "b"], log.Entries.Select(e => e.Id));
        Assert.All(log.Entries, e => Assert.Equal(ChangelogChanges.Added, e.Change));
        Assert.All(log.Entries, e => Assert.True(e.Seeded));
        Assert.Equal(["2026-12-03", "2026-12-03", "2026-11-01"], log.Entries.Select(e => e.Date));
        Assert.Equal(20, log.Entries[0].ObservationCount);
        Assert.Null(log.Entries[0].FeatureCount);
        Assert.Equal(ChangelogKinds.Overlay, log.Entries[1].Kind);
        Assert.Equal(5, log.Entries[1].FeatureCount);
        Assert.Null(log.Entries[1].ObservationCount);
    }

    [Fact]
    public void Added_changed_and_removed_entries_carry_the_build_date_and_both_counts()
    {
        var before = Catalog([Dataset("a", "20261101-aaaaaaaa", 10), Dataset("gone", "20261101-dddddddd", 3)], [Overlay("o", "20261101-cccccccc", 5)]);
        var after = Catalog([Dataset("a", "20261205-eeeeeeee", 12), Dataset("new", "20261205-ffffffff", 7)], [Overlay("o", "20261101-cccccccc", 5)]);

        var entries = PublishedChangelog.Changes(before, after, "2026-12-05");

        Assert.Equal(
            [("a", ChangelogChanges.Changed), ("gone", ChangelogChanges.Removed), ("new", ChangelogChanges.Added)],
            entries.Select(e => (e.Id, e.Change)));
        Assert.All(entries, e => Assert.Equal("2026-12-05", e.Date));
        Assert.All(entries, e => Assert.Null(e.Seeded));
        var changed = entries[0];
        Assert.Equal(("20261205-eeeeeeee", "20261101-aaaaaaaa", 12, 10), (changed.Version, changed.PreviousVersion, changed.ObservationCount, changed.PreviousObservationCount));
        Assert.Equal(("20261101-dddddddd", 3), (entries[1].Version, entries[1].ObservationCount));
        Assert.Null(entries[2].PreviousVersion);
    }

    [Fact]
    public void A_renamed_overlay_is_a_new_version_of_its_former_entry_not_a_removal_and_an_addition()
    {
        var before = Catalog([], [Overlay("quakes", "20261101-cccccccc", 5), Overlay("o", "20261101-aaaaaaaa", 2)]);
        var after = Catalog([], [Overlay("xx-quakes", "20261206-dddddddd", 5) with { FormerIds = ["quakes"] }, Overlay("o", "20261101-aaaaaaaa", 2)]);

        var entry = Assert.Single(PublishedChangelog.Changes(before, after, "2026-12-06"));

        Assert.Equal(("xx-quakes", ChangelogChanges.Changed, "20261206-dddddddd", "20261101-cccccccc", 5, 5),
            (entry.Id, entry.Change, entry.Version, entry.PreviousVersion, entry.FeatureCount, entry.PreviousFeatureCount));
    }

    [Fact]
    public void A_retired_entry_that_stays_in_the_catalog_is_removed_once()
    {
        var catalog = Catalog([Dataset("a", "20261101-aaaaaaaa", 10), Dataset("old", "20261101-dddddddd", 3)], [Overlay("o", "20261101-cccccccc", 5)]);
        var retired = new HashSet<(string, string)> { (ChangelogKinds.Dataset, "old") };
        var existing = new ChangelogArtifact(1, PublishedChangelog.Seed(catalog));

        var first = PublishedChangelog.Update(existing, catalog, catalog, retired)!;

        var removal = Assert.Single(first.Entries, e => e.Change == ChangelogChanges.Removed);
        Assert.Equal(("old", "20261101-dddddddd", 3), (removal.Id, removal.Version, removal.ObservationCount));
        Assert.Null(PublishedChangelog.Update(first, catalog, catalog, retired));
    }

    [Fact]
    public void A_stale_or_unchanged_step_keeps_its_version_and_adds_nothing()
    {
        var before = Catalog([Dataset("a", "20261101-aaaaaaaa", 10)], [Overlay("o", "20261101-cccccccc", 5)]);
        var after = Catalog([Dataset("a", "20261101-aaaaaaaa", 10) with { Status = DatasetStatus.Stale }], [Overlay("o", "20261101-cccccccc", 5)]);
        var existing = new ChangelogArtifact(ChangelogArtifact.CurrentSchemaVersion, PublishedChangelog.Seed(before));

        Assert.Null(PublishedChangelog.Update(existing, before, after));
    }

    [Fact]
    public void A_changelog_of_the_contract_before_is_written_again_in_the_current_one_with_its_entries()
    {
        var catalog = Catalog([Dataset("a", "20261101-aaaaaaaa", 10)], []);
        var existing = new ChangelogArtifact(ContractVersion.Current - 1, PublishedChangelog.Seed(catalog));

        var updated = PublishedChangelog.Update(existing, catalog, catalog);

        Assert.NotNull(updated);
        Assert.Equal(ContractVersion.Current, updated.SchemaVersion);
        Assert.Equal(existing.Entries, updated.Entries);
    }

    [Fact]
    public void A_changelog_of_an_unknown_version_is_refused()
    {
        var catalog = Catalog([Dataset("a", "20261101-aaaaaaaa", 10)], []);
        var bytes = Encoding.UTF8.GetBytes("""{"schemaVersion":6,"entries":[]}""");

        var error = Assert.Throws<InvalidDataException>(() => PublishedChangelog.UpdateFile(bytes, catalog, catalog));
        Assert.Contains("schema version 6", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_build_puts_its_entries_before_the_older_ones()
    {
        var before = Catalog([Dataset("a", "20261101-aaaaaaaa", 10)], []);
        var after = Catalog([Dataset("a", "20261205-eeeeeeee", 11)], []);
        var existing = new ChangelogArtifact(1, PublishedChangelog.Seed(before));

        var log = PublishedChangelog.Update(existing, before, after)!;

        Assert.Equal([("2026-12-05", ChangelogChanges.Changed), ("2026-11-01", ChangelogChanges.Added)], log.Entries.Select(e => (e.Date, e.Change)));
    }

    [Fact]
    public void The_publisher_writes_the_changelog_with_the_catalog_and_keeps_its_bytes_when_nothing_changed()
    {
        var store = new MemoryStore();
        var publisher = new ArtifactPublisher(store);
        var first = Catalog([Dataset("a", "20261101-aaaaaaaa", 10)], []);

        publisher.PublishCatalog(first);
        var seeded = store.Files[PublishedChangelog.FileName];
        publisher.PublishCatalog(first with { GeneratedAt = BuildTime.AddDays(1) });
        Assert.Same(seeded, store.Files[PublishedChangelog.FileName]);

        publisher.PublishCatalog(Catalog([Dataset("a", "20261205-eeeeeeee", 11)], []));
        using var doc = JsonDocument.Parse(store.Files[PublishedChangelog.FileName]);
        var entries = doc.RootElement.GetProperty("entries");
        Assert.Equal(2, entries.GetArrayLength());
        Assert.Equal("changed", entries[0].GetProperty("change").GetString());
        Assert.Equal("2026-12-05", entries[0].GetProperty("date").GetString());
        Assert.Equal("20261101-aaaaaaaa", entries[0].GetProperty("previousVersion").GetString());
        Assert.False(entries[0].TryGetProperty("featureCount", out _));
        Assert.Equal(ChangelogArtifact.CurrentSchemaVersion, doc.RootElement.GetProperty("schemaVersion").GetInt32());
    }

    [Fact]
    public void A_broken_file_fails_loudly_instead_of_being_replaced()
    {
        var error = Assert.Throws<InvalidDataException>(() =>
            PublishedChangelog.UpdateFile("{\"entries\": 3}"u8.ToArray(), null, Catalog([], [])));
        Assert.Contains("changelog.json", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Entries_written_before_a_rename_move_to_the_current_id_and_keep_the_old_one_as_former_id()
    {
        // As published on 2026-12-12: the overlay's older entries still under the id it had before ADR-0063.
        var catalog = Catalog([], [Overlay("ro-earthquakes", "20261206-dddddddd", 5) with { FormerIds = ["earthquakes"] }]);
        var existing = new ChangelogArtifact(ChangelogArtifact.CurrentSchemaVersion,
        [
            new ChangelogEntry("2026-12-06", ChangelogKinds.Overlay, "ro-earthquakes", ChangelogChanges.Changed, "20261206-dddddddd", "20261101-cccccccc"),
            new ChangelogEntry("2026-12-04", ChangelogKinds.Overlay, "earthquakes", ChangelogChanges.Changed, "20261101-cccccccc", "20261001-bbbbbbbb"),
            new ChangelogEntry("2026-10-01", ChangelogKinds.Overlay, "earthquakes", ChangelogChanges.Added, "20261001-bbbbbbbb", Seeded: true),
        ]);

        // Nothing changed in this build, yet the file is written again with the ids rewritten.
        var log = PublishedChangelog.Update(existing, catalog, catalog)!;

        Assert.Equal(3, log.Entries.Count);
        Assert.All(log.Entries, e => Assert.Equal("ro-earthquakes", e.Id));
        Assert.Equal([null, "earthquakes", "earthquakes"], log.Entries.Select(e => e.FormerId));
        Assert.Null(PublishedChangelog.Update(log, catalog, catalog));
        using var doc = JsonDocument.Parse(JsonSerializer.SerializeToUtf8Bytes(log, Web));
        Assert.Equal("earthquakes", doc.RootElement.GetProperty("entries")[1].GetProperty("formerId").GetString());
        Assert.False(doc.RootElement.GetProperty("entries")[0].TryGetProperty("formerId", out _));
    }

    [Fact]
    public void A_former_id_of_two_entries_or_a_dataset_rename_keeps_its_kind_and_ambiguity_apart()
    {
        var catalog = Catalog([Dataset("ro-pop", "20261206-aaaaaaaa", 1) with { FormerIds = ["pop"] }],
            [Overlay("a", "20261206-bbbbbbbb", 1) with { FormerIds = ["old"] }, Overlay("b", "20261206-cccccccc", 1) with { FormerIds = ["old"] }]);
        IReadOnlyList<ChangelogEntry> entries =
        [
            new("2026-12-01", ChangelogKinds.Dataset, "pop", ChangelogChanges.Added, "20261201-dddddddd"),
            new("2026-12-01", ChangelogKinds.Overlay, "pop", ChangelogChanges.Added, "20261201-eeeeeeee"),
            new("2026-12-01", ChangelogKinds.Overlay, "old", ChangelogChanges.Added, "20261201-ffffffff"),
        ];

        var rewritten = PublishedChangelog.UnderCurrentIds(entries, catalog);

        Assert.Equal([("ro-pop", "pop"), ("pop", null), ("old", null)], rewritten.Select(e => (e.Id, e.FormerId)));
    }

    [Fact]
    public void An_entry_under_an_unknown_id_is_kept_and_reported_never_dropped()
    {
        var catalog = Catalog([Dataset("a", "20261206-aaaaaaaa", 1)], []);
        var existing = new ChangelogArtifact(ChangelogArtifact.CurrentSchemaVersion,
        [
            new ChangelogEntry("2026-12-02", ChangelogKinds.Dataset, "gone", ChangelogChanges.Removed, "20261101-bbbbbbbb"),
            new ChangelogEntry("2026-11-01", ChangelogKinds.Dataset, "gone", ChangelogChanges.Added, "20261101-bbbbbbbb"),
            new ChangelogEntry("2026-11-01", ChangelogKinds.Overlay, "lost", ChangelogChanges.Added, "20261101-cccccccc"),
            new ChangelogEntry("2026-11-01", ChangelogKinds.Dataset, "a", ChangelogChanges.Added, "20261206-aaaaaaaa"),
        ]);
        var issues = new IssueLog();

        var bytes = PublishedChangelog.UpdateFile(JsonSerializer.SerializeToUtf8Bytes(existing, Web),
            catalog, catalog, issues: issues);

        Assert.Null(bytes);
        Assert.Equal([(ChangelogKinds.Overlay, "lost")], PublishedChangelog.Unknown(existing.Entries, catalog));
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, PublishedChangelog.UnknownIdCode), (issue.Severity, issue.Code));
        Assert.Contains("overlay lost", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_publisher_measures_the_byte_size_of_an_overlay_kept_without_one()
    {
        var store = new MemoryStore();
        store.Files["overlays/o/features.geojson"] = new byte[1234];
        store.Files["overlays/t/features.geojson"] = new byte[10];
        store.Files["overlays/t/tiles.pmtiles"] = new byte[4321];
        store.Files["overlays/u/features.geojson"] = """{"type":"FeatureCollection","features":[{},{},{}]}"""u8.ToArray();
        var catalog = Catalog([], [
            Overlay("o", "20261101-aaaaaaaa", 1),
            Overlay("t", "20261101-bbbbbbbb", 1) with { Tiles = new OverlayTiles("overlays/t/tiles.pmtiles", "t", 0, 9) },
            Overlay("m", "20261101-cccccccc", 1) with { ByteSize = 99 },
            Overlay("u", "20261101-dddddddd", 9) with { ByteSize = 50, Tiles = new OverlayTiles("overlays/u/tiles.pmtiles", "u", 0, 9, 5) },
        ]);

        var measured = CatalogPublisher.WithOverlaySizes(catalog, store).Overlays!;

        Assert.Equal([1234L, 10L, 99L, 50L], measured.Select(o => o.ByteSize));
        Assert.Equal(4321L, measured[1].Tiles!.ByteSize);
        Assert.Null(measured[0].Tiles);
        // A tiled overlay's file is counted; one that cannot be read has no count, and one without tiles needs none.
        Assert.Equal([null, null, null, 3], measured.Select(o => o.FileFeatureCount));
        var withSizes = Catalog([], [Overlay("o", "20261101-aaaaaaaa", 1) with { ByteSize = 5 }]);
        Assert.Same(withSizes, CatalogPublisher.WithOverlaySizes(withSizes, store));
    }

    [Theory]
    [InlineData("20261204-0123abcd", "2026-12-04")]
    [InlineData("20240229-0123abcd", "2024-02-29")]
    public void Version_dates_become_calendar_dates(string version, string date) =>
        Assert.Equal(date, PublishedChangelog.DateOf(version, "x"));

    [Theory]
    [InlineData("20261304-0123abcd")]
    [InlineData("v-x")]
    [InlineData("20261204")]
    public void A_version_without_a_date_is_refused(string version) =>
        Assert.Throws<InvalidDataException>(() => PublishedChangelog.DateOf(version, "x"));

    private static PublishedCatalog Catalog(IReadOnlyList<DatasetInfo> datasets, IReadOnlyList<OverlayInfo> overlays) =>
        new(PublishedCatalog.CurrentSchemaVersion, BuildTime, [], [], datasets, overlays.Count == 0 ? null : overlays);

    private static Provenance Provenance => new([], DateTimeOffset.UnixEpoch, null, "test", []);

    private static DatasetInfo Dataset(string id, string version, int observations) =>
        new(id, id, "", "economy", [], [], "XX", [], "annual", "", [], [], 1, observations, DatasetStatus.Published, version,
            $"datasets/{id}/observations.json", Provenance);

    private static OverlayInfo Overlay(string id, string version, int features) =>
        new(id, id, "", "environment", "XX", "point", [], "2026", features, DatasetStatus.Published, version,
            $"overlays/{id}/features.geojson", [], new OverlayStyle(), Provenance);

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal))];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
