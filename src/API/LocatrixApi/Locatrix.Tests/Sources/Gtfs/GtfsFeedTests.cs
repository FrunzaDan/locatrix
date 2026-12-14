using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Sources.Gtfs;
namespace Locatrix.Tests.Sources.Gtfs;

/// <summary>
/// The static GTFS reader (ADR-0054). <c>gtfs-iasi-sample.zip</c> is cut from the real Iași feed
/// (https://external.gtfs.ro/iasi/IASI.zip, Last-Modified 2026-09-19, read 2026-12-05): its agency.txt and calendar.txt
/// unchanged, routes 1 (tram 13) and 2 (bus 43), the first two "LD" (every day) trips of route 1, the first "LV"
/// (Monday–Friday) and "SD" (weekend) trips of route 2, their stop_times and stops.
/// </summary>
public class GtfsFeedTests
{
    /// <summary>The build date of these tests: within every short calendar here, so nothing is clipped or expired.</summary>
    private static readonly DateOnly BuildDate = new(2026, 12, 5);

    private static GtfsFeedService ReadFixture()
    {
        using var stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "Fixtures", "gtfs-iasi-sample.zip"));
        return GtfsFeed.Read(stream, BuildDate);
    }

    [Fact]
    public void The_iasi_sample_gives_its_calendar_and_weekday_departures()
    {
        var feed = ReadFixture();

        // calendar.txt: LV, SD and LD from 20251124 to 20261231; 289 Monday–Friday dates.
        Assert.Equal(new DateOnly(2025, 11, 24), feed.From);
        Assert.Equal(new DateOnly(2026, 12, 31), feed.To);
        Assert.Equal(289, feed.Weekdays);
        Assert.Equal((2, 4, 4, 102), (feed.RoutesRead, feed.TripsRead, feed.TripsCounted, feed.StopTimesRead));
        Assert.Equal((0, 0, 0), (feed.TripsWithoutService, feed.TripsNoDay, feed.StopTimesUnknown));

        // 51 stops served. Route 1: 2 daily trips of 30 calls, 29 departures each; route 2: one weekday trip of 21 calls
        // (20 departures) and one weekend trip (no weekday departure): 58 + 20 = 78.
        Assert.Equal(51, feed.Stops.Count);
        Assert.Equal(78, feed.Stops.Sum(s => s.DeparturesPerWeekday), 9);
        var unirii = Assert.Single(feed.Stops, s => s.Key == "7");
        Assert.Equal(("Piața Unirii", 47.165551, 27.580803, 2.0), (unirii.Name, unirii.Latitude, unirii.Longitude, unirii.DeparturesPerWeekday));
        Assert.Equal(["1"], unirii.Routes);
        Assert.Equal(["SCTP Iasi"], unirii.Agencies); // agency.txt's one agency, named by route 1's agency_id

        // Stop 54 ends route 2's trips: served (route 2), but nothing departs there.
        var end = Assert.Single(feed.Stops, s => s.Key == "54");
        Assert.Equal(0, end.DeparturesPerWeekday);
        Assert.Equal(["2"], end.Routes);
    }

    [Fact]
    public void Calendar_dates_parent_stations_last_calls_and_unknown_services_are_applied()
    {
        // Monday 2026-12-07 to Sunday 2026-12-13: five weekdays. WK runs Monday–Friday but not on Tuesday (removed);
        // EX runs only on Saturday 2026-12-12 (added). T1 leaves P1 and P2 (both platforms of station S) and ends at Q;
        // T2 runs on no weekday; T3 names a service no calendar defines; Q's call of T4 has no pick-up.
        var zip = Zip(
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\nS,Gara,45.1,25.1,1,\nP1,Gara peron 1,45.1001,25.1001,0,S\nP2,Gara peron 2,45.1002,25.1002,0,S\nQ,Centru,45.2,25.2,0,\nX,Fără poziție,,,0,\n"),
            ("routes.txt", "route_id,route_short_name,route_type\nR1,1,3\nR2,2,3\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("calendar_dates.txt", "service_id,date,exception_type\nWK,20261208,2\nEX,20261212,1\n"),
            ("trips.txt", "route_id,service_id,trip_id\nR1,WK,T1\nR2,EX,T2\nR1,NONE,T3\nR2,WK,T4\n"),
            ("stop_times.txt",
                "trip_id,stop_id,stop_sequence,pickup_type\nT1,P1,1,\nT1,P2,2,0\nT1,Q,3,\nT2,Q,1,\nT2,X,2,\nT3,Q,1,\nT4,X,1,0\nT4,Q,2,1\nT4,P1,3,\nT9,Q,1,\n"));

        var feed = GtfsFeed.Read(zip, BuildDate);

        Assert.Equal((new DateOnly(2026, 12, 7), new DateOnly(2026, 12, 13), 5), (feed.From, feed.To, feed.Weekdays));
        Assert.Equal((4, 3, 1, 0), (feed.TripsRead, feed.TripsCounted, feed.TripsWithoutService, feed.TripsNoDay));
        Assert.Equal(1, feed.StopTimesUnknown); // T9 is in no trips.txt row; T3's row is reported with its trip
        Assert.Equal(["X"], feed.StopsWithoutPosition);

        // S (P1 + P2): T1 leaves twice and T4 ends there: 2 × 4/5. Q: T1 and T2 end there, T4 picks up nobody.
        var station = Assert.Single(feed.Stops, s => s.Key == "S");
        Assert.Equal(("Gara", 45.1, 25.1, 1.6), (station.Name, station.Latitude, station.Longitude, station.DeparturesPerWeekday));
        Assert.Equal(["R1", "R2"], station.Routes.Order(StringComparer.Ordinal));
        var centre = Assert.Single(feed.Stops, s => s.Key == "Q");
        Assert.Equal(0, centre.DeparturesPerWeekday);
        Assert.Equal(["R1", "R2"], centre.Routes.Order(StringComparer.Ordinal));
        Assert.Equal(2, feed.Stops.Count);
    }

    [Fact]
    public void A_stops_agencies_are_those_of_the_routes_calling_there()
    {
        // Two agencies: R1 is A's, R2 is B's, R3 names no agency (several agencies: none is assumed). A feed with no
        // agency.txt names none.
        (string, string)[] files =
        [
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nS,Gara,45.1,25.1\nQ,Centru,45.2,25.2\nZ,Zona,45.3,25.3\n"),
            ("routes.txt", "route_id,agency_id,route_short_name,route_type\nR1,A,1,3\nR2,B,2,3\nR3,,3,3\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("trips.txt", "route_id,service_id,trip_id\nR1,WK,T1\nR2,WK,T2\nR3,WK,T3\n"),
            ("stop_times.txt", "trip_id,stop_id,stop_sequence\nT1,S,1\nT1,Q,2\nT2,Q,1\nT2,S,2\nT3,Z,1\nT3,S,2\n"),
        ];
        var feed = GtfsFeed.Read(Zip([("agency.txt", "agency_id,agency_name,agency_url,agency_timezone\nB,Transurb SA,https://b.example,Europe/Bucharest\nA,Autotrans SRL,https://a.example,Europe/Bucharest\n"), .. files]), BuildDate);

        Assert.Equal(["Autotrans SRL", "Transurb SA"], feed.Stops.Single(s => s.Key == "S").Agencies);
        Assert.Equal(["Autotrans SRL", "Transurb SA"], feed.Stops.Single(s => s.Key == "Q").Agencies);
        Assert.Empty(feed.Stops.Single(s => s.Key == "Z").Agencies!);
        Assert.All(GtfsFeed.Read(Zip(files), BuildDate).Stops, s => Assert.Empty(s.Agencies!));
    }

    [Fact]
    public void A_feed_without_stop_times_or_any_calendar_is_refused()
    {
        var noStopTimes = Zip(
            ("stops.txt", "stop_id,stop_lat,stop_lon\nA,45,25\n"), ("routes.txt", "route_id\nR\n"),
            ("calendar_dates.txt", "service_id,date,exception_type\nS,20261207,1\n"), ("trips.txt", "route_id,service_id,trip_id\nR,S,T\n"));
        Assert.Contains("stop_times.txt", Assert.Throws<InvalidDataException>(() => GtfsFeed.Read(noStopTimes, BuildDate)).Message, StringComparison.Ordinal);

        var noCalendar = Zip(
            ("stops.txt", "stop_id,stop_lat,stop_lon\nA,45,25\n"), ("routes.txt", "route_id\nR\n"),
            ("trips.txt", "route_id,service_id,trip_id\nR,S,T\n"), ("stop_times.txt", "trip_id,stop_id,stop_sequence\nT,A,1\n"));
        Assert.Contains("calendar", Assert.Throws<InvalidDataException>(() => GtfsFeed.Read(noCalendar, BuildDate)).Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// A made-up feed shaped like Ploiești's (GTFS-305: calendar from 2024-07-01 to 2080-12-31): LONG runs Monday–Friday
    /// to 2080, SCHOOL Monday–Friday for one school year, OLD only before the build date. One trip each, two calls.
    /// </summary>
    internal static MemoryStream LongCalendarFeed() => Zip(
        ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
        ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,44.94,26.02\nB,Beta,44.95,26.03\n"),
        ("routes.txt", "route_id,route_short_name,route_type\nR1,1,3\n"),
        ("calendar.txt",
            "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n" +
            "LONG,1,1,1,1,1,0,0,20240701,20801231\nSCHOOL,1,1,1,1,1,0,0,20260907,20270618\nOLD,1,1,1,1,1,0,0,20240701,20250630\n"),
        ("trips.txt", "route_id,service_id,trip_id\nR1,LONG,T1\nR1,SCHOOL,T2\nR1,OLD,T3\n"),
        ("stop_times.txt",
            "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT1,06:00:00,06:00:00,A,1\nT1,06:10:00,06:10:00,B,2\n" +
            "T2,07:00:00,07:00:00,A,1\nT2,07:10:00,07:10:00,B,2\nT3,08:00:00,08:00:00,A,1\nT3,08:10:00,08:10:00,B,2\n"));

    [Fact]
    public void A_calendar_over_ten_years_is_averaged_to_the_end_of_its_main_dated_service()
    {
        var feed = GtfsFeed.Read(LongCalendarFeed(), new DateOnly(2026, 12, 14));

        // From the build date to SCHOOL's end, 2027-06-18 (LONG runs to 2080, OLD ended before the build); the whole
        // calendar is named for the report.
        Assert.Equal((new DateOnly(2026, 12, 14), new DateOnly(2027, 6, 18)), (feed.From, feed.To));
        Assert.Equal(new GtfsCalendarSpan(new DateOnly(2026, 12, 14), new DateOnly(2027, 6, 18), new DateOnly(2024, 7, 1), new DateOnly(2080, 12, 31), "SCHOOL", 1), feed.Clipped);
        Assert.Contains("runs from 2024-07-01 to 2080-12-31", feed.Clipped!.Message("Ploiești"), StringComparison.Ordinal);
        Assert.Contains("the dated service with the most trips among those that end within 10 years (SCHOOL, 1 trips)", feed.Clipped.Message("Ploiești"), StringComparison.Ordinal);
        // 135 Monday–Friday dates: LONG and SCHOOL run on all of them, OLD on none (left out, no day).
        Assert.Equal(135, feed.Weekdays);
        Assert.Equal((3, 2, 1), (feed.TripsRead, feed.TripsCounted, feed.TripsNoDay));
        Assert.Equal(2, Assert.Single(feed.Stops, s => s.Key == "A").DeparturesPerWeekday, 9);
    }

    [Fact]
    public void A_small_service_ending_after_the_main_one_does_not_stretch_the_window()
    {
        // Like Ploiești's MV (5 trips to 2027-12-31) beside LV_An scolar (2,685 trips to 2027-06-18): MAIN has three trips,
        // LATE one, LONG runs to 2080.
        var feed = GtfsFeed.Read(Zip(
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,44.94,26.02\nB,Beta,44.95,26.03\n"),
            ("routes.txt", "route_id,route_short_name,route_type\nR1,1,3\n"),
            ("calendar.txt",
                "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n" +
                "LONG,1,1,1,1,1,0,0,20240701,20801231\nMAIN,1,1,1,1,1,0,0,20260907,20270618\nLATE,0,1,1,1,1,0,0,20251231,20271231\n"),
            ("trips.txt", "route_id,service_id,trip_id\nR1,LONG,T1\nR1,MAIN,T2\nR1,MAIN,T3\nR1,MAIN,T4\nR1,LATE,T5\n"),
            ("stop_times.txt", "trip_id,stop_id,stop_sequence\nT1,A,1\nT1,B,2\nT2,A,1\nT2,B,2\nT3,A,1\nT3,B,2\nT4,A,1\nT4,B,2\nT5,A,1\nT5,B,2\n")),
            new DateOnly(2026, 12, 14));

        Assert.Equal((new DateOnly(2026, 12, 14), new DateOnly(2027, 6, 18)), (feed.From, feed.To));
        Assert.Equal(("MAIN", 3), (feed.Clipped!.MainService, feed.Clipped.MainTrips));
        // 135 weekdays, 27 whole weeks: LONG 1 + MAIN 3 + LATE 108/135 (Tuesday–Friday) departures at A.
        Assert.Equal(135, feed.Weekdays);
        Assert.Equal(4.8, Assert.Single(feed.Stops, s => s.Key == "A").DeparturesPerWeekday, 9);
    }

    [Fact]
    public void A_calendar_whose_every_service_is_open_ended_is_averaged_over_one_year()
    {
        var feed = GtfsFeed.Read(Zip(
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,44.94,26.02\nB,Beta,44.95,26.03\n"),
            ("routes.txt", "route_id,route_short_name,route_type\nR1,1,3\n"),
            ("calendar.txt",
                "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n" +
                "WK,1,1,1,1,1,0,0,20240701,20801231\nWE,0,0,0,0,0,1,1,20240701,20801231\n"),
            ("trips.txt", "route_id,service_id,trip_id\nR1,WK,T1\nR1,WE,T2\n"),
            ("stop_times.txt", "trip_id,stop_id,stop_sequence\nT1,A,1\nT1,B,2\nT2,A,1\nT2,B,2\n")), new DateOnly(2026, 12, 14));

        Assert.Equal((new DateOnly(2026, 12, 14), new DateOnly(2027, 12, 13)), (feed.From, feed.To));
        Assert.True(feed.Clipped!.AllOpenEnded);
        Assert.Contains("one year, as every service runs past 10 years", feed.Clipped.Message("X"), StringComparison.Ordinal);
        Assert.Equal(1, Assert.Single(feed.Stops, s => s.Key == "A").DeparturesPerWeekday, 9);
    }

    [Theory]
    [InlineData("20200101", "2024-07-01", "2027-06-18")] // built before the feed starts: from its start; OLD and SCHOOL tie on trips, SCHOOL ends later
    [InlineData("20901231", "2080-12-31", "2080-12-31")] // built after it ends: its last day, so it is still expired
    public void A_long_calendar_starts_at_the_feeds_first_day_when_that_is_later(string build, string from, string to)
    {
        var feed = GtfsFeed.Read(LongCalendarFeed(), GtfsFeed.Date(build));
        Assert.Equal((DateOnly.Parse(from, System.Globalization.CultureInfo.InvariantCulture), DateOnly.Parse(to, System.Globalization.CultureInfo.InvariantCulture)), (feed.From, feed.To));
        Assert.True(feed.Clipped!.IsClipped);
    }

    [Fact]
    public void Gtfs_dates_are_yyyymmdd()
    {
        Assert.Equal(new DateOnly(2027, 1, 5), GtfsFeed.Date("20270105"));
        Assert.Throws<InvalidDataException>(() => GtfsFeed.Date("2027-01-05"));
    }

    private static MemoryStream Zip(params (string Name, string Text)[] files)
    {
        var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, text) in files)
            {
                using var entry = archive.CreateEntry(name).Open();
                // A UTF-8 byte-order mark, as some exporters write it.
                entry.Write([0xEF, 0xBB, 0xBF]);
                entry.Write(Encoding.UTF8.GetBytes(text));
            }
        }

        stream.Position = 0;
        return stream;
    }
}
