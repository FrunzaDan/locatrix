using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Timetables;
using Locatrix.Tests.Schema;

namespace Locatrix.Tests.Countries.RO.Sources.Infofer;

/// <summary>The tracks file and its step (ADR-0110), and the passing times in the timetable file.</summary>
public sealed class TimetableTracksStepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly TimetableLeg Leg = new("1", "2", 5000, [[25, 45], [25.05, 45]], null, [new TimetableVia("9", 2500)]);

    private static TimetableArtifact Timetable(params string[] stops) => new(
        TimetableArtifact.CurrentSchemaVersion, "20261223-00000000", "RO", "2026-2027", "2026-12-13", "2027-12-11", "Europe/Bucharest", [], [],
        [new TimetableTrain("Op", "7", "R", [], [.. stops.Select(s => new TimetableStop(s, 0, 0))])]);

    [Fact]
    public async Task The_step_writes_an_odbl_file_for_the_timetable_and_keeps_it_when_nothing_changed()
    {
        var store = new Store { Files = { ["timetables/RO.json"] = JsonSerializer.SerializeToUtf8Bytes(Timetable("1", "2"), Web) } };
        var step = new TimetableTracksStep(store, [new FixedSource(() => [Leg])]);
        var ct = TestContext.Current.CancellationToken;

        var first = await step.RunAsync(new NoRaw(), new DateTimeOffset(2026, 12, 23, 10, 0, 0, TimeSpan.Zero), ct);
        var bytes = store.Files["timetables/RO.tracks.json"];
        var file = JsonSerializer.Deserialize<TimetableTracks>(bytes, Web)!;

        Assert.Equal(1, first.RowsPublished);
        Assert.Equal("20261223-00000000", file.Timetable);
        Assert.Matches("^20261223-[0-9a-f]{8}$", file.Version);
        Assert.Contains("ODbL", file.Credits.Licence!.Id, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(["osm", "infofer-timetables"], file.Credits.Sources.Select(s => s.Id));
        Assert.Contains("\"via\":[[\"9\",2500]]", System.Text.Encoding.UTF8.GetString(bytes), StringComparison.Ordinal);

        await step.RunAsync(new NoRaw(), new DateTimeOffset(2026, 12, 24, 10, 0, 0, TimeSpan.Zero), ct);
        Assert.Same(bytes, store.Files["timetables/RO.tracks.json"]);
    }

    [Fact]
    public async Task A_failure_keeps_the_previous_file()
    {
        var store = new Store { Files = { ["timetables/RO.json"] = JsonSerializer.SerializeToUtf8Bytes(Timetable("1", "2"), Web), ["timetables/RO.tracks.json"] = [1] } };
        var step = new TimetableTracksStep(store, [new FixedSource(() => throw new InvalidDataException("No extract."))]);

        var result = await step.RunAsync(new NoRaw(), DateTimeOffset.UnixEpoch, TestContext.Current.CancellationToken);

        Assert.Equal(DatasetStatus.Failed, result.Status);
        Assert.Equal([1], store.Files["timetables/RO.tracks.json"]);
    }

    [Fact]
    public void Tracks_are_found_only_for_the_trains_the_timetable_files_have()
    {
        var file = RailTimetableTests.Parse(RailTimetableTests.Night1644);
        file = file with { Trains = [file.Trains.Single() with { Points = [new("31243", "", null, 0, true, 0), new("30691", "", 9, null, true, 7235)] }] };
        var network = new RailNetwork("2026-2027", file.ValidFrom, file.ValidTo, 260, ["Op"], [], [], [], DateTimeOffset.UnixEpoch, null,
            new RailServiceSummary(1, 1, [], [], [], [], []), null, [new RailOperatorTimetable("Op", "infofer-timetables", "x", file)]);
        var train = file.Trains.Single();
        TimetableArtifact With(params string[] stops) => Timetable(stops) with { Trains = [Timetable(stops).Trains[0] with { Number = train.Number }] };

        var run = Assert.Single(RailTracksSource.RunsOf(With([.. (train.Stops ?? train.Calls).Select(s => s.Code)]), network));
        Assert.Equal($"Op|{train.Number}", run.Id);
        Assert.Equal(train.Points, run.Points);
        Assert.Contains("build 'timetables' first", Assert.Throws<InvalidDataException>(() => RailTracksSource.RunsOf(With("1", "2"), network)).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_train_has_the_points_it_goes_through_with_their_times_unless_one_is_missing_or_goes_back()
    {
        var train = RailTimetableTests.Parse(RailTimetableTests.Night1644).Trains.Single();
        RailTrain With(params RailPoint[] points) => train with { Points = points };
        RailPoint[] points =
        [
            new("1", "", null, 100, true, 0), new("9", "", 160, 160, false, 900), new("8", "", 200, 260, false, 900),
            new("2", "", 300, 330, true, 900), new("7", "", 400, 400, false, 900), new("3", "", 500, null, true, 900),
        ];

        Assert.Equal([new TimetablePass(0, "9", 160, null), new TimetablePass(0, "8", 200, 260), new TimetablePass(1, "7", 400, null)], RailTimetableSource.Passes(With(points)));
        Assert.Null(RailTimetableSource.Passes(With([.. points.Select(p => p.Code == "7" ? p with { Arrival = null } : p)])));
        Assert.Null(RailTimetableSource.Passes(With([.. points.Select(p => p.Code == "7" ? p with { Arrival = 290, Departure = 290 } : p)])));
        Assert.Empty(RailTimetableSource.Passes(With(points[0], points[^1]))!);
    }

    [Fact]
    public void Passes_and_vias_are_written_as_short_lists_and_read_back()
    {
        TimetablePass[] passes = [new(0, "9", 160, null), new(0, "8", 200, 260)];

        var json = JsonSerializer.Serialize(passes, Web);

        Assert.Equal("""[[0,"9",160],[0,"8",200,260]]""", json);
        Assert.Equal(passes, JsonSerializer.Deserialize<TimetablePass[]>(json, Web));
    }

    [Fact]
    [Trait("Category", "PublishedData")]
    public void The_published_tracks_belong_to_the_published_timetable_and_are_as_long_as_it_says()
    {
        var path = Path.Combine(RepoPaths.PublishedData, "timetables", "RO.tracks.json");
        if (!File.Exists(path))
        {
            return; // Not built yet in this checkout: the tests above cover the shape.
        }

        var tracks = JsonSerializer.Deserialize<TimetableTracks>(File.ReadAllBytes(path), Web)!;
        var timetable = JsonSerializer.Deserialize<TimetableArtifact>(File.ReadAllBytes(Path.Combine(RepoPaths.PublishedData, "timetables", "RO.json")), Web)!;
        Assert.Equal(timetable.Version, tracks.Timetable);
        var pairs = timetable.Trains.SelectMany(t => t.Stops.Zip(t.Stops.Skip(1), (a, b) =>
            string.CompareOrdinal(a.Station, b.Station) < 0 ? (a.Station, b.Station) : (b.Station, a.Station))).ToHashSet();
        Assert.All(tracks.Legs, l => Assert.Contains((l.From, l.To), pairs));
        Assert.True(tracks.Legs.DistinctBy(l => (l.From, l.To)).Count() > 0.9 * pairs.Count);
        // 25 m for the simplified line on top of what the check allows.
        Assert.All(tracks.Legs, l => Assert.InRange(
            Math.Abs(Locatrix.BusinessLogic.Sources.OsmRail.RailLines.Length(l.Line) - l.Metres),
            0, Math.Max(RailTracks.ConfirmedToleranceMetres, 1.005 * RailTracks.ToleranceShare * l.Metres) + 25));
    }

    private sealed class FixedSource(Func<IReadOnlyList<TimetableLeg>> legs) : ITimetableTracksSource
    {
        public string CountryCode => "RO";

        public Task<TimetableTracksRead> FetchAsync(TimetableArtifact timetable, IRawStore raw, IssueLog issues, CancellationToken ct) =>
            Task.FromResult(new TimetableTracksRead(legs(), ["osm", "infofer-timetables"], timetable.Trains.Count));
    }

    private sealed class NoRaw : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }

    private sealed class Store : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
