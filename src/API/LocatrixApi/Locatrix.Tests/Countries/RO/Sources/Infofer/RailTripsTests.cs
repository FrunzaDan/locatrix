using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Timetables;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Infofer;

/// <summary>
/// The shortest trips and the train times of ADR-0114, on hand-made networks (places A, B, C with stations a, b, c and a
/// second station b2 in B) in which one thing at a time decides the answer.
/// </summary>
public sealed class RailTripsTests
{
    private const int EveryDay = 0x7F;
    private const int MondayToFriday = 0x1F;

    /// <summary>A Monday; the hand-made timetable runs from the Sunday before to the Saturday after: five weekdays.</summary>
    private static readonly DateOnly Monday = new(2026, 12, 14);

    [Fact]
    public void The_shortest_trip_of_the_day_counts_not_the_first_and_without_the_wait_for_it()
    {
        var trips = Trips(
            Train(EveryDay, ("a", "", "06:00"), ("c", "09:00", "")),
            Train(EveryDay, ("a", "", "15:00"), ("c", "16:30", "")),
            Train(EveryDay, ("c", "", "05:00"), ("a", "05:10", "")));

        Assert.Equal(90, Minutes(trips, "A"));
        Assert.Null(Minutes(trips, "C"));
        Assert.Null(Minutes(trips, "B"));
    }

    [Theory]
    [InlineData("10:05", 65)] // exactly five minutes: possible
    [InlineData("10:04", null)]
    public void A_change_needs_five_minutes_at_the_same_station(string leaves, int? minutes)
    {
        var trips = Trips(
            Train(EveryDay, ("a", "", "09:30"), ("b", "10:00", "")),
            Train(EveryDay, ("b", "", leaves), ("c", "10:35", "")));

        Assert.Equal(minutes, Minutes(trips, "A"));
        Assert.Equal(leaves == "10:05" ? 30 : 31, Minutes(trips, "B"));
    }

    [Fact]
    public void Staying_on_a_train_is_no_change_however_short_the_stop() =>
        Assert.Equal(61, Minutes(Trips(Train(EveryDay, ("a", "", "09:00"), ("b", "09:30", "09:31"), ("c", "10:01", ""))), "A"));

    [Fact]
    public void Nobody_walks_between_two_stations_of_one_place()
    {
        var trips = Trips(
            Train(EveryDay, ("a", "", "09:00"), ("b", "09:30", "")),
            Train(EveryDay, ("b2", "", "10:00"), ("c", "10:30", "")));

        Assert.Null(Minutes(trips, "A"));
        Assert.Equal(30, Minutes(trips, "B"));
    }

    [Fact]
    public void A_trip_may_run_past_midnight_and_change_to_a_train_of_the_next_day()
    {
        // The second train runs from Monday to Friday only, so nobody gets on after midnight of a Friday.
        var trips = Trips(
            Train(EveryDay, ("a", "", "23:00"), ("b", "24:10", "")),
            Train(MondayToFriday, ("b", "", "00:20"), ("c", "01:00", "")));

        Assert.Equal(120, Minutes(trips, "A"));
        Assert.Null(Minutes(trips, "A", Monday.AddDays(4)));
    }

    [Fact]
    public void A_train_that_started_the_day_before_is_boarded_after_midnight()
    {
        // It runs on Sundays only: on the Monday it is there at 00:30, on the Tuesday it is not.
        var trips = Trips(Train(1 << 6, ("a", "", "22:00"), ("b", "24:25", "24:30"), ("c", "25:15", "")));

        Assert.Equal(45, Minutes(trips, "B"));
        Assert.Null(Minutes(trips, "A"));
        Assert.Null(Minutes(trips, "B", Monday.AddDays(1)));
    }

    [Theory]
    [InlineData("09:00", 24 * 60)]
    [InlineData("09:01", null)]
    public void A_trip_lasts_at_most_24_hours(string arrives, int? minutes)
    {
        // The second train runs on Tuesdays only.
        var trips = Trips(
            Train(EveryDay, ("a", "", "09:00"), ("b", "10:00", "")),
            Train(1 << 1, ("b", "", "08:00"), ("c", arrives, "")));

        Assert.Equal(minutes, Minutes(trips, "A"));
    }

    [Fact]
    public void A_train_that_calls_twice_at_a_station_can_be_boarded_at_the_second_call()
    {
        var trips = Trips(Train(EveryDay, ("b", "", "08:00"), ("a", "08:20", "08:25"), ("b", "08:45", "08:50"), ("c", "09:00", "")));

        Assert.Equal(10, Minutes(trips, "B"));
        Assert.Equal(35, Minutes(trips, "A"));
    }

    [Fact]
    public void Stops_at_one_and_the_same_time_keep_their_order() =>
        Assert.Equal(10, Minutes(Trips(Train(EveryDay, ("a", "", "08:00"), ("b", "08:00", "08:00"), ("c", "08:10", ""))), "A"));

    /// <summary>
    /// CFR Călători's real IR-N 1644 (shortened): Sighișoara 23:39, Vânători 00:02, Brașov 03:15, every day but 31 December. So
    /// on 1 January 2027, a Friday, nobody gets on at Vânători after midnight, and from Sighișoara the train of that evening runs.
    /// </summary>
    [Fact]
    public void A_real_night_train_is_boarded_on_both_sides_of_midnight()
    {
        var file = RailTimetableTests.Parse(RailTimetableTests.Night1644);
        var placeOf = new Dictionary<string, string?> { ["31217"] = "Sighișoara", ["31164"] = "Vânători", ["30691"] = "Brașov", ["31243"] = null };
        var train = Assert.Single(file.Trains);
        var trips = new RailTrips(Timetable(placeOf, new TimetableTrain("CFR", train.Number, train.Category,
            [.. train.Calendars.Select(c => new TimetableCalendar($"{c.From:yyyy-MM-dd}", $"{c.To:yyyy-MM-dd}", c.Days))],
            [.. train.Stops!.Select(c => new TimetableStop(c.Code, c.Arrival, c.Departure))])));

        var monday = trips.Shortest(Monday, ["Brașov"])["Brașov"];
        Assert.Equal((216, 193), (monday["Sighișoara"] / 60, monday["Vânători"] / 60));
        Assert.Equal(["Sighișoara"], trips.Shortest(new DateOnly(2027, 1, 1), ["Brașov"])["Brașov"].Keys);
    }

    [Fact]
    public void Dates_with_the_same_trains_are_one_group()
    {
        // The Sunday train is still running on the Monday, so the Monday differs from the days after it.
        var trips = Trips(Train(EveryDay, ("a", "", "08:00"), ("c", "09:00", "")), Train(1 << 6, ("a", "", "23:00"), ("c", "25:00", "")));

        Assert.Equal(5, trips.Weekdays.Count);
        Assert.Equal([1, 4], trips.SameTrains(trips.Weekdays).Select(g => g.Count));
    }

    [Fact]
    public void The_median_is_a_real_trip_and_a_day_without_one_is_the_longest()
    {
        Assert.Equal(60, RailTrips.Median([(90, 2), (60, 3)]));
        Assert.Equal(60, RailTrips.Median([(90, 2), (60, 2)])); // the lower of the two in the middle, never 75
        Assert.Equal(90, RailTrips.Median([(null, 2), (90, 1), (60, 1)]));
        Assert.Null(RailTrips.Median([(null, 3), (60, 2)]));
        Assert.Equal(60, RailTrips.Median([(null, 2), (60, 2)]));
        Assert.Null(RailTrips.Median([]));
    }

    /// <summary>
    /// Codes of SIRUTA (<see cref="TestGeography"/>): Alba Iulia is the seat of Alba, Bucharest the capital, and the fixture's
    /// Caraș-Severin stands for a county whose seat the register does not name.
    /// </summary>
    [Fact]
    public void A_place_has_a_value_only_with_a_trip_and_the_report_says_why_the_others_have_none()
    {
        var geography = TestGeography.Create();
        var seats = new CountySeats("RO_179132", new Dictionary<string, string> { ["RO121"] = "RO_1017" }, ["RO422"]);
        var timetable = Timetable(
            new Dictionary<string, string?> { ["alba"] = "RO_1017", ["aiud"] = "RO_1213", ["nord"] = "RO_179132" },
            Train(EveryDay, ("aiud", "", "10:00"), ("alba", "10:30.5", "")),
            Train(1 << 0 | 1 << 1, ("alba", "", "12:00"), ("nord", "18:00", "")));
        var issues = new IssueLog();

        var (values, withoutTrip) = RailTravelTimeBuilder.PerUat(timetable, seats, geography, issues, ct: TestContext.Current.CancellationToken);

        // Bucharest is reached on two of the five weekdays: fewer than half, so there is no value, and no 0.
        var only = Assert.Single(values);
        Assert.Equal((RailTravelTimeBuilder.ToCountySeat.Id, "RO_1213", "2026-2027", 30.5), (only.IndicatorId, only.GeoId, only.Period, only.Value));
        Assert.Equal(["Municipiul Alba Iulia (Alba)", "Municipiul Aiud (Alba)"], withoutTrip[RailTravelTimeBuilder.ToCapital.Id]);
        Assert.Empty(withoutTrip[RailTravelTimeBuilder.ToCountySeat.Id]);
        var coverage = issues.Issues.Where(i => i.Code == "rail.travel-coverage").Select(i => i.Message).ToList();
        Assert.Equal(2, coverage.Count);
        Assert.Contains("0 of 3 UATs have a value", coverage[0], StringComparison.Ordinal);
        Assert.Contains("is the destination: 1;", coverage[0], StringComparison.Ordinal);
        Assert.Contains("a trip on fewer than half of the dates: 2: Municipiul Alba Iulia (Alba), Municipiul Aiud (Alba).", coverage[0], StringComparison.Ordinal);
        Assert.Contains("the register names no seat of its county: 1: Municipiul București (București)", coverage[1], StringComparison.Ordinal);
    }

    /// <summary>Every weekday has another fastest train, so each is a group of its own: 50, 20, 40, 10 and 30 minutes.</summary>
    [Fact]
    public void Each_group_of_dates_counts_with_its_own_trips_and_a_cancelled_search_stops()
    {
        var geography = TestGeography.Create();
        var seats = new CountySeats("RO_179132", new Dictionary<string, string> { ["RO121"] = "RO_1017" }, ["RO422"]);
        int[] minutes = [50, 20, 40, 10, 30];
        var timetable = Timetable(
            new Dictionary<string, string?> { ["alba"] = "RO_1017", ["aiud"] = "RO_1213" },
            [.. minutes.Select((m, day) => Train(1 << day, ("aiud", "", "10:00"), ("alba", $"10:{m}", "")))]);
        var trips = new RailTrips(timetable);
        Assert.Equal(5, trips.SameTrains(trips.Weekdays).Count);

        var (values, _) = RailTravelTimeBuilder.PerUat(timetable, seats, geography, new IssueLog(), ct: TestContext.Current.CancellationToken);

        Assert.Equal(30, Assert.Single(values).Value);
        Assert.ThrowsAny<OperationCanceledException>(() =>
            RailTravelTimeBuilder.PerUat(timetable, seats, geography, new IssueLog(), ct: new CancellationToken(canceled: true)));
    }

    /// <summary>
    /// Alba Iulia is reached from Aiud's own station (30 minutes) and from a halt whose position is doubtful (10 minutes), and
    /// Bucharest only at a doubtful station: both ends mark the value, and no value changes.
    /// </summary>
    [Theory]
    [InlineData("", 10, false, false)]
    [InlineData("halt", 10, true, false)] // the origin's: without it the time is 30
    [InlineData("nord", 10, false, true)] // the destination's: without it there is no trip
    [InlineData("aiud", 10, false, false)] // a doubtful station that does not decide the value
    [InlineData("alba", 10, true, true)]
    public void A_value_that_rests_on_a_station_that_may_lie_elsewhere_is_marked_and_not_changed(string doubtful, int toSeat, bool seatMarked, bool capitalMarked)
    {
        var geography = TestGeography.Create();
        var seats = new CountySeats("RO_179132", new Dictionary<string, string> { ["RO121"] = "RO_1017" }, ["RO422"]);
        var timetable = Timetable(
            new Dictionary<string, string?> { ["alba"] = "RO_1017", ["aiud"] = "RO_1213", ["halt"] = "RO_1213", ["nord"] = "RO_179132" },
            Train(EveryDay, ("aiud", "", "10:00"), ("halt", "10:20", "10:20"), ("alba", "10:30", "")),
            Train(EveryDay, ("alba", "", "12:00"), ("nord", "18:00", "")));
        var issues = new IssueLog();

        var (values, _) = RailTravelTimeBuilder.PerUat(timetable, seats, geography, issues, doubtful.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToHashSet(),
            TestContext.Current.CancellationToken);

        Assert.Equal(
            [
                (RailTravelTimeBuilder.ToCapital.Id, "RO_1017", 360, capitalMarked ? RailTravelTimeBuilder.StationFlag : null),
                (RailTravelTimeBuilder.ToCountySeat.Id, "RO_1213", toSeat, seatMarked ? RailTravelTimeBuilder.StationFlag : null),
            ],
            values.Where(v => v.GeoId == "RO_1017" || v.IndicatorId == RailTravelTimeBuilder.ToCountySeat.Id).Select(v => (v.IndicatorId, v.GeoId, v.Value, v.Flag)));
        Assert.Equal(values.Where(v => v.Flag is not null).Select(v => v.IndicatorId).Distinct().Count(), issues.Issues.Count(i => i.Code == "rail.travel-doubtful-value"));
    }

    /// <summary>
    /// A square place about 4.4 km across with the station 1.1 km (0.01° of latitude) inside its southern boundary: it may lie
    /// outside when its position is off by at least 1,112 − 300 m, or by nobody knows how much.
    /// </summary>
    [Theory]
    [InlineData(null, false, true)] // the end of a stretch that does not fit the railway: which end is off, and how far, is not known
    [InlineData(null, true, false)] // OpenStreetMap has it at the same place
    [InlineData(700.0, false, false)]
    [InlineData(900.0, false, true)]
    [InlineData(900.0, true, true)] // moved to the map's place: that it is confirmed there says nothing for the published position
    public void A_station_may_lie_elsewhere_when_the_boundary_is_nearer_than_its_position_is_off(double? metres, bool confirmed, bool expected)
    {
        var square = new GeometryFactory(new PrecisionModel(), 4326).ToGeometry(new Envelope(25, 25.055, 44.99, 45.03));
        var polygons = new Dictionary<string, Geometry> { ["A"] = square };
        var point = new RailStopPoint("s", "S", "halt", 25.0275, 45);
        var after = point with { Latitude = 45 - ((metres ?? 0) / Geodesy.MetresPerDegree) };
        var places = new RailStationPlaces(new Dictionary<string, RailStopPoint>(), confirmed ? new HashSet<string> { "s" } : [],
            metres is null ? [] : [new MovedStation(point, after, confirmed)]);
        TimetableArtifact Stations(bool? suspect) => Timetable([]) with { Stations = [new TimetableStation("s", "S", "A", 25.0275, 45, suspect)] };

        Assert.Equal(expected ? ["s"] : [], RailTravelTimeBuilder.MayLieElsewhere(Stations(true), places, polygons));
        Assert.Empty(RailTravelTimeBuilder.MayLieElsewhere(Stations(null), places, polygons));
    }

    private static int? Minutes(RailTrips trips, string place, DateOnly? date = null) =>
        trips.Shortest(date ?? Monday, ["C"])["C"].TryGetValue(place, out var seconds) ? seconds / 60 : null;

    private static RailTrips Trips(params TimetableTrain[] trains) =>
        new(Timetable(new Dictionary<string, string?> { ["a"] = "A", ["b"] = "B", ["b2"] = "B", ["c"] = "C" }, trains));

    private static TimetableArtifact Timetable(Dictionary<string, string?> stations, params TimetableTrain[] trains) =>
        new(TimetableArtifact.CurrentSchemaVersion, "", "RO", "2026-2027", "2026-12-13", "2026-12-19", RailTimetableSource.TimeZone, [],
            [.. stations.Select(s => new TimetableStation(s.Key, s.Key, s.Value, null, null))], trains);

    private static TimetableTrain Train(int days, params (string Station, string Arrives, string Departs)[] stops) =>
        new("Operator", "1", "R", [new TimetableCalendar("2026-12-13", "2026-12-19", days)],
            [.. stops.Select(s => new TimetableStop(s.Station, Seconds(s.Arrives), Seconds(s.Departs)))]);

    /// <summary>"25:15" → 90,900; "10:30.5" is half a minute later than 10:30.</summary>
    private static int? Seconds(string time) => time.Split(':') is [var h, var m]
        ? (int.Parse(h, CultureInfo.InvariantCulture) * 3600) + (int)(double.Parse(m, CultureInfo.InvariantCulture) * 60)
        : null;
}
