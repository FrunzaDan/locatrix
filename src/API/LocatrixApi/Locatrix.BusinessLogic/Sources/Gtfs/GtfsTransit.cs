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
    GtfsCalendarSpan? Clipped = null);

/// <summary>
/// Reads a static GTFS zip into the scheduled trips of a transit file (ADR-0074). Nothing is guessed:
/// <list type="bullet">
/// <item>A stop's position is its own <c>stop_lat</c>/<c>stop_lon</c>, else its parent station's; a stop without either
/// is left out and its calls are dropped from their trips (reported). Only stops some published trip calls at are kept.</item>
/// <item>A call's time is its departure (the arrival at the last stop), else the other one. A call without either is
/// interpolated linearly by stop order between the timed calls around it, whether or not the feed marks it
/// <c>timepoint=0</c> (approximate; the owner's decision for unmarked calls, ADR-0074), and reported either way; a trip
/// whose first or last call has no time is left out. Times never decrease, or the trip is left out.</item>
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
        var defects = new Defects();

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
        var tripsRead = 0;
        foreach (var row in GtfsFeed.Rows(archive, "trips.txt", isRequired: true, "route_id", "service_id", "trip_id"))
        {
            tripsRead++;
            var id = row["trip_id"];
            if (!defined.Add(id))
            {
                continue;
            }

            var reason = !routes.ContainsKey(row["route_id"]) ? Reason.UnknownRoute
                : !runs.TryGetValue(row["service_id"], out var runsAtAll) ? Reason.UnknownService
                : !runsAtAll ? Reason.NoDay
                : frequent.Contains(id) ? Reason.Frequencies
                : (Reason?)null;
            if (reason is { } why)
            {
                defects.LeftOut(why, id);
                continue;
            }

            var headsign = (row.Optional("trip_headsign") ?? "").Trim();
            trips[id] = new TripRow(row["route_id"], row["service_id"], headsign.Length > 0 ? headsign : null, (row.Optional("shape_id") ?? "").Trim(), []);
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

            if (!trips.TryGetValue(tripId, out var trip))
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
        var interpolated = new List<string>();
        var interpolatedUnmarked = new List<string>();
        var callsDropped = new HashSet<string>(StringComparer.Ordinal);
        var callsDroppedCount = 0;
        foreach (var (id, trip) in trips)
        {
            trip.Calls.Sort((a, b) => a.Sequence.CompareTo(b.Sequence));
            var (times, why, filled) = Times(trip.Calls);
            if (why is { } reason)
            {
                defects.LeftOut(reason, id);
                continue;
            }

            var calls = new List<(string Stop, int Time)>();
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
                if (trip.Calls[i].Travelled is { } metres)
                {
                    travelled.Add(metres);
                }
            }

            if (calls.Count < 2)
            {
                defects.LeftOut(Reason.TooFewStops, id);
                continue;
            }

            // Unmarked blanks rest on the timed calls around them alone: a trip whose times then make an impossible average
            // speed (an error of the feed's timed calls) is left out rather than drawn crawling or flying (wave B, ADR-0074).
            if (filled == false && !PlausibleSpeed(calls, stops))
            {
                defects.LeftOut(Reason.ImplausibleSpeed, id);
                continue;
            }

            if (filled is { } marked)
            {
                (marked ? interpolated : interpolatedUnmarked).Add(id);
            }

            placed.Add(new PlacedTrip(id, trip, calls, travelled.Count == calls.Count ? travelled : null));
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

        defects.ReportLeftOut();
        var (ways, shapes, shapeDefects) = TransitShapes.Fit(archive, [.. placed.Select(p => new ShapedTrip(
            p.Id, p.Trip.Shape, [.. p.Calls.Select(c => c.Stop)], [.. p.Calls.Select(c => stops[c.Stop].Position!)], [.. p.Calls.Select(c => c.Time)], p.Travelled))]);
        return Assemble(zones[0], from, to, routes, stops, calendars, exceptions, placed, ways, tripsRead, stopTimes, [.. defects.All, .. shapeDefects]) with
        {
            Shapes = shapes,
            Clipped = span.IsClipped ? span : null,
        };
    }

    private static GtfsTransitFeed Assemble(
        string timeZone, DateOnly from, DateOnly to, Dictionary<string, TransitRoute> routes, Dictionary<string, StopRow> stops,
        List<GtfsFeed.CalendarRow> calendars, Dictionary<string, List<(DateOnly Date, bool Added)>> exceptions,
        List<PlacedTrip> placed, IReadOnlyList<TransitWay?> ways, int tripsRead, int stopTimes, IReadOnlyList<GtfsTransitDefect> defects)
    {
        var routeIds = placed.Select(p => p.Trip.Route).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        var stopIds = placed.SelectMany(p => p.Calls.Select(c => c.Stop)).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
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
                [.. p.Calls.Select(c => stopIndex[c.Stop])], [.. p.Calls.Select(c => c.Time)], ways[i])))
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
            services, trips, tripsRead, stopTimes, defects, []);
    }

    private static Dictionary<string, int> Indexes(List<string> ids) =>
        ids.Select((id, index) => (id, index)).ToDictionary(p => p.id, p => p.index, StringComparer.Ordinal);

    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static List<string> Dates(Dictionary<string, List<(DateOnly Date, bool Added)>> exceptions, string serviceId, bool added) =>
        [.. (exceptions.GetValueOrDefault(serviceId) ?? []).Where(e => e.Added == added).Select(e => e.Date).Distinct().Order().Select(Iso)];

    /// <summary>
    /// One time per call (departure; arrival at the last; else the other), the calls without one interpolated by stop order
    /// between the timed calls around them; or why the trip is left out. Filled is null when nothing was interpolated,
    /// true when every interpolated call is marked <c>timepoint=0</c>, false when one is not.
    /// </summary>
    private static (int[] Times, Reason? Why, bool? Filled) Times(List<Call> calls)
    {
        var times = new int[calls.Count];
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
                return ([], Reason.MissingTime, null);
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
                return ([], Reason.MissingTime, null);
            }

            var share = (double)(i - before) / (after - before);
            times[i] = times[before] + (int)Math.Round((times[after] - times[before]) * share, MidpointRounding.AwayFromZero);
            filled = (filled ?? true) && calls[i].Approximate;
        }

        for (var i = 1; i < calls.Count; i++)
        {
            if (times[i] < times[i - 1])
            {
                return ([], Reason.TimeDecreasing, null);
            }
        }

        return (times, null, filled);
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
        var raw = new Dictionary<string, (string Name, string Parent, (double Lat, double Lon)? Position)>(StringComparer.Ordinal);
        foreach (var row in GtfsFeed.Rows(archive, "stops.txt", isRequired: true, "stop_id"))
        {
            var position = Numbers.TryParseFinite(row.Optional("stop_lat") ?? "", out var lat)
                           && Numbers.TryParseFinite(row.Optional("stop_lon") ?? "", out var lon)
                           && lat is >= -90 and <= 90 && lon is >= -180 and <= 180 && (lat != 0 || lon != 0)
                ? (lat, lon)
                : ((double, double)?)null;
            raw.TryAdd(row["stop_id"], ((row.Optional("stop_name") ?? "").Trim(), (row.Optional("parent_station") ?? "").Trim(), position));
        }

        var stops = new Dictionary<string, StopRow>(StringComparer.Ordinal);
        foreach (var (id, (name, parentId, position)) in raw)
        {
            var hasParent = parentId.Length > 0 && raw.ContainsKey(parentId);
            var at = position ?? (hasParent ? raw[parentId].Position : null);
            var shown = name.Length > 0 ? name : hasParent ? raw[parentId].Name : "";
            stops[id] = new StopRow(at is { } a ? new TransitStop(shown.Length > 0 ? shown : id, Math.Round(a.Lon, 6), Math.Round(a.Lat, 6)) : null);
        }

        return stops;
    }

    private static Dictionary<string, TransitRoute> ReadRoutes(ZipArchive archive, Defects defects)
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

    /// <summary>A trip with a time at every placed call; <c>Travelled</c> only when every one of them has its distance.</summary>
    private sealed record PlacedTrip(string Id, TripRow Trip, List<(string Stop, int Time)> Calls, List<double>? Travelled);

    private sealed record Call(int Sequence, string Stop, string Arrival, string Departure, bool Approximate, double? Travelled);

    private enum Reason
    {
        UnknownRoute,
        UnknownService,
        NoDay,
        Frequencies,
        MissingTime,
        TimeDecreasing,
        TooFewStops,
        ImplausibleSpeed,
    }

    /// <summary>The defects of one feed, in a fixed order.</summary>
    private sealed class Defects
    {
        private readonly List<GtfsTransitDefect> _all = [];
        private readonly Dictionary<Reason, List<string>> _leftOut = [];

        public IReadOnlyList<GtfsTransitDefect> All => _all;

        public void Add(string code, bool isWarning, string what, List<string> items, int? count = null) =>
            _all.Add(new GtfsTransitDefect(code, isWarning, what, count ?? items.Count, [.. items.Take(ExampleCount)]));

        public void LeftOut(Reason reason, string tripId)
        {
            if (!_leftOut.TryGetValue(reason, out var list))
            {
                _leftOut[reason] = list = [];
            }

            list.Add(tripId);
        }

        public void ReportLeftOut()
        {
            foreach (var (reason, trips) in _leftOut.OrderBy(p => p.Key))
            {
                var (code, warning, what) = reason switch
                {
                    Reason.UnknownRoute => ("transit.trip-unknown-route", true, "trips name a route_id routes.txt does not define; not drawn"),
                    Reason.UnknownService => ("transit.trip-unknown-service", true, "trips name a service_id neither calendar.txt nor calendar_dates.txt defines; not drawn"),
                    Reason.NoDay => ("transit.trip-no-day", false, "trips run on no date of the calendar; not drawn"),
                    Reason.Frequencies => ("transit.trip-frequencies", true,
                        "trips are frequency-based (frequencies.txt: they repeat at a headway, with no timetable of their own); not drawn"),
                    Reason.MissingTime => ("transit.trip-missing-time", true,
                        "trips have an unreadable time, or no time at their first or last call; not drawn"),
                    Reason.ImplausibleSpeed => ("transit.trip-implausible-speed", true, string.Create(CultureInfo.InvariantCulture,
                        $"trips whose blank times were interpolated between timed calls that give an impossible average speed (under {MinSpeedKmh} or over {MaxSpeedKmh} km/h, straight lines between stops): the feed's timed calls are wrong; not drawn")),
                    Reason.TimeDecreasing => ("transit.trip-time-decreasing", true, "trips have times that go back from one stop to the next; not drawn"),
                    _ => ("transit.trip-too-few-stops", true, "trips call at fewer than two stops with a position; not drawn"),
                };
                Add(code, warning, what, trips);
            }
        }
    }
}
