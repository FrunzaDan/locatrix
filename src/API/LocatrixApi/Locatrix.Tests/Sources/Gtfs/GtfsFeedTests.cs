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
    private static GtfsFeedService ReadFixture()
    {
        using var stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "Fixtures", "gtfs-iasi-sample.zip"));
        return GtfsFeed.Read(stream);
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

        var feed = GtfsFeed.Read(zip);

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
        var feed = GtfsFeed.Read(Zip([("agency.txt", "agency_id,agency_name,agency_url,agency_timezone\nB,Transurb SA,https://b.example,Europe/Bucharest\nA,Autotrans SRL,https://a.example,Europe/Bucharest\n"), .. files]));

        Assert.Equal(["Autotrans SRL", "Transurb SA"], feed.Stops.Single(s => s.Key == "S").Agencies);
        Assert.Equal(["Autotrans SRL", "Transurb SA"], feed.Stops.Single(s => s.Key == "Q").Agencies);
        Assert.Empty(feed.Stops.Single(s => s.Key == "Z").Agencies!);
        Assert.All(GtfsFeed.Read(Zip(files)).Stops, s => Assert.Empty(s.Agencies!));
    }

    [Fact]
    public void A_feed_without_stop_times_or_any_calendar_is_refused()
    {
        var noStopTimes = Zip(
            ("stops.txt", "stop_id,stop_lat,stop_lon\nA,45,25\n"), ("routes.txt", "route_id\nR\n"),
            ("calendar_dates.txt", "service_id,date,exception_type\nS,20261207,1\n"), ("trips.txt", "route_id,service_id,trip_id\nR,S,T\n"));
        Assert.Contains("stop_times.txt", Assert.Throws<InvalidDataException>(() => GtfsFeed.Read(noStopTimes)).Message, StringComparison.Ordinal);

        var noCalendar = Zip(
            ("stops.txt", "stop_id,stop_lat,stop_lon\nA,45,25\n"), ("routes.txt", "route_id\nR\n"),
            ("trips.txt", "route_id,service_id,trip_id\nR,S,T\n"), ("stop_times.txt", "trip_id,stop_id,stop_sequence\nT,A,1\n"));
        Assert.Contains("calendar", Assert.Throws<InvalidDataException>(() => GtfsFeed.Read(noCalendar)).Message, StringComparison.Ordinal);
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
