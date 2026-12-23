using System.Globalization;
using System.IO.Compression;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Timetables;
using Locatrix.Domain.Transit;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>
/// Something of a feed that was left out or changed on the way to its transit file (ADR-0074), for the build report:
/// a code (<c>transit.*</c>), whether it is a warning (else information), what it is in words, how many and examples.
/// </summary>
public sealed record GtfsTransitDefect(string Code, bool IsWarning, string What, int Count, IReadOnlyList<string> Examples);

/// <summary>
/// One static GTFS feed read for drawing its scheduled trips (ADR-0074): the agencies' time zone, the calendar's span and
/// the routes, placed stops, services and trips of <see cref="TransitFeedArtifact"/>, with what was left out.
/// </summary>
/// <param name="TimeZone">The feed's <c>agency_timezone</c> (the first agency's when they differ: a defect).</param>
/// <param name="TripsRead">Rows of <c>trips.txt</c>.</param>
/// <param name="StopTimesRead">Rows of <c>stop_times.txt</c>.</param>
/// <param name="Shapes">See <see cref="TransitFeedArtifact.Shapes"/>: the lines the trips' <see cref="TransitTrip.Way"/> refer to.</param>
/// <param name="LeftOut">See <see cref="TransitFeedArtifact.LeftOut"/>.</param>
/// <param name="Clipped">
/// The feed's whole calendar when it is over ten years and only a window of it (<see cref="From"/>–<see cref="To"/>) was
/// read (<see cref="GtfsCalendarSpan"/>); else null.
/// </param>
public sealed record GtfsTransitFeed(
    string TimeZone,
    DateOnly From,
    DateOnly To,
    IReadOnlyList<TransitRoute> Routes,
    IReadOnlyList<TransitStop> Stops,
    IReadOnlyList<TransitService> Services,
    IReadOnlyList<TransitTrip> Trips,
    int TripsRead,
    int StopTimesRead,
    IReadOnlyList<GtfsTransitDefect> Defects,
    IReadOnlyList<int[]> Shapes,
    IReadOnlyList<TransitLeftOut> LeftOut,
    GtfsCalendarSpan? Clipped = null);

/// <summary>
/// Reads a static GTFS zip into the scheduled trips of a transit file (ADR-0074). Nothing is guessed:
/// <list type="bullet">
/// <item>A stop's position is its own <c>stop_lat</c>/<c>stop_lon</c>, else its parent station's; a stop without either
/// is left out and its calls are dropped from their trips (reported). Only stops some published trip calls at are kept.</item>
/// <item>A call's time is its departure (the arrival at the last stop), else the other one. A call without either is
/// interpolated linearly by stop order between the timed calls around it, whether or not the feed marks it
/// <c>timepoint=0</c> (approximate; the owner's decision for unmarked calls, ADR-0074), and reported either way; a trip
/// whose first or last call has no time is left out. Times never decrease, or the trip is left out. Each time keeps where
/// it comes from (<see cref="TransitTimeKind"/>, ADR-0116).</item>
/// <item>Trips left out (reported by reason): a route or service the feed does not define, a service that runs on no
/// date, a trip of <c>frequencies.txt</c> (its times repeat at a headway, not a timetable), a missing or unreadable time,
/// decreasing times, fewer than two stops with a position, unmarked blanks interpolated between timed calls that give an
/// impossible average speed (under 5 or over 150 km/h).</item>
/// </list>
/// Where a trip runs between its stops comes from the feed's <c>shapes.txt</c> (<see cref="TransitShapes"/>, ADR-0111).
/// Stops are rounded to 6 decimals (about 0.1 m). Routes, stops, services and trips are in a fixed order (ids, then the
/// trips by route, stops and first time), so the same feed gives the same file.
/// </summary>
public static class GtfsTransit
{
    /// <summary>How many examples a defect lists.</summary>
    public const int ExampleCount = 10;

    /// <summary>A city vehicle that takes longer than this between two stops is probably an error of the feed: reported, kept.</summary>
    private const int LongGapSeconds = 3 * 3600;

    /// <summary>The mode of a GTFS <c>route_type</c> (basic and extended types); "other" for any other value.</summary>
    public static string Mode(string? routeType)
    {
        if (!int.TryParse((routeType ?? "").Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out var type))
        {
            return "other";
        }

        return type switch
        {
            3 or (>= 700 and <= 799) => "bus",
            0 or (>= 900 and <= 999) => "tram",
            11 or 800 => "trolleybus",
            1 or (>= 400 and <= 499) => "metro",
            2 or (>= 100 and <= 199) => "rail",
            4 or (>= 1000 and <= 1099) => "ferry",
            5 or 6 or 7 or (>= 1300 and <= 1499) => "cable",
            _ => "other",
        };
    }

    /// <summary><c>#RRGGBB</c> of a GTFS <c>route_color</c> (six hex digits, no '#'); null for anything else.</summary>
    public static string? Colour(string? routeColor)
    {
        var text = (routeColor ?? "").Trim();
        return text.Length == 6 && text.All(char.IsAsciiHexDigit) ? "#" + text.ToUpperInvariant() : null;
    }

    /// <summary>Seconds from midnight of a GTFS time (<c>H:MM:SS</c>, hours may pass 24); null when empty or unreadable.</summary>
    public static int? Seconds(string? text)
    {
        var parts = (text ?? "").Trim().Split(':');
        if (parts.Length != 3)
        {
            return null;
        }

        var values = new int[3];
        for (var i = 0; i < 3; i++)
        {
            if (parts[i].Length == 0 || !int.TryParse(parts[i], NumberStyles.None, CultureInfo.InvariantCulture, out values[i]))
            {
                return null;
            }
        }

        return values[1] < 60 && values[2] < 60 && values[0] < 1000 ? (values[0] * 3600) + (values[1] * 60) + values[2] : null;
    }

    /// <summary>
    /// Reads the feed; a missing required file or column fails it (<see cref="InvalidDataException"/>). A calendar over ten
    /// years is read for a window from the build date (<paramref name="buildTime"/> in the feed's time zone) or from its
    /// start when that is later (<see cref="GtfsCalendarSpan"/>): trips running only outside it are left out (no date),
    /// and <see cref="GtfsTransitFeed.Clipped"/> names the whole calendar.
    /// </summary>
    public static GtfsTransitFeed Read(Stream zip, DateTimeOffset buildTime)
    {
        ArgumentNullException.ThrowIfNull(zip);
        using var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);
        var defects = new GtfsTransitDefects();

        var zones = GtfsFeed.Rows(archive, "agency.txt", isRequired: true, "agency_timezone")
            .Select(r => r["agency_timezone"].Trim()).Where(z => z.Length > 0).Distinct(StringComparer.Ordinal).ToList();
        if (zones.Count == 0)
        {
            throw new InvalidDataException("agency.txt gives no agency_timezone: the times' zone is unknown.");
        }

        if (zones.Count > 1)
        {
            defects.Add("transit.timezone", true, $"agencies in different time zones; the times are read in the first one, {zones[0]}", zones);
        }

        var stops = ReadStops(archive);
        var routes = ReadRoutes(archive, defects);
        var calendars = GtfsFeed.ReadCalendar(archive);
        var exceptions = GtfsFeed.ReadCalendarDates(archive);
        if (calendars.Count == 0 && exceptions.Count == 0)
        {
            throw new InvalidDataException("The feed has neither calendar.txt nor calendar_dates.txt rows: no service day is known.");
        }

        var span = GtfsFeed.Span(calendars, exceptions, TransitStep.Today(buildTime, zones[0]), () => GtfsFeed.TripsPerService(archive));
        var (from, to) = (span.From, span.To);
        var serviceIds = calendars.Select(c => c.ServiceId).Concat(exceptions.Keys).ToHashSet(StringComparer.Ordinal);
        var runs = serviceIds.ToDictionary(id => id, id => GtfsFeed.ServiceDates(id, calendars, exceptions, from, to).Count > 0, StringComparer.Ordinal);
        var frequent = GtfsFeed.Rows(archive, "frequencies.txt", isRequired: false, "trip_id").Select(r => r["trip_id"]).ToHashSet(StringComparer.Ordinal);

        // trips.txt: the trips that can be drawn, with their route, service and headsign.
        var trips = new Dictionary<string, TripRow>(StringComparer.Ordinal);
        var defined = new HashSet<string>(StringComparer.Ordinal);
        var byHeadway = new Dictionary<string, TripRow>(StringComparer.Ordinal);
        var tripsRead = 0;
        foreach (var row in GtfsFeed.Rows(archive, "trips.txt", isRequired: true, "route_id", "service_id", "trip_id"))
        {
            tripsRead++;
            var id = row["trip_id"];
            if (!defined.Add(id))
            {
                continue;
            }

            var reason = !routes.ContainsKey(row["route_id"]) ? GtfsTransitReason.UnknownRoute
                : !runs.TryGetValue(row["service_id"], out var runsAtAll) ? GtfsTransitReason.UnknownService
                : !runsAtAll ? GtfsTransitReason.NoDay
                : frequent.Contains(id) ? GtfsTransitReason.Frequencies
                : (GtfsTransitReason?)null;
            var headsign = (row.Optional("trip_headsign") ?? "").Trim();
            var trip = new TripRow(row["route_id"], row["service_id"], headsign.Length > 0 ? headsign : null, (row.Optional("shape_id") ?? "").Trim(), []);
            if (reason is { } why)
            {
                defects.LeftOut(why, id);
                if (why == GtfsTransitReason.Frequencies)
                {
                    byHeadway[id] = trip;
                }

                continue;
            }

            trips[id] = trip;
        }

        // stop_times.txt, streamed: the calls of the kept trips.
        var stopTimes = 0;
        var unknownRows = new List<string>();
        var unknownCount = 0;
        foreach (var row in GtfsFeed.Rows(archive, "stop_times.txt", isRequired: true, "trip_id", "stop_id", "stop_sequence"))
        {
            stopTimes++;
            var tripId = row["trip_id"];
            var stopId = row["stop_id"];
            if (!defined.Contains(tripId) || !stops.ContainsKey(stopId))
            {
                unknownCount++;
                if (unknownRows.Count < ExampleCount)
                {
                    unknownRows.Add($"{tripId} at {stopId}");
                }

                continue;
            }

            if (!trips.TryGetValue(tripId, out var trip) && !byHeadway.TryGetValue(tripId, out trip))
            {
                continue; // left out above, reported there
            }

            trip.Calls.Add(new Call(
                GtfsFeed.Integer(row["stop_sequence"], "stop_times.txt stop_sequence"), stopId,
                row.Optional("arrival_time") ?? "", row.Optional("departure_time") ?? "", (row.Optional("timepoint") ?? "").Trim() == "0",
                TransitShapes.Travelled(row.Optional("shape_dist_traveled"))));
        }

        if (unknownCount > 0)
        {
            defects.Add("transit.stop-time-unknown", true, "rows of stop_times.txt name a trip or stop the feed does not define; not drawn", unknownRows, unknownCount);
        }

        // Each trip's times, then its placed calls.
        var placed = new List<PlacedTrip>();
        var leftOut = byHeadway.Values.Select(t => (t, "headway")).ToList();
        var interpolated = new List<string>();
        var interpolatedUnmarked = new List<string>();
        var longGaps = new List<string>();
        var callsDropped = new HashSet<string>(StringComparer.Ordinal);
        var callsDroppedCount = 0;
        foreach (var (id, trip) in trips)
        {
            trip.Calls.Sort((a, b) => a.Sequence.CompareTo(b.Sequence));
            var (times, kinds, why, filled) = Times(trip.Calls);
            if (why is { } reason)
            {
                defects.LeftOut(reason, id);
                leftOut.Add((trip, "times"));
                continue;
            }

            var calls = new List<(string Stop, int Time)>();
            var placedKinds = new List<char>();
            var travelled = new List<double>();
            for (var i = 0; i < trip.Calls.Count; i++)
            {
                if (stops[trip.Calls[i].Stop].Position is null)
                {
                    callsDropped.Add(trip.Calls[i].Stop);
                    callsDroppedCount++;
                    continue;
                }

                calls.Add((trip.Calls[i].Stop, times[i]));
                placedKinds.Add(kinds[i]);
                if (trip.Calls[i].Travelled is { } metres)
                {
                    travelled.Add(metres);
                }
            }

            if (calls.Count < 2)
            {
                defects.LeftOut(GtfsTransitReason.TooFewStops, id);
                continue;
            }

            // Unmarked blanks rest on the timed calls around them alone: a trip whose times then make an impossible average
            // speed (an error of the feed's timed calls) is left out rather than drawn crawling or flying (wave B, ADR-0074).
            if (filled == false && !PlausibleSpeed(calls, stops))
            {
                defects.LeftOut(GtfsTransitReason.ImplausibleSpeed, id);
                leftOut.Add((trip, "times"));
                continue;
            }

            if (filled is { } marked)
            {
                (marked ? interpolated : interpolatedUnmarked).Add(id);
            }

            if (calls.Zip(calls.Skip(1)).Any(p => p.Second.Time - p.First.Time > LongGapSeconds))
            {
                longGaps.Add(id);
            }

            var timeKinds = new string([.. placedKinds]);
            placed.Add(new PlacedTrip(id, trip, calls, TransitTrips.AllGiven(timeKinds) ? null : timeKinds, travelled.Count == calls.Count ? travelled : null));
        }

        if (callsDropped.Count > 0)
        {
            defects.Add("transit.stop-without-position", true, string.Create(CultureInfo.InvariantCulture,
                $"served stops have no usable position (nor a parent station with one): their {callsDroppedCount} calls are not drawn, the trips run straight past them"),
                [.. callsDropped.Order(StringComparer.Ordinal)]);
        }

        if (interpolated.Count > 0)
        {
            defects.Add("transit.interpolated", false,
                "trips have calls without a time that the feed marks approximate (timepoint=0): their times are interpolated by stop order", interpolated);
        }

        if (interpolatedUnmarked.Count > 0)
        {
            defects.Add("transit.interpolated-unmarked", false,
                "trips have calls without a time that the feed does not mark approximate (timepoint=0): their times are interpolated by stop order between the timed calls around them (owner's decision, ADR-0074)",
                interpolatedUnmarked);
        }

        if (longGaps.Count > 0)
        {
            defects.Add("transit.trip-long-gap", false, string.Create(CultureInfo.InvariantCulture,
                $"trips take more than {LongGapSeconds / 3600} hours from one stop to the next by the feed's own times, probably an error of the feed: drawn and listed as published"),
                longGaps);
        }

        defects.ReportLeftOut();
        var (ways, shapes, shapeDefects) = TransitShapes.Fit(archive, [.. placed.Select(p => new ShapedTrip(
            p.Id, p.Trip.Shape, [.. p.Calls.Select(c => c.Stop)], [.. p.Calls.Select(c => stops[c.Stop].Position!)], [.. p.Calls.Select(c => c.Time)], p.Travelled))]);
        return Assemble(zones[0], from, to, routes, stops, calendars, exceptions, placed, leftOut, ways, tripsRead, stopTimes, [.. defects.All, .. shapeDefects]) with
        {
            Shapes = shapes,
            Clipped = span.IsClipped ? span : null,
        };
    }

    private static GtfsTransitFeed Assemble(
        string timeZone, DateOnly from, DateOnly to, Dictionary<string, TransitRoute> routes, Dictionary<string, StopRow> stops,
        List<GtfsFeed.CalendarRow> calendars, Dictionary<string, List<(DateOnly Date, bool Added)>> exceptions,
        List<PlacedTrip> placed, List<(TripRow Trip, string Reason)> leftOut, IReadOnlyList<TransitWay?> ways, int tripsRead, int stopTimes, IReadOnlyList<GtfsTransitDefect> defects)
    {
        var routeIds = placed.Select(p => p.Trip.Route).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        var stopIds = placed.SelectMany(p => p.Calls.Select(c => c.Stop)).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        // The stops only trips that are left out serve, after the others, so that the page can say what is missing there.
        var served = stopIds.ToHashSet(StringComparer.Ordinal);
        var unserved = leftOut.SelectMany(t => t.Trip.Calls.Select(c => c.Stop)).Distinct(StringComparer.Ordinal)
            .Where(id => stops[id].Position is not null && !served.Contains(id)).Order(StringComparer.Ordinal).ToList();
        stopIds.AddRange(unserved);
        var serviceIds = placed.Select(p => p.Trip.Service).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        var routeIndex = Indexes(routeIds);
        var stopIndex = Indexes(stopIds);
        var serviceIndex = Indexes(serviceIds);

        var services = serviceIds.Select(id => new TransitService(
            [.. calendars.Where(c => c.ServiceId == id && c.Days.Any(d => d))
                .Select(c => new TimetableCalendar(Iso(c.Start), Iso(c.End), c.Days.Select((on, bit) => on ? 1 << bit : 0).Sum()))
                .OrderBy(c => c.From, StringComparer.Ordinal).ThenBy(c => c.To, StringComparer.Ordinal).ThenBy(c => c.Days)],
            Dates(exceptions, id, added: true),
            Dates(exceptions, id, added: false))).ToList();

        var trips = placed
            .Select((p, i) => (p.Id, Trip: new TransitTrip(
                routeIndex[p.Trip.Route], serviceIndex[p.Trip.Service], p.Trip.Headsign,
                [.. p.Calls.Select(c => stopIndex[c.Stop])], [.. p.Calls.Select(c => c.Time)], ways[i], p.TimeKinds)))
            .OrderBy(t => t.Trip.Route)
            .ThenBy(t => string.Join(",", t.Trip.Stops), StringComparer.Ordinal)
            .ThenBy(t => t.Trip.Times[0])
            .ThenBy(t => t.Id, StringComparer.Ordinal)
            .Select(t => t.Trip)
            .ToList();

        return new GtfsTransitFeed(
            timeZone, from, to,
            [.. routeIds.Select(id => routes[id])],
            [.. stopIds.Select(id => stops[id].Position!)],
            services, trips, tripsRead, stopTimes, defects, [], LeftOut(leftOut, routes, stopIndex, [.. unserved]));
    }

    /// <summary>
    /// The trips left out, per line and reason, with the stops they leave from: not their last one, where nobody gets on,
    /// unless no trip of the file serves it. A line whose trips have no such stop with a position is not listed.
    /// </summary>
    private static List<TransitLeftOut> LeftOut(
        List<(TripRow Trip, string Reason)> leftOut, Dictionary<string, TransitRoute> routes, Dictionary<string, int> stopIndex, HashSet<string> unserved) =>
        [.. leftOut
            .GroupBy(t => (t.Trip.Route, t.Reason))
            .OrderBy(g => g.Key.Route, StringComparer.Ordinal).ThenBy(g => g.Key.Reason, StringComparer.Ordinal)
            .Select(g => new TransitLeftOut(routes[g.Key.Route].Name, routes[g.Key.Route].Mode, g.Key.Reason, g.Count(),
                [.. g.SelectMany(t => t.Trip.Calls.OrderBy(c => c.Sequence).Where((c, i) => i < t.Trip.Calls.Count - 1 || unserved.Contains(c.Stop))).Select(c => stopIndex.GetValueOrDefault(c.Stop, -1))
                    .Where(i => i >= 0).Distinct().Order()]))
            .Where(l => l.Stops.Count > 0)];

    private static Dictionary<string, int> Indexes(List<string> ids) =>
        ids.Select((id, index) => (id, index)).ToDictionary(p => p.id, p => p.index, StringComparer.Ordinal);

    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static List<string> Dates(Dictionary<string, List<(DateOnly Date, bool Added)>> exceptions, string serviceId, bool added) =>
        [.. (exceptions.GetValueOrDefault(serviceId) ?? []).Where(e => e.Added == added).Select(e => e.Date).Distinct().Order().Select(Iso)];

    /// <summary>
    /// One time per call (departure; arrival at the last; else the other), the calls without one interpolated by stop order
    /// between the timed calls around them, and where each comes from; or why the trip is left out. Filled is null when nothing was interpolated,
    /// true when every interpolated call is marked <c>timepoint=0</c>, false when one is not.
    /// </summary>
    private static (int[] Times, char[] Kinds, GtfsTransitReason? Why, bool? Filled) Times(List<Call> calls)
    {
        var times = new int[calls.Count];
        var kinds = calls.Select(c => c.Approximate ? TransitTimeKind.Approximate : TransitTimeKind.Given).ToArray();
        var known = new bool[calls.Count];
        for (var i = 0; i < calls.Count; i++)
        {
            var (first, second) = i == calls.Count - 1 ? (calls[i].Arrival, calls[i].Departure) : (calls[i].Departure, calls[i].Arrival);
            var text = first.Trim().Length > 0 ? first : second;
            if (text.Trim().Length == 0)
            {
                continue;
            }

            if (Seconds(text) is not { } seconds)
            {
                return ([], [], GtfsTransitReason.MissingTime, null);
            }

            (times[i], known[i]) = (seconds, true);
        }

        bool? filled = null;
        for (var i = 0; i < calls.Count; i++)
        {
            if (known[i])
            {
                continue;
            }

            var before = Array.FindLastIndex(known, i, k => k);
            var after = Array.FindIndex(known, i, k => k);
            if (before < 0 || after < 0)
            {
                return ([], [], GtfsTransitReason.MissingTime, null);
            }

            kinds[i] = TransitTimeKind.Interpolated;
            var share = (double)(i - before) / (after - before);
            times[i] = times[before] + (int)Math.Round((times[after] - times[before]) * share, MidpointRounding.AwayFromZero);
            filled = (filled ?? true) && calls[i].Approximate;
        }

        for (var i = 1; i < calls.Count; i++)
        {
            if (times[i] < times[i - 1])
            {
                return ([], [], GtfsTransitReason.TimeDecreasing, null);
            }
        }

        return (times, kinds, null, filled);
    }

    /// <summary>Slowest and fastest average speed, km/h, of a trip with interpolated unmarked calls: walking pace, and
    /// faster than any city transit runs.</summary>
    internal const double MinSpeedKmh = 5, MaxSpeedKmh = 150;

    /// <summary>
    /// Whether a trip's average speed (straight lines between its placed stops, great-circle, over its first to last time)
    /// lies within <see cref="MinSpeedKmh"/>–<see cref="MaxSpeedKmh"/>.
    /// </summary>
    private static bool PlausibleSpeed(List<(string Stop, int Time)> calls, Dictionary<string, StopRow> stops)
    {
        var hours = (calls[^1].Time - calls[0].Time) / 3600.0;
        if (hours <= 0)
        {
            return false;
        }

        var km = 0.0;
        for (var i = 1; i < calls.Count; i++)
        {
            km += DistanceKm(stops[calls[i - 1].Stop].Position!, stops[calls[i].Stop].Position!);
        }

        return km / hours is >= MinSpeedKmh and <= MaxSpeedKmh;
    }

    private static double DistanceKm(TransitStop a, TransitStop b)
    {
        const double radius = 6371.0088;
        static double Rad(double degrees) => degrees * Math.PI / 180;
        var dLat = Rad(b.Latitude - a.Latitude);
        var dLon = Rad(b.Longitude - a.Longitude);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2))
                + (Math.Cos(Rad(a.Latitude)) * Math.Cos(Rad(b.Latitude)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2));
        return 2 * radius * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    private static Dictionary<string, StopRow> ReadStops(ZipArchive archive)
    {
        var raw = new Dictionary<string, (string Name, string Parent, (double Lat, double Lon)? Position, string? Platform)>(StringComparer.Ordinal);
        foreach (var row in GtfsFeed.Rows(archive, "stops.txt", isRequired: true, "stop_id"))
        {
            var position = Numbers.TryParseFinite(row.Optional("stop_lat") ?? "", out var lat)
                           && Numbers.TryParseFinite(row.Optional("stop_lon") ?? "", out var lon)
                           && lat is >= -90 and <= 90 && lon is >= -180 and <= 180 && (lat != 0 || lon != 0)
                ? (lat, lon)
                : ((double, double)?)null;
            var platform = (row.Optional("platform_code") ?? "").Trim();
            raw.TryAdd(row["stop_id"], ((row.Optional("stop_name") ?? "").Trim(), (row.Optional("parent_station") ?? "").Trim(), position, platform.Length > 0 ? platform : null));
        }

        var stops = new Dictionary<string, StopRow>(StringComparer.Ordinal);
        foreach (var (id, (name, parentId, position, platform)) in raw)
        {
            var hasParent = parentId.Length > 0 && raw.ContainsKey(parentId);
            var at = position ?? (hasParent ? raw[parentId].Position : null);
            var shown = name.Length > 0 ? name : hasParent ? raw[parentId].Name : "";
            stops[id] = new StopRow(at is { } a ? new TransitStop(shown.Length > 0 ? shown : id, Math.Round(a.Lon, 6), Math.Round(a.Lat, 6), id, platform) : null);
        }

        return stops;
    }

    private static Dictionary<string, TransitRoute> ReadRoutes(ZipArchive archive, GtfsTransitDefects defects)
    {
        var routes = new Dictionary<string, TransitRoute>(StringComparer.Ordinal);
        var unnamed = new List<string>();
        foreach (var row in GtfsFeed.Rows(archive, "routes.txt", isRequired: true, "route_id"))
        {
            var id = row["route_id"];
            var name = (row.Optional("route_short_name") ?? "").Trim();
            name = name.Length > 0 ? name : (row.Optional("route_long_name") ?? "").Trim();
            if (name.Length == 0)
            {
                unnamed.Add(id);
                name = id;
            }

            routes.TryAdd(id, new TransitRoute(name, Mode(row.Optional("route_type")), Colour(row.Optional("route_color"))));
        }

        if (unnamed.Count > 0)
        {
            defects.Add("transit.route-unnamed", false, "routes have neither a short nor a long name: shown by their route_id", unnamed);
        }

        return routes;
    }

    private sealed record StopRow(TransitStop? Position);

    private sealed record TripRow(string Route, string Service, string? Headsign, string Shape, List<Call> Calls);

    /// <summary>
    /// A trip with a time at every placed call; <c>TimeKinds</c> null when the feed gives them all, <c>Travelled</c> only when
    /// every one of them has its distance.
    /// </summary>
    private sealed record PlacedTrip(string Id, TripRow Trip, List<(string Stop, int Time)> Calls, string? TimeKinds, List<double>? Travelled);

    private sealed record Call(int Sequence, string Stop, string Arrival, string Departure, bool Approximate, double? Travelled);
}
