using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Sources.Gtfs;
using Locatrix.Domain.Timetables;
using Locatrix.Domain.Transit;

namespace Locatrix.Tests.Sources.Gtfs;

/// <summary>
/// The scheduled trips of a static GTFS feed (ADR-0074): the real Iași sample of <see cref="GtfsFeedTests"/>
/// (<c>gtfs-iasi-sample.zip</c>: routes 1, tram 13, and 2, bus 43; four trips) and a small made-up feed with one defect
/// of each kind.
/// </summary>
public sealed class GtfsTransitTests
{
    /// <summary>The build time of these tests: within every short calendar here, so nothing is clipped or expired.</summary>
    private static readonly DateTimeOffset BuildTime = new(2026, 12, 5, 10, 0, 0, TimeSpan.Zero);

    private static GtfsTransitFeed ReadIasi()
    {
        using var stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "Fixtures", "gtfs-iasi-sample.zip"));
        return GtfsTransit.Read(stream, BuildTime);
    }

    [Fact]
    public void The_iasi_sample_gives_its_routes_stops_services_and_trips()
    {
        var feed = ReadIasi();

        Assert.Equal(("Europe/Bucharest", new DateOnly(2025, 11, 24), new DateOnly(2026, 12, 31)), (feed.TimeZone, feed.From, feed.To));
        Assert.Equal([new TransitRoute("13", "tram", "#00ADEF"), new TransitRoute("43", "bus", "#A2238E")], feed.Routes);
        Assert.Equal(51, feed.Stops.Count);
        Assert.Contains(new TransitStop("Piața Unirii", 27.580803, 47.165551, "7"), feed.Stops);
        Assert.Contains(new TransitStop("C.U.G. I", 27.576003, 47.134101, "54"), feed.Stops); // 27.57600344, 47.13410093 rounded to 6 decimals

        // Services by id: LD (every day), LV (Monday–Friday), SD (weekend), from calendar.txt; no calendar_dates.txt.
        Assert.Equal([127, 31, 96], feed.Services.Select(s => s.Calendars.Single().Days));
        Assert.All(feed.Services, s => Assert.Equal(new TimetableCalendar("2025-11-24", "2026-12-31", s.Calendars[0].Days), s.Calendars[0]));
        Assert.All(feed.Services, s => Assert.Empty(s.Added.Concat(s.Removed)));

        // Tram 13: 1_0_LD_051100 leaves Canta at 05:11:00 and reaches stop 94 at 06:27:00 after 30 calls; then 1_0_LD_052200.
        Assert.Equal(4, feed.Trips.Count);
        var first = feed.Trips[0];
        Assert.Equal((0, 0, "Canta", 30), (first.Route, first.Service, first.Headsign, first.Stops.Count));
        Assert.Equal(("Canta", 18660, 23220), (feed.Stops[first.Stops[0]].Name, first.Times[0], first.Times[^1]));
        Assert.Equal(19320, feed.Trips[1].Times[0]);

        // Bus 43: the Monday–Friday trip, then the weekend one (same stops and time: by trip id); 05:00:00 to 05:34:00 at C.U.G. I.
        Assert.Equal([(1, 1), (1, 2)], feed.Trips.Skip(2).Select(t => (t.Route, t.Service)));
        var bus = feed.Trips[2];
        Assert.Equal(("C.U.G. I", 21, 18000, 20040, "C.U.G. I"), (bus.Headsign, bus.Stops.Count, bus.Times[0], bus.Times[^1], feed.Stops[bus.Stops[^1]].Name));
        Assert.All(feed.Trips, t => Assert.True(t.Times.Zip(t.Times.Skip(1)).All(p => p.First <= p.Second)));
        Assert.Empty(feed.Defects);
        Assert.Equal((4, 102), (feed.TripsRead, feed.StopTimesRead));
    }

    [Fact]
    public void Each_kind_of_defect_is_reported_and_nothing_is_guessed()
    {
        var feed = GtfsTransit.Read(DefectFeed(), BuildTime);

        // Published: A, B, C and P1 (placed at its parent station S, named after it); X has no position, S is never called at.
        Assert.Equal(
            [
                new TransitStop("Alfa", 25.2, 45.2, "A"), new TransitStop("Beta", 25.3, 45.3, "B"), new TransitStop("Gamma", 25.4, 45.4, "C"),
                new TransitStop("Gara", 25.1, 45.1, "P1", "2"),
            ],
            feed.Stops);
        Assert.Equal([new TransitRoute("1", "bus", "#FF0000"), new TransitRoute("Linia lungă", "tram")], feed.Routes);
        Assert.Empty(feed.Services[0].Calendars); // EX: calendar_dates.txt only
        Assert.Equal([new TimetableCalendar("2026-12-07", "2026-12-13", 31)], feed.Services[1].Calendars);
        Assert.Equal(["2026-12-12"], feed.Services[0].Added);
        Assert.Equal(["2026-12-08"], feed.Services[1].Removed);

        // T1: departs P1 at 08:00 (not its 07:59 arrival), X is passed by, arrives at B at 08:20 (not its 08:21 departure).
        // T2: B has no time and timepoint=0: interpolated halfway between 09:00 and 09:10.
        Assert.Equal(2, feed.Trips.Count);
        Assert.Equal((0, 1, "Alfa"), (feed.Trips[0].Route, feed.Trips[0].Service, feed.Trips[0].Headsign));
        Assert.Equal([3, 0, 1], feed.Trips[0].Stops);
        Assert.Equal([28800, 29400, 30000], feed.Trips[0].Times);
        Assert.Equal((1, 0, (string?)null), (feed.Trips[1].Route, feed.Trips[1].Service, feed.Trips[1].Headsign));
        Assert.Equal([0, 1, 2], feed.Trips[1].Stops);
        Assert.Equal([32400, 32700, 33000], feed.Trips[1].Times);
        Assert.Equal([null, "gig"], feed.Trips.Select(t => t.TimeKinds));

        // What a stop's board must say it lacks, per line and reason: TF runs at a headway from A; T3 (no last time) and T4
        // (times going back) leave from A, T3 from B too. Trips on no day, or of a route or service unknown, are only reported.
        Assert.Equal(
            [("1", "headway", 1, "0"), ("1", "times", 1, "0"), ("R3", "times", 1, "0,1")],
            feed.LeftOut.Select(l => (l.Line, l.Reason, l.Trips, string.Join(',', l.Stops))));

        var defects = feed.Defects.ToDictionary(d => d.Code, d => (d.Count, d.Examples.Count > 0 ? d.Examples[0] : null, d.IsWarning));
        Assert.Equal((2, "T2 at ZZ", true), defects["transit.stop-time-unknown"]);
        Assert.Equal((1, "X", true), defects["transit.stop-without-position"]);
        Assert.Equal((1, "T2", false), defects["transit.interpolated"]);
        Assert.Equal((1, "R3", false), defects["transit.route-unnamed"]);
        Assert.Equal((1, "T6", true), defects["transit.trip-unknown-route"]);
        Assert.Equal((1, "T7", true), defects["transit.trip-unknown-service"]);
        Assert.Equal((1, "T8", false), defects["transit.trip-no-day"]);
        Assert.Equal((1, "TF", true), defects["transit.trip-frequencies"]);
        Assert.Equal((1, "T3", true), defects["transit.trip-missing-time"]);
        Assert.Equal((1, "T4", true), defects["transit.trip-time-decreasing"]);
        Assert.Equal((1, "T5", true), defects["transit.trip-too-few-stops"]);
        Assert.Equal(11, defects.Count);
    }

    [Fact]
    public void Blank_times_the_feed_does_not_mark_approximate_are_interpolated_and_reported_apart()
    {
        // Like the Bucharest metro: only the ends are timed and timepoint is empty (owner's decision, ADR-0074). A to D is
        // about 33 km: U1 in 45 min is drawn; U2 in 5 min (about 400 km/h) shows the timed ends are wrong.
        var feed = GtfsTransit.Read(Zip(
            ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,45.2,25.2\nB,Beta,45.3,25.3\nC,Gamma,45.4,25.4\nD,Delta,45.5,25.5\n"),
            ("routes.txt", "route_id,route_short_name,route_type\nM1,M1,1\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("trips.txt", "route_id,service_id,trip_id\nM1,WK,U1\nM1,WK,U2\n"),
            ("stop_times.txt",
                "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nU1,06:00:00,06:00:00,A,1\nU1,,,B,2\nU1,,,C,3\nU1,06:45:00,06:45:00,D,4\n" +
                "U2,07:00:00,07:00:00,A,1\nU2,,,B,2\nU2,07:05:00,07:05:00,D,3\n")), BuildTime);

        Assert.Equal([21600, 22500, 23400, 24300], Assert.Single(feed.Trips).Times);
        Assert.Equal("giig", feed.Trips[0].TimeKinds);
        var leftOut = Assert.Single(feed.LeftOut);
        Assert.Equal(("M1", "metro", "times", 1), (leftOut.Line, leftOut.Mode, leftOut.Reason, leftOut.Trips));
        Assert.Equal([0, 1], leftOut.Stops);
        var defect = Assert.Single(feed.Defects, d => d.Code == "transit.interpolated-unmarked");
        Assert.Equal((1, "U1", false), (defect.Count, defect.Examples[0], defect.IsWarning));
        var implausible = Assert.Single(feed.Defects, d => d.Code == "transit.trip-implausible-speed");
        Assert.Equal((1, "U2", true), (implausible.Count, implausible.Examples[0], implausible.IsWarning));
        Assert.DoesNotContain(feed.Defects, d => d.Code is "transit.interpolated" or "transit.trip-missing-time");
    }

    [Fact]
    public void Stops_only_trips_left_out_serve_are_kept_after_the_others_and_listed_with_their_line()
    {
        // Like the airport line of Cluj: it runs at a headway between AB, a stop of its own, and X, which has no position.
        var feed = GtfsTransit.Read(Zip(
            ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,45.2,25.2\nAA,Terminal,45.25,25.25\nAB,Aeroport,45.26,25.26\nB,Beta,45.3,25.3\nN,Nefolosită,45.4,25.4\nX,Nicăieri,,\n"),
            ("routes.txt", "route_id,route_short_name,route_type\n1,1,3\nA1,A1,3\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("trips.txt", "route_id,service_id,trip_id\n1,WK,T\nA1,WK,H\n"),
            ("stop_times.txt",
                "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nT,06:00:00,06:00:00,A,1\nT,06:20:00,06:20:00,B,2\n" +
                "H,06:00:00,06:00:00,AB,1\nH,06:05:00,06:05:00,X,2\nH,06:10:00,06:10:00,B,3\nH,06:20:00,06:20:00,AA,4\n"),
            ("frequencies.txt", "trip_id,start_time,end_time,headway_secs\nH,06:00:00,22:00:00,1200\n")), BuildTime);

        // The stops of the trips keep their places; N is no trip's stop.
        Assert.Equal(["A", "B", "AA", "AB"], feed.Stops.Select(s => s.Id));
        Assert.Equal([0, 1], Assert.Single(feed.Trips).Stops);
        var leftOut = Assert.Single(feed.LeftOut);
        Assert.Equal(("A1", "headway", 1), (leftOut.Line, leftOut.Reason, leftOut.Trips));
        Assert.Equal([1, 2, 3], leftOut.Stops); // AA too, where it only ends: nothing else would say why nothing leaves there
    }

    [Fact]
    public void A_time_the_feed_gives_but_marks_approximate_keeps_that_mark()
    {
        // Like Timișoara: exact at the first stop, timepoint=0 at the next ones.
        var feed = GtfsTransit.Read(Zip(
            ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,45.2,25.2\nB,Beta,45.3,25.3\nC,Gamma,45.4,25.4\nX,Nicăieri,,\n"),
            ("routes.txt", "route_id,route_short_name,route_type\n1,1,3\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("trips.txt", "route_id,service_id,trip_id\n1,WK,T\n"),
            ("stop_times.txt",
                "trip_id,arrival_time,departure_time,stop_id,stop_sequence,timepoint\nT,06:00:00,06:00:00,A,1,1\nT,,,X,2,0\n" +
                "T,06:20:00,06:20:00,B,3,0\nT,06:40:00,06:40:00,C,4,\n")), BuildTime);

        var trip = Assert.Single(feed.Trips);
        Assert.Equal([21600, 22800, 24000], trip.Times);
        Assert.Equal("gag", trip.TimeKinds); // the stop without a position took its letter with it
        Assert.Empty(feed.LeftOut);
    }

    [Fact]
    public void A_trip_with_hours_between_two_stops_is_kept_as_published_and_reported()
    {
        // Like Arad's 05:55 to 23:25: LONG takes 17 hours over one step; SLOW's three hours are still believed.
        var feed = GtfsTransit.Read(Zip(
            ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
            ("stops.txt", "stop_id,stop_name,stop_lat,stop_lon\nA,Alfa,45.2,25.2\nB,Beta,45.3,25.3\n"),
            ("routes.txt", "route_id,route_short_name,route_type\n1,1,3\n"),
            ("calendar.txt", "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\n"),
            ("trips.txt", "route_id,service_id,trip_id\n1,WK,LONG\n1,WK,SLOW\n"),
            ("stop_times.txt",
                "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nLONG,05:55:00,05:55:00,A,1\nLONG,23:25:00,23:25:00,B,2\n" +
                "SLOW,06:00:00,06:00:00,A,1\nSLOW,09:00:00,09:00:00,B,2\n")), BuildTime);

        Assert.Equal([[21300, 84300], [21600, 32400]], feed.Trips.Select(t => t.Times));
        var defect = Assert.Single(feed.Defects);
        Assert.Equal(("transit.trip-long-gap", 1, "LONG", false), (defect.Code, defect.Count, defect.Examples[0], defect.IsWarning));
    }

    [Fact]
    public void A_calendar_over_ten_years_is_drawn_for_its_window_from_the_build_date()
    {
        // 2026-12-13 23:30 UTC is already 2026-12-14 in Bucharest, the feed's time zone.
        var feed = GtfsTransit.Read(GtfsFeedTests.LongCalendarFeed(), new DateTimeOffset(2026, 12, 13, 23, 30, 0, TimeSpan.Zero));

        Assert.Equal((new DateOnly(2026, 12, 14), new DateOnly(2027, 6, 18)), (feed.From, feed.To));
        Assert.Equal((new DateOnly(2024, 7, 1), new DateOnly(2080, 12, 31)), (feed.Clipped!.FeedFrom, feed.Clipped.FeedTo));
        // LONG and SCHOOL are drawn; OLD runs only before the window: left out, no day.
        Assert.Equal(2, feed.Trips.Count);
        Assert.Equal(1, Assert.Single(feed.Defects, d => d.Code == "transit.trip-no-day").Count);
    }

    [Fact]
    public void A_feed_without_an_agency_time_zone_is_refused()
    {
        var zip = Zip(("agency.txt", "agency_name,agency_timezone\nX,\n"), ("stops.txt", "stop_id\n"), ("routes.txt", "route_id\n"),
            ("trips.txt", "route_id,service_id,trip_id\n"), ("stop_times.txt", "trip_id,stop_id,stop_sequence\n"));
        Assert.Throws<InvalidDataException>(() => GtfsTransit.Read(zip, BuildTime));
    }

    [Theory]
    [InlineData("3", "bus")]
    [InlineData("715", "bus")]
    [InlineData("0", "tram")]
    [InlineData("900", "tram")]
    [InlineData("11", "trolleybus")]
    [InlineData("800", "trolleybus")]
    [InlineData("1", "metro")]
    [InlineData("401", "metro")]
    [InlineData("2", "rail")]
    [InlineData("109", "rail")]
    [InlineData("4", "ferry")]
    [InlineData("1000", "ferry")]
    [InlineData("6", "cable")]
    [InlineData("1400", "cable")]
    [InlineData("12", "other")]
    [InlineData("", "other")]
    [InlineData("bus", "other")]
    public void Route_types_map_to_modes(string type, string mode) => Assert.Equal(mode, GtfsTransit.Mode(type));

    [Theory]
    [InlineData("00adef", "#00ADEF")]
    [InlineData(" A2238E ", "#A2238E")]
    [InlineData("#A2238E", null)]
    [InlineData("FFF", null)]
    [InlineData("GGGGGG", null)]
    [InlineData("", null)]
    public void Only_six_hex_digit_colours_are_kept(string text, string? colour) => Assert.Equal(colour, GtfsTransit.Colour(text));

    [Theory]
    [InlineData("05:11:00", 18660)]
    [InlineData("5:11:00", 18660)]
    [InlineData("25:10:30", 90630)]
    [InlineData(" 00:00:00 ", 0)]
    [InlineData("", null)]
    [InlineData("12:60:00", null)]
    [InlineData("12:00", null)]
    [InlineData("-1:00:00", null)]
    public void Gtfs_times_count_seconds_past_midnight(string text, int? seconds) => Assert.Equal(seconds, GtfsTransit.Seconds(text));

    /// <summary>One trip per defect; T1 and T2 are drawn.</summary>
    private static MemoryStream DefectFeed() => Zip(
        ("agency.txt", "agency_name,agency_timezone\nTest,Europe/Bucharest\n"),
        ("stops.txt",
            "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code\nS,Gara,45.1,25.1,1,,\nP1,,,,0,S,2\nA,Alfa,45.2,25.2,0,,\nB,Beta,45.3,25.3,0,,\nC,Gamma,45.4,25.4,0,,\nX,Fără poziție,,,0,,\n"),
        ("routes.txt", "route_id,route_short_name,route_long_name,route_type,route_color\nR1,1,,3,FF0000\nR2,,Linia lungă,900,zzz\nR3,,,11,\n"),
        ("calendar.txt",
            "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261207,20261213\nND,0,0,0,0,0,0,0,20261207,20261213\n"),
        ("calendar_dates.txt", "service_id,date,exception_type\nWK,20261208,2\nEX,20261212,1\n"),
        ("frequencies.txt", "trip_id,start_time,end_time,headway_secs\nTF,08:00:00,09:00:00,600\n"),
        ("trips.txt",
            "route_id,service_id,trip_id,trip_headsign\nR1,WK,T1,Alfa\nR2,EX,T2,\nR3,WK,T3,\nR1,WK,T4,\nR1,WK,T5,\nR9,WK,T6,\nR1,NOPE,T7,\nR1,ND,T8,\nR1,WK,TF,\n"),
        ("stop_times.txt",
            "trip_id,arrival_time,departure_time,stop_id,stop_sequence,timepoint\n" +
            "T1,07:59:00,08:00:00,P1,1,\nT1,08:10:00,08:10:00,A,2,\nT1,08:15:00,08:15:00,X,3,\nT1,08:20:00,08:21:00,B,4,\n" +
            "T2,09:00:00,09:00:00,A,1,1\nT2,,,B,2,0\nT2,09:10:00,09:10:00,C,3,1\nT2,,,ZZ,4,0\n" +
            "T3,10:00:00,10:00:00,A,1,\nT3,10:05:00,10:05:00,B,2,\nT3,,,C,3,\n" +
            "T4,11:00:00,11:00:00,A,1,\nT4,10:59:00,10:59:00,B,2,\n" +
            "T5,12:00:00,12:00:00,A,1,\nT5,12:05:00,12:05:00,X,2,\n" +
            "TF,00:00:00,00:00:00,A,1,\nTF,00:05:00,00:05:00,B,2,\n" +
            "T9,13:00:00,13:00:00,A,1,\n"));

    internal static MemoryStream Zip(params (string Name, string Text)[] files)
    {
        var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var (name, text) in files)
            {
                using var entry = archive.CreateEntry(name).Open();
                entry.Write(Encoding.UTF8.GetBytes(text));
            }
        }

        stream.Position = 0;
        return stream;
    }
}
