using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Gtfs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Transit;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Sources.Gtfs;

/// <summary>
/// The <c>transit</c> step (ADR-0074) over the real Iași sample (<c>gtfs-iasi-sample.zip</c>, calendar 2025-11-24 to
/// 2026-12-31) as the <c>gtfs-ro-iasi</c> feed of the city transit spec: files, index, versions, catalog path, expiry and
/// a feed that cannot be read.
/// </summary>
public sealed class TransitStepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    private static readonly string Fixture = Path.Combine(AppContext.BaseDirectory, "Fixtures", "gtfs-iasi-sample.zip");
    private static readonly DateTimeOffset December5 = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);

    private static TransitFeedSource Iasi => TransitStep.FeedsOf(DatasetSpecs.Embedded).Single(f => f.Feed.Source.Id == "gtfs-ro-iasi");

    [Fact]
    public void Every_feed_of_the_city_transit_spec_is_read_with_its_country()
    {
        var feeds = TransitStep.FeedsOf(DatasetSpecs.Embedded);

        Assert.Equal(29, feeds.Count); // 28, and Ploiești since wave F (its calendar to 2080 read for ten years)
        Assert.All(feeds, f => Assert.Equal("RO", f.CountryCode));
        Assert.Equal(feeds.Count, feeds.Select(f => f.Feed.Source.Id).Distinct().Count());
        Assert.Equal("Iași, SCTP Iasi", TransitStep.DisplayName(Iasi.Feed.Source));
    }

    [Fact]
    public async Task The_step_writes_the_feed_and_the_index_and_keeps_their_versions_when_nothing_changed()
    {
        var store = new Store();
        var step = new TransitStep(store, [Iasi]);
        var raw = new FixedRaw(Fixture);
        var ct = TestContext.Current.CancellationToken;

        var first = await step.RunAsync(raw, December5, ct);
        var feedBytes = store.Files["transit/RO/gtfs-ro-iasi.json"];
        var indexBytes = store.Files["transit/RO/index.json"];
        var feed = JsonSerializer.Deserialize<TransitFeedArtifact>(feedBytes, Web)!;
        var index = JsonSerializer.Deserialize<TransitIndexArtifact>(indexBytes, Web)!;

        Assert.Equal(DatasetStatus.Published, first.Status);
        Assert.Equal((4, 4), (first.RowsRead, first.RowsPublished));
        Assert.Matches("^20261205-[0-9a-f]{8}$", feed.Version);
        Assert.Equal(("gtfs-ro-iasi", "Iași, SCTP Iasi", "Europe/Bucharest", 4), (feed.Id, feed.Name, feed.TimeZone, feed.Trips.Count));
        Assert.Equal(["gtfs-ro-iasi"], feed.Credits!.Sources.Select(s => s.Id));
        // The file's trips are those the reader read, in its order.
        await using (var zip = File.OpenRead(Fixture))
        {
            AssertSameTrips(GtfsTransit.Read(zip, December5).Trips, TransitTrips.Expand(feed));
        }

        Assert.Equal(("RO", "Europe/Bucharest"), (index.CountryCode, index.TimeZone));
        var entry = Assert.Single(index.Feeds);
        Assert.Equal(("transit/RO/gtfs-ro-iasi.json", "2025-11-24", "2026-12-31", 51, 4), (entry.Path, entry.ValidFrom, entry.ValidTo, entry.Stops, entry.Trips));
        Assert.Equal(["bus", "tram"], entry.Modes);
        Assert.Equal(4, entry.Bbox.Length);
        Assert.True(entry.Bbox[0] < entry.Bbox[2] && entry.Bbox[1] < entry.Bbox[3]);
        Assert.All(feed.Stops, s => Assert.InRange(s.Longitude, entry.Bbox[0], entry.Bbox[2]));
        Assert.Equal(["gtfs-ro-iasi"], index.Credits!.Sources.Select(s => s.Id));
        Assert.Contains(first.Issues, i => i.Code == "transit.size");
        Assert.Equal(["transit/RO/index.json", "transit/RO/gtfs-ro-iasi.json"], step.Files);

        var country = new CountryInfo("RO", "Romania", "e", [], "", new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        Assert.Equal("transit/RO/index.json", step.WithCountryFile(country, new ArtifactPublisher(store)).Transit);
        Assert.Null(step.WithCountryFile(country with { Code = "XX" }, new ArtifactPublisher(store)).Transit);

        await step.RunAsync(raw, December5.AddDays(4), ct);
        Assert.Equal(feedBytes, store.Files["transit/RO/gtfs-ro-iasi.json"]);
        Assert.Equal(indexBytes, store.Files["transit/RO/index.json"]);
    }

    [Fact]
    public void Trips_are_packed_by_what_they_share_and_read_back_exactly()
    {
        TransitTrip[] trips =
        [
            new(0, 1, "Alfa", [3, 0, 1], [28800, 29400, 30000]),
            new(0, 1, "Alfa", [3, 0, 1], [32400, 33000, 33600]), // the same but an hour later
            new(0, 0, "Alfa", [3, 0, 1], [28800, 28800, 30000]), // other times between the stops, two of them equal
            new(0, 1, null, [3, 0, 1], [28800, 29400, 30000]), // no headsign is not an empty one
            new(0, 1, "", [3, 0, 1], [28800, 29400, 30000]),
            new(1, 1, "Alfa", [3, 0, 1], [86000, 86600, 87200]), // another route, past midnight
            new(1, 1, "Alfa", [3, 0], [0, 600]),
        ];

        var packed = TransitTrips.Pack(trips);

        Assert.Equal(5, packed.Patterns.Count);
        Assert.Equal([[600, 600], [0, 1200], [600]], packed.Profiles);
        Assert.Equal([[0, 0, 1, 28800], [0, 0, 1, 32400], [0, 1, 0, 28800], [1, 0, 1, 28800], [2, 0, 1, 28800], [3, 0, 1, 86000], [4, 2, 1, 0]], packed.Trips);
        var file = Packed(packed);
        AssertSameTrips(trips, TransitTrips.Expand(file));
        // Through the file's bytes too.
        AssertSameTrips(trips, TransitTrips.Expand(JsonSerializer.Deserialize<TransitFeedArtifact>(JsonSerializer.SerializeToUtf8Bytes(file, Web), Web)!));
    }

    [Fact]
    public void Trips_with_the_same_times_but_other_kinds_of_them_have_profiles_of_their_own()
    {
        TransitTrip[] trips =
        [
            new(0, 0, null, [0, 1, 2], [0, 60, 120]),
            new(0, 0, null, [0, 1, 2], [600, 660, 720], null, "gig"),
            new(0, 0, null, [0, 1, 2], [900, 960, 1020], null, "gig"),
            new(0, 0, null, [0, 1, 2], [1200, 1290, 1320], null, "gig"),
            new(0, 0, null, [0, 1], [1500, 1560], null, "ga"),
        ];

        var packed = TransitTrips.Pack(trips);

        Assert.Equal([[60, 60], [60, 60], [90, 30], [60]], packed.Profiles);
        Assert.Equal(["ggg", "gig", "ga"], packed.TimeKinds);
        Assert.Equal([0, 1, 1, 2], packed.ProfileTimeKinds);
        Assert.Equal([0, 1, 1, 2, 3], packed.Trips.Select(t => t[1]));
        AssertSameTrips(trips, TransitTrips.Expand(Packed(packed)));
        // A feed that gives every time says nothing about them.
        Assert.Null(TransitTrips.Pack([trips[0]]).TimeKinds);
        Assert.Null(TransitTrips.Pack([trips[0]]).ProfileTimeKinds);
    }

    [Fact]
    public void Trips_whose_stops_and_times_do_not_fit_are_refused()
    {
        Assert.Throws<InvalidDataException>(() => TransitTrips.Pack([new TransitTrip(0, 0, null, [0, 1], [10, 20], null, "g")]));
        Assert.Throws<InvalidDataException>(() => TransitTrips.Pack([new TransitTrip(0, 0, null, [0, 1], [10])]));
        var file = Packed(new PackedTrips([new TransitPattern(0, null, [0, 1, 2])], [[60]], [[0, 0, 0, 10]]));
        Assert.Throws<InvalidDataException>(() => TransitTrips.Expand(file));
    }

    private static TransitFeedArtifact Packed(PackedTrips p) => new(
        TransitFeedArtifact.CurrentSchemaVersion, "", "f", "F", "f", "Europe/Bucharest", "2026-01-01", "2026-12-31", [], [], [], p.Patterns, p.Profiles, p.Trips,
        TimeKinds: p.TimeKinds, ProfileTimeKinds: p.ProfileTimeKinds);

    private static void AssertSameTrips(IReadOnlyList<TransitTrip> expected, IReadOnlyList<TransitTrip> actual)
    {
        Assert.Equal(expected.Count, actual.Count);
        Assert.All(expected.Zip(actual), p =>
        {
            Assert.Equal((p.First.Route, p.First.Service, p.First.Headsign), (p.Second.Route, p.Second.Service, p.Second.Headsign));
            Assert.Equal(p.First.Stops, p.Second.Stops);
            Assert.Equal(p.First.Times, p.Second.Times);
            Assert.Equal(p.First.TimeKinds, p.Second.TimeKinds);
        });
    }

    [Fact]
    public async Task An_expired_feed_is_left_out_with_a_warning_and_its_files_go()
    {
        var store = new Store();
        var step = new TransitStep(store, [Iasi]);
        var ct = TestContext.Current.CancellationToken;
        await step.RunAsync(new FixedRaw(Fixture), December5, ct);
        Assert.Empty(step.Fingerprint(December5).Other!["expired"]);
        Assert.Equal("RO/gtfs-ro-iasi", step.Fingerprint(new DateTimeOffset(2027, 1, 2, 10, 0, 0, TimeSpan.Zero)).Other!["expired"]);

        var later = await step.RunAsync(new FixedRaw(Fixture), new DateTimeOffset(2027, 1, 2, 10, 0, 0, TimeSpan.Zero), ct);

        Assert.Equal(DatasetStatus.Partial, later.Status);
        Assert.Contains(later.Issues, i => i.Code == "gtfs.expired" && i.Severity == IssueSeverity.Warning && i.Message.Contains("2026-12-31", StringComparison.Ordinal));
        Assert.Contains(later.Issues, i => i.Code == "transit.none");
        Assert.Empty(store.Files);
        var country = new CountryInfo("RO", "Romania", "e", [], "", new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        Assert.Null(step.WithCountryFile(country, new ArtifactPublisher(store)).Transit);
    }

    [Fact]
    public async Task A_feed_that_cannot_be_read_fails_the_step_and_keeps_its_previous_file()
    {
        var store = new Store();
        var step = new TransitStep(store, [Iasi]);
        var ct = TestContext.Current.CancellationToken;
        await step.RunAsync(new FixedRaw(Fixture), December5, ct);
        var before = store.Files.ToDictionary(p => p.Key, p => p.Value);
        var broken = Path.Combine(Path.GetTempPath(), $"transit-broken-{Guid.NewGuid():N}.zip");
        await File.WriteAllTextAsync(broken, "not a zip", ct);
        try
        {
            var failed = await step.RunAsync(new FixedRaw(broken), December5.AddDays(1), ct);

            Assert.Equal(DatasetStatus.Failed, failed.Status);
            Assert.Contains(failed.Issues, i => i.Code == IssueCodes.BuildFailed && i.Message.Contains("transit/RO/gtfs-ro-iasi.json is kept", StringComparison.Ordinal));
            Assert.Equal(before.Keys.Order(), store.Files.Keys.Order());
            Assert.Equal(before["transit/RO/gtfs-ro-iasi.json"], store.Files["transit/RO/gtfs-ro-iasi.json"]);
        }
        finally
        {
            File.Delete(broken);
        }
    }

    [Fact]
    public async Task A_feed_kept_in_the_contract_before_stays_as_it_is_and_is_replaced_once_it_can_be_read()
    {
        // The layout of contract version 4: a trip with its own stops and times.
        var old = System.Text.Encoding.UTF8.GetBytes("""{"schemaVersion":4,"version":"20261201-00000000","id":"gtfs-ro-iasi","stops":[],"trips":[{"route":0,"service":0,"stops":[0,1],"times":[1,2]}]}""");
        var store = new Store();
        var step = new TransitStep(store, [Iasi]);
        var ct = TestContext.Current.CancellationToken;
        await step.RunAsync(new FixedRaw(Fixture), December5, ct);
        store.Files["transit/RO/gtfs-ro-iasi.json"] = old;
        var broken = Path.Combine(Path.GetTempPath(), $"transit-old-{Guid.NewGuid():N}.zip");
        await File.WriteAllTextAsync(broken, "not a zip", ct);
        try
        {
            await step.RunAsync(new FixedRaw(broken), December5.AddDays(1), ct);
            Assert.Equal(old, store.Files["transit/RO/gtfs-ro-iasi.json"]);
            Assert.Contains("transit/RO/gtfs-ro-iasi.json", step.Files);

            await step.RunAsync(new FixedRaw(Fixture), December5.AddDays(2), ct);
            var feed = JsonSerializer.Deserialize<TransitFeedArtifact>(store.Files["transit/RO/gtfs-ro-iasi.json"], Web)!;
            Assert.Equal((ContractVersion.Current, 4), (feed.SchemaVersion, TransitTrips.Expand(feed).Count));
        }
        finally
        {
            File.Delete(broken);
        }
    }

    [Fact]
    public async Task A_feed_file_with_an_unclosed_quote_fails_that_feed_and_keeps_its_previous_file()
    {
        var store = new Store();
        var step = new TransitStep(store, [Iasi]);
        var ct = TestContext.Current.CancellationToken;
        await step.RunAsync(new FixedRaw(Fixture), December5, ct);
        var before = store.Files["transit/RO/gtfs-ro-iasi.json"];
        var broken = Path.Combine(Path.GetTempPath(), $"transit-quote-{Guid.NewGuid():N}.zip");
        File.Copy(Fixture, broken);
        try
        {
            using (var zip = System.IO.Compression.ZipFile.Open(broken, System.IO.Compression.ZipArchiveMode.Update))
            {
                zip.GetEntry("routes.txt")!.Delete();
                using var writer = new StreamWriter(zip.CreateEntry("routes.txt").Open());
                await writer.WriteAsync("route_id,agency_id,route_short_name,route_type\n1,1,\"13,0\n2,1,43,3\n");
            }

            var failed = await step.RunAsync(new FixedRaw(broken), December5.AddDays(1), ct);

            Assert.Equal(DatasetStatus.Failed, failed.Status);
            var issue = Assert.Single(failed.Issues, i => i.Code == IssueCodes.BuildFailed);
            Assert.Contains("Unclosed quote", issue.Message, StringComparison.Ordinal);
            Assert.Contains("record 2", issue.Message, StringComparison.Ordinal);
            Assert.Contains("transit/RO/gtfs-ro-iasi.json is kept", issue.Message, StringComparison.Ordinal);
            Assert.Equal(before, store.Files["transit/RO/gtfs-ro-iasi.json"]);
        }
        finally
        {
            File.Delete(broken);
        }
    }

    [Fact]
    public void The_published_files_match_the_feeds_for_three_trips()
    {
        var index = Path.Combine(RepoPaths.PublishedData, "transit", "RO", "index.json");
        if (!File.Exists(index))
        {
            return; // Not built yet in this checkout: the tests above cover the shape.
        }

        // Hand-checked against stop_times.txt of the feeds read on 2026-12-05/06 (build of 2026-12-07):
        // Timișoara M3.1_WEDU_R_01_10 (bus M3, Sundays and 25–26 Dec.): Goya (Giroc) 16:37:00 → Complexul Studențesc 17:07:00, 20 calls.
        AssertTrip("gtfs-ro-timisoara", "M3", "Timișoara (Ion Vidu)", "Goya (Giroc)", 59820, "Complexul Studențesc (Ion Vidu)", 61620, 20);
        // TPBI TRIP_LV_70_1_142 (tram 32, Monday–Friday): Piata Unirii 14:51:00 → Depoul Alexandria 15:15:00, 11 calls.
        AssertTrip("gtfs-tpbi", "32", "Depoul Alexandria", "Piata Unirii", 53460, "Depoul Alexandria", 54900, 11);
        // Iași 16_1_LV_211900 (bus 20, Monday–Friday): METRO 21:19:00 → Tătărași Sud 21:59:00, 22 calls.
        AssertTrip("gtfs-ro-iasi", "20", "Tătărași Sud", "METRO", 76740, "Tătărași Sud", 79140, 22);
    }

    private static void AssertTrip(string feedId, string route, string headsign, string from, int leaves, string to, int arrives, int calls)
    {
        var path = Path.Combine(RepoPaths.PublishedData, "transit", "RO", $"{feedId}.json");
        var feed = JsonSerializer.Deserialize<TransitFeedArtifact>(File.ReadAllBytes(path), Web)!;
        Assert.Contains(TransitTrips.Expand(feed), t =>
            feed.Routes[t.Route].Name == route && t.Headsign == headsign && t.Stops.Count == calls
            && feed.Stops[t.Stops[0]].Name == from && t.Times[0] == leaves && feed.Stops[t.Stops[^1]].Name == to && t.Times[^1] == arrives);
    }

    private sealed class FixedRaw(string path) : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
            Task.FromResult(new RawFile(url, path, "", DateTimeOffset.UnixEpoch, FromCache: true));

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }

    private sealed class Store : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/'))];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
