using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Timetables;
using Locatrix.Domain.Build;
using Locatrix.Domain.Timetables;
using Locatrix.Tests.Schema;
using Locatrix.Tests.Sources;

namespace Locatrix.Tests.Timetables;

/// <summary>
/// The timetable file (ADR-0051) from the real (shortened) IR-N 1644 of CFR Călători's 2026-27 timetable and the GTFS
/// exporter's positions of its stations; Brașov is left without a position to show a station kept without one.
/// </summary>
public sealed class TimetablesStepTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly Dictionary<string, RailStopPoint> Positions = new(StringComparer.Ordinal)
    {
        ["31243"] = new("31243", "Daneş Hm.", "normal", 24.702883, 46.225436),
        ["31217"] = new("31217", "Sighişoara", "", 24.795775, 46.226584),
        ["31164"] = new("31164", "Vânători", "normal", 24.919052, 46.243574),
    };

    private static RailNetwork Network()
    {
        var file = RailTimetableTests.Parse(
            RailTimetableTests.Night1644 +
            RailTimetableTests.Train("1690", """<CalendarTren DeLa="20261213" Id="1" PinaLa="20271211" Tip="Da" Zile="383"/>""", number2Prefix: "Auto") +
            RailTimetableTests.Train("6", ""));
        List<RailOperatorTimetable> timetables = [new("CFR Călători", "infofer-timetables", "https://data.gov.ro/x/sntfc.xml", file)];
        var (stations, summary) = RailStations.Aggregate(timetables, Positions);
        var suspect = new List<(RailStopPoint, RailStopPoint, double, double)> { (Positions["31243"], Positions["31217"], 1, 7.1) };
        return new RailNetwork("2026-2027", file.ValidFrom, file.ValidTo, 260, ["CFR Călători"], stations,
            ["infofer-timetables", "gtfs-exporter-stations"], [], DateTimeOffset.UnixEpoch, null, summary, suspect, timetables);
    }

    private static TimetableArtifact Artifact(IssueLog issues) =>
        RailTimetableSource.ToArtifact(Network(), "RO", RailTimetableSource.TimeZone, (lon, _) => lon < 24.8 ? "RO_120726" : null, issues);

    [Fact]
    public void A_train_keeps_its_operator_calendar_and_timed_stops_and_buses_are_left_out()
    {
        var issues = new IssueLog();
        var artifact = Artifact(issues);

        Assert.Equal(("2026-2027", "2026-12-13", "2027-12-11", "Europe/Bucharest"), (artifact.Period, artifact.ValidFrom, artifact.ValidTo, artifact.TimeZone));
        var train = Assert.Single(artifact.Trains);
        Assert.Equal(("CFR Călători", "1644", "IR-N"), (train.Operator, train.Number, train.Category));
        Assert.Equal([new TimetableCalendar("2026-12-13", "2026-12-30", 383), new TimetableCalendar("2027-01-01", "2027-12-11", 383)], train.Calendars);
        Assert.Equal(
            [new TimetableStop("31243", null, 84420), new TimetableStop("31217", 84840, 85140), new TimetableStop("31164", 86460, 86520), new TimetableStop("30691", 98100, null)],
            train.Stops);
        var op = Assert.Single(artifact.Operators);
        Assert.Equal(("infofer-timetables", 1), (op.SourceId, op.Trains));
        Assert.Contains(issues.Issues, i => i.Code == "timetables.replacement-bus" && i.Message.StartsWith("1 services", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "timetables.no-calendar" && i.Message.Contains("IC 6", StringComparison.Ordinal));
    }

    [Fact]
    public void Stations_keep_their_position_and_place_and_one_without_a_position_is_kept_and_reported()
    {
        var issues = new IssueLog();
        var stations = Artifact(issues).Stations.ToDictionary(s => s.Code);

        Assert.Equal(["30691", "31164", "31217", "31243"], stations.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(new TimetableStation("31217", "Sighișoara", "RO_120726", 24.79578, 46.22658, true), stations["31217"]);
        Assert.Equal(new TimetableStation("30691", "Brașov", null, null, null), stations["30691"]);
        Assert.Null(stations["31164"].PlaceId);
        Assert.Contains(issues.Issues, i => i.Code == "timetables.station-no-position" && i.Message.StartsWith("1 of 4 stations", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "timetables.position-suspect" && i.Severity == IssueSeverity.Warning);
    }

    [Theory]
    [InlineData(null, 100, 200, null, true)]
    [InlineData(null, 100, 90, null, false)]
    [InlineData(null, null, 200, null, false)]
    [InlineData(null, 100, null, 300, false)]
    public void A_train_is_timed_when_every_stop_has_its_times_in_order(int? a0, int? d0, int? a1, int? d1, bool timed)
    {
        // Two stops: the first needs a departure, the second an arrival; the other two times are not read.
        RailCall[] stops = [new("1", "A", a0, d0), new("2", "B", a1, d1)];
        Assert.Equal(timed, RailTimetableSource.Timed(stops));
    }

    [Fact]
    public async Task The_step_writes_the_file_with_credits_and_keeps_its_version_when_nothing_changed()
    {
        var store = new Store();
        var step = new TimetablesStep(store, [new FixedSource(Network())]);
        var geographies = new Dictionary<string, GeographyReference> { ["RO"] = new("RO", "TEST", "test://", []) };
        var ct = TestContext.Current.CancellationToken;

        var first = await step.RunAsync(geographies, new NoRaw(), new DateTimeOffset(2026, 12, 5, 10, 0, 0, TimeSpan.Zero), ct);
        var bytes = store.Files["timetables/RO.json"];
        var file = JsonSerializer.Deserialize<TimetableArtifact>(bytes, Web)!;

        Assert.Equal(1, first.RowsPublished);
        Assert.Matches("^20261205-[0-9a-f]{8}$", file.Version);
        Assert.Equal(["infofer-timetables", "gtfs-exporter-stations"], file.Credits!.Sources.Select(s => s.Id));
        Assert.Contains(first.Issues, i => i.Code == "timetables.size");
        await step.RunAsync(geographies, new NoRaw(), new DateTimeOffset(2026, 12, 9, 10, 0, 0, TimeSpan.Zero), ct);
        Assert.Equal(bytes, store.Files["timetables/RO.json"]);
    }

    [Fact]
    public void The_published_file_matches_the_xml_for_three_trains()
    {
        var path = Path.Combine(RepoPaths.PublishedData, "timetables", "RO.json");
        if (!File.Exists(path))
        {
            return; // Not built yet in this checkout: the tests above cover the shape.
        }

        var artifact = JsonSerializer.Deserialize<TimetableArtifact>(File.ReadAllBytes(path), Web)!;
        Assert.DoesNotContain(artifact.Trains, t => t.Number.StartsWith("Auto", StringComparison.OrdinalIgnoreCase));
        Assert.All(artifact.Trains, t => Assert.True(t.Stops.Count >= 2));
        // Hand-checked against trenuri-2026-2027_sntfc.xml: IR-N 1644 leaves Sighișoara (31217) at 85140 (23:39) and
        // reaches Brașov (30691) at 11700 the next day (98100).
        var night = artifact.Trains.Single(t => t.Number == "1644" && t.Operator.Contains("CFR", StringComparison.Ordinal));
        Assert.Equal(85140, night.Stops.Single(s => s.Station == "31217").Departure);
        Assert.Equal(new TimetableStop("30691", 98100, null), night.Stops[^1]);
        // Transferoviar Călători's IR 10031 and Interregional Călători's IR 16534 leave Sighișoara at 17:08 (61680) and
        // 17:26 (62760), as their files' OraP give it.
        Assert.Equal(61680, artifact.Trains.Single(t => t.Number == "10031").Stops.Single(s => s.Station == "31217").Departure);
        Assert.Equal(62760, artifact.Trains.Single(t => t.Number == "16534").Stops.Single(s => s.Station == "31217").Departure);
    }

    private sealed class FixedSource(RailNetwork network) : ITimetableSource
    {
        public string CountryCode => "RO";

        public Task<TimetableRead> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct) =>
            Task.FromResult(new TimetableRead(
                RailTimetableSource.ToArtifact(network, CountryCode, RailTimetableSource.TimeZone, (_, _) => null, issues), network.SourceIds));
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
