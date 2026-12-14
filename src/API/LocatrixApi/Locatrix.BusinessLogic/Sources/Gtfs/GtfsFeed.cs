using System.Globalization;
using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>
/// A stop point of a feed as counted (ADR-0054): a parent station stands for its platforms, so a metro station with two
/// platforms is one stop; a stop without a parent is its own. <see cref="DeparturesPerWeekday"/> is the average number of
/// trips leaving it on a Monday–Friday of the feed's calendar; <see cref="Routes"/> are the ids of the routes whose
/// trips call there on at least one day.
/// </summary>
/// <param name="Agencies">
/// The names of the agencies (<c>agency.txt</c>) whose routes call there, in name order: a route's <c>agency_id</c>, or
/// the feed's one agency; empty when the feed names none.
/// </param>
public sealed record GtfsStopService(
    string Key, string Name, double Latitude, double Longitude, double DeparturesPerWeekday, IReadOnlySet<string> Routes, IReadOnlyList<string>? Agencies = null);

/// <summary>
/// One static GTFS feed read for counting: its calendar (first and last date of <c>calendar.txt</c> and
/// <c>calendar_dates.txt</c>), the number of Monday–Friday dates in it, the served stops, and what was left out, for the
/// build report.
/// </summary>
/// <param name="TripsWithoutService">Trips whose <c>service_id</c> neither calendar file defines: not counted.</param>
/// <param name="TripsNoDay">Trips whose service runs on no date of the calendar: not counted.</param>
/// <param name="StopTimesUnknown">Rows of <c>stop_times.txt</c> naming a trip or stop the feed does not define: not counted.</param>
/// <param name="StopsWithoutPosition">Served stops without usable coordinates: not placed, not counted.</param>
/// <param name="Clipped">The feed's whole calendar when it is over ten years and only a window of it was read (<see cref="GtfsCalendarSpan"/>); else null.</param>
public sealed record GtfsFeedService(
    DateOnly From,
    DateOnly To,
    int Weekdays,
    IReadOnlyList<GtfsStopService> Stops,
    int RoutesRead,
    int TripsRead,
    int TripsCounted,
    int TripsWithoutService,
    int TripsNoDay,
    int StopTimesRead,
    int StopTimesUnknown,
    IReadOnlyList<string> StopsWithoutPosition,
    GtfsCalendarSpan? Clipped = null);

/// <summary>
/// The dates of a feed's calendar that are read (<see cref="From"/>–<see cref="To"/>) and the feed's whole calendar, the
/// earliest to the latest date of <c>calendar.txt</c> and <c>calendar_dates.txt</c> (<see cref="FeedFrom"/>–<see cref="FeedTo"/>).
/// They are the same unless the calendar is over <see cref="GtfsFeed.MaxCalendarYears"/> years (Ploiești's runs to
/// 2080): then the window starts at the build date (the feed's start when that is later) and ends where the dated
/// service with the most trips ends (<see cref="MainService"/>, <see cref="MainTrips"/>), among those that end within ten
/// years of the start (open-ended services repeat the same weeks); one year after the start when every service is
/// open-ended (<see cref="AllOpenEnded"/>).
/// </summary>
public sealed record GtfsCalendarSpan(DateOnly From, DateOnly To, DateOnly FeedFrom, DateOnly FeedTo, string? MainService = null, int MainTrips = 0)
{
    /// <summary>The issue code of a clipped calendar (information: the rule is the owner's, plan 2026-12-14 question 9).</summary>
    public const string IssueCode = "gtfs.calendar-clipped";

    /// <summary>Whether only part of the feed's calendar is read.</summary>
    public bool IsClipped => From != FeedFrom || To != FeedTo;

    /// <summary>A clipped calendar whose every service runs past ten years: read for one year.</summary>
    public bool AllOpenEnded => IsClipped && MainService is null;

    /// <summary>Why the window ends where it does, as the message and the feed's note say it.</summary>
    public string Why => AllOpenEnded
        ? string.Create(CultureInfo.InvariantCulture, $"one year, as every service runs past {GtfsFeed.MaxCalendarYears} years")
        : string.Create(CultureInfo.InvariantCulture,
            $"to the end of the dated service with the most trips among those that end within {GtfsFeed.MaxCalendarYears} years ({MainService}, {MainTrips:N0} trips), as the open-ended ones repeat the same weeks");

    /// <summary>The build-report message of a clipped calendar, naming the feed.</summary>
    public string Message(string feed) => string.Create(CultureInfo.InvariantCulture,
        $"{feed}: the feed's calendar runs from {FeedFrom:yyyy-MM-dd} to {FeedTo:yyyy-MM-dd}, over {GtfsFeed.MaxCalendarYears} years; it is averaged from {From:yyyy-MM-dd} (the build date, or the feed's start if later) to {To:yyyy-MM-dd}: {Why}. Trips that run only outside them are left out.");
}

/// <summary>
/// Reads a static GTFS zip (https://gtfs.org/documentation/schedule/reference/) in one pass per file: <c>stops</c>,
/// <c>routes</c>, <c>trips</c>, <c>calendar</c> and <c>calendar_dates</c> are held (small), <c>stop_times</c> is streamed.
/// Columns are found by their header names; a missing required file or column makes the feed unusable
/// (<see cref="InvalidDataException"/>).
/// </summary>
public static class GtfsFeed
{
    /// <summary>The longest calendar read whole (a longer one is read for this many years, <see cref="Span"/>).</summary>
    public const int MaxCalendarYears = 10;

    /// <summary>
    /// The served stops of a feed with their average weekday departures. The calendar is the span from the earliest to the
    /// latest date of <c>calendar.txt</c> and <c>calendar_dates.txt</c>, at most its first ten years from
    /// <paramref name="buildDate"/> (<see cref="Span"/>). A trip's weekday share is the number of
    /// Monday–Friday dates of that span on which its service runs (the weekday flags between <c>start_date</c> and
    /// <c>end_date</c>, then <c>calendar_dates</c>: type 1 adds a date, type 2 removes it) divided by the number of
    /// Monday–Friday dates of the span. A stop's departures per weekday is the sum of the shares of the trips that leave
    /// it: every call of a trip except its last one (by <c>stop_sequence</c>), and not where <c>pickup_type</c> is 1
    /// (no pick-up).
    /// </summary>
    public static GtfsFeedService Read(Stream zip, DateOnly buildDate)
    {
        ArgumentNullException.ThrowIfNull(zip);
        using var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);

        var stops = ReadStops(archive);
        var agencies = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var row in Rows(archive, "agency.txt", isRequired: false))
        {
            if ((row.Optional("agency_name") ?? "").Trim() is { Length: > 0 } agencyName)
            {
                agencies.TryAdd((row.Optional("agency_id") ?? "").Trim(), agencyName);
            }
        }

        var routes = new HashSet<string>(StringComparer.Ordinal);
        var agencyOf = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var row in Rows(archive, "routes.txt", isRequired: true, "route_id"))
        {
            routes.Add(row["route_id"]);
            var agencyId = (row.Optional("agency_id") ?? "").Trim();
            var agency = agencies.TryGetValue(agencyId, out var named) ? named : agencies.Count == 1 ? agencies.Values.First() : null;
            if (agency is not null)
            {
                agencyOf.TryAdd(row["route_id"], agency);
            }
        }

        var calendars = ReadCalendar(archive);
        var exceptions = ReadCalendarDates(archive);
        if (calendars.Count == 0 && exceptions.Count == 0)
        {
            throw new InvalidDataException("The feed has neither calendar.txt nor calendar_dates.txt rows: no service day is known.");
        }

        var span = Span(calendars, exceptions, buildDate, () => TripsPerService(archive));
        var (from, to) = (span.From, span.To);
        var weekdays = Dates(from, to).Where(IsWeekday).ToList();
        var services = new Dictionary<string, (double Share, bool RunsAtAll)>(StringComparer.Ordinal);
        foreach (var serviceId in calendars.Select(c => c.ServiceId).Concat(exceptions.Keys).Distinct(StringComparer.Ordinal))
        {
            var days = ServiceDates(serviceId, calendars, exceptions, from, to);
            var onWeekdays = days.Count(IsWeekday);
            services[serviceId] = (weekdays.Count == 0 ? 0 : (double)onWeekdays / weekdays.Count, days.Count > 0);
        }

        // Trips that run: their route and weekday share.
        var trips = new Dictionary<string, (string Route, double Share)>(StringComparer.Ordinal);
        var tripIds = new HashSet<string>(StringComparer.Ordinal);
        int tripsRead = 0, withoutService = 0, noDay = 0;
        foreach (var row in Rows(archive, "trips.txt", isRequired: true, "route_id", "service_id", "trip_id"))
        {
            tripsRead++;
            tripIds.Add(row["trip_id"]);
            if (!services.TryGetValue(row["service_id"], out var service))
            {
                withoutService++;
                continue;
            }

            if (!service.RunsAtAll)
            {
                noDay++;
                continue;
            }

            trips[row["trip_id"]] = (row["route_id"], service.Share);
        }

        // stop_times, streamed: every call adds its trip's share; the last call of each trip (highest stop_sequence) is
        // taken back at the end, as nothing departs there.
        var departures = new Dictionary<string, double>(StringComparer.Ordinal);
        var served = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var last = new Dictionary<string, (int Sequence, string Stop, bool Counted)>(StringComparer.Ordinal);
        int stopTimes = 0, unknown = 0;
        foreach (var row in Rows(archive, "stop_times.txt", isRequired: true, "trip_id", "stop_id", "stop_sequence"))
        {
            stopTimes++;
            var tripId = row["trip_id"];
            if (!stops.TryGetValue(row["stop_id"], out var stop))
            {
                unknown++;
                continue;
            }

            if (!trips.TryGetValue(tripId, out var trip))
            {
                // A trip left out above (no service, no day) is reported there; one trips.txt does not define is unknown.
                unknown += tripIds.Contains(tripId) ? 0 : 1;
                continue;
            }

            var key = stop.Key;
            if (!served.TryGetValue(key, out var routesHere))
            {
                served[key] = routesHere = new HashSet<string>(StringComparer.Ordinal);
            }

            routesHere.Add(trip.Route);
            var counted = row.Optional("pickup_type") != "1";
            if (counted)
            {
                departures[key] = departures.GetValueOrDefault(key) + trip.Share;
            }

            var sequence = Integer(row["stop_sequence"], "stop_times.txt stop_sequence");
            if (!last.TryGetValue(tripId, out var end) || sequence > end.Sequence)
            {
                last[tripId] = (sequence, key, counted);
            }
        }

        foreach (var (tripId, end) in last)
        {
            if (end.Counted)
            {
                departures[end.Stop] -= trips[tripId].Share;
            }
        }

        var points = new Dictionary<string, (string Name, double Latitude, double Longitude)?>(StringComparer.Ordinal);
        foreach (var stop in stops.Values)
        {
            points.TryAdd(stop.Key, stop.Point);
        }

        var result = new List<GtfsStopService>();
        var withoutPosition = new List<string>();
        foreach (var (key, routesHere) in served.OrderBy(s => s.Key, StringComparer.Ordinal))
        {
            var point = points[key];
            if (point is null)
            {
                withoutPosition.Add(key);
                continue;
            }

            // Sums of shares: clear float noise (a stop only ever the last call ends at 0, not -1e-17).
            var value = Math.Max(0, Math.Round(departures.GetValueOrDefault(key), 9, MidpointRounding.AwayFromZero));
            var operators = routesHere.Select(r => agencyOf.GetValueOrDefault(r)).OfType<string>().Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
            result.Add(new GtfsStopService(key, point.Value.Name, point.Value.Latitude, point.Value.Longitude, value, routesHere, operators));
        }

        return new GtfsFeedService(
            from, to, weekdays.Count, result, routes.Count, tripsRead, trips.Count, withoutService, noDay, stopTimes, unknown, withoutPosition,
            span.IsClipped ? span : null);
    }

    /// <summary>One feed's stop as read: the key it is counted under (its parent station, if any) and its position.</summary>
    private sealed record StopRow(string Key, (string Name, double Latitude, double Longitude)? Point);

    /// <summary>
    /// <c>stops.txt</c>: every stop id with the key it is counted under (its <c>parent_station</c> when given and defined,
    /// else itself) and the position of that key (the parent's when it has one).
    /// </summary>
    private static Dictionary<string, StopRow> ReadStops(ZipArchive archive)
    {
        var raw = new Dictionary<string, (string Name, string Parent, (double, double)? Position)>(StringComparer.Ordinal);
        foreach (var row in Rows(archive, "stops.txt", isRequired: true, "stop_id"))
        {
            var position = Numbers.TryParseFinite(row.Optional("stop_lat") ?? "", out var lat)
                           && Numbers.TryParseFinite(row.Optional("stop_lon") ?? "", out var lon)
                           && lat is >= -90 and <= 90 && lon is >= -180 and <= 180 && (lat != 0 || lon != 0)
                ? (lat, lon)
                : ((double, double)?)null;
            raw.TryAdd(row["stop_id"], ((row.Optional("stop_name") ?? "").Trim(), (row.Optional("parent_station") ?? "").Trim(), position));
        }

        var stops = new Dictionary<string, StopRow>(StringComparer.Ordinal);
        foreach (var (id, (name, parent, position)) in raw)
        {
            var key = parent.Length > 0 && raw.ContainsKey(parent) ? parent : id;
            var (keyName, _, keyPosition) = raw[key];
            var at = keyPosition ?? position;
            stops[id] = new StopRow(key, at is { } p ? (keyName.Length > 0 ? keyName : name, p.Item1, p.Item2) : null);
        }

        return stops;
    }

    internal sealed record CalendarRow(string ServiceId, bool[] Days, DateOnly Start, DateOnly End);

    internal static List<CalendarRow> ReadCalendar(ZipArchive archive)
    {
        string[] days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
        var rows = new List<CalendarRow>();
        foreach (var row in Rows(archive, "calendar.txt", isRequired: false, ["service_id", .. days, "start_date", "end_date"]))
        {
            rows.Add(new CalendarRow(
                row["service_id"], [.. days.Select(d => row[d].Trim() == "1")], Date(row["start_date"]), Date(row["end_date"])));
        }

        return rows;
    }

    /// <summary><c>calendar_dates.txt</c> by service: dates added (type 1) and removed (type 2).</summary>
    internal static Dictionary<string, List<(DateOnly Date, bool Added)>> ReadCalendarDates(ZipArchive archive)
    {
        var byService = new Dictionary<string, List<(DateOnly, bool)>>(StringComparer.Ordinal);
        foreach (var row in Rows(archive, "calendar_dates.txt", isRequired: false, "service_id", "date", "exception_type"))
        {
            var type = row["exception_type"].Trim();
            if (type is not ("1" or "2"))
            {
                throw new InvalidDataException($"calendar_dates.txt: exception_type '{type}' is neither 1 (added) nor 2 (removed).");
            }

            if (!byService.TryGetValue(row["service_id"], out var list))
            {
                byService[row["service_id"]] = list = [];
            }

            list.Add((Date(row["date"]), type == "1"));
        }

        return byService;
    }

    /// <summary>
    /// The dates of the calendar to read: the earliest to the latest date of both calendar files, or, when they are more
    /// than ten years apart (366 × 10 days), a window from <paramref name="buildDate"/> (from the feed's first date when that
    /// is later; from its last date when the build is after it, so an expired feed stays expired). It ends where the service
    /// with the most trips (<paramref name="tripsPerService"/>, read only then) ends, among the services whose end (last
    /// <c>end_date</c> or added date) is on or after the start and before ten years from it (a tie: the later end); one year
    /// after the start when there is none; at the feed's last date at most.
    /// </summary>
    internal static GtfsCalendarSpan Span(
        IReadOnlyList<CalendarRow> calendars, IReadOnlyDictionary<string, List<(DateOnly Date, bool Added)>> exceptions, DateOnly buildDate,
        Func<IReadOnlyDictionary<string, int>> tripsPerService)
    {
        ArgumentNullException.ThrowIfNull(calendars);
        ArgumentNullException.ThrowIfNull(exceptions);
        ArgumentNullException.ThrowIfNull(tripsPerService);
        var dates = calendars.SelectMany(c => new[] { c.Start, c.End }).Concat(exceptions.Values.SelectMany(l => l.Select(e => e.Date))).ToList();
        var (from, to) = (dates.Min(), dates.Max());
        if (to.DayNumber - from.DayNumber <= 366 * MaxCalendarYears)
        {
            return new GtfsCalendarSpan(from, to, from, to);
        }

        var start = buildDate < from ? from : buildDate > to ? to : buildDate;
        var limit = start.AddYears(MaxCalendarYears);
        var trips = tripsPerService();
        var main = calendars.Select(c => (c.ServiceId, Date: c.End))
            .Concat(exceptions.SelectMany(e => e.Value.Where(x => x.Added).Select(x => (ServiceId: e.Key, x.Date))))
            .GroupBy(e => e.ServiceId, StringComparer.Ordinal)
            .Select(g => (Service: g.Key, End: g.Max(e => e.Date), Trips: trips.GetValueOrDefault(g.Key)))
            .Where(s => s.End >= start && s.End < limit)
            .OrderByDescending(s => s.Trips).ThenByDescending(s => s.End).ThenBy(s => s.Service, StringComparer.Ordinal)
            .Select(s => ((string Service, DateOnly End, int Trips)?)s)
            .FirstOrDefault();
        var end = main?.End ?? start.AddYears(1).AddDays(-1);
        return new GtfsCalendarSpan(start, end < to ? end : to, from, to, main?.Service, main?.Trips ?? 0);
    }

    /// <summary>The rows of <c>trips.txt</c> per <c>service_id</c> (for <see cref="Span"/>).</summary>
    internal static Dictionary<string, int> TripsPerService(ZipArchive archive) =>
        Rows(archive, "trips.txt", isRequired: true, "service_id").GroupBy(r => r["service_id"], StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);

    internal static HashSet<DateOnly> ServiceDates(
        string serviceId, List<CalendarRow> calendars, Dictionary<string, List<(DateOnly Date, bool Added)>> exceptions, DateOnly from, DateOnly to)
    {
        var dates = new HashSet<DateOnly>();
        foreach (var calendar in calendars.Where(c => c.ServiceId == serviceId))
        {
            foreach (var date in Dates(calendar.Start, calendar.End))
            {
                if (calendar.Days[((int)date.DayOfWeek + 6) % 7])
                {
                    dates.Add(date);
                }
            }
        }

        foreach (var (date, added) in exceptions.GetValueOrDefault(serviceId) ?? [])
        {
            if (added)
            {
                dates.Add(date);
            }
            else
            {
                dates.Remove(date);
            }
        }

        dates.RemoveWhere(d => d < from || d > to);
        return dates;
    }

    private static IEnumerable<DateOnly> Dates(DateOnly from, DateOnly to)
    {
        for (var date = from; date <= to; date = date.AddDays(1))
        {
            yield return date;
        }
    }

    private static bool IsWeekday(DateOnly date) => date.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday);

    /// <summary>A GTFS date, <c>YYYYMMDD</c>.</summary>
    public static DateOnly Date(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        return DateOnly.TryParseExact(text.Trim(), "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : throw new InvalidDataException($"'{text}' is not a GTFS date (YYYYMMDD).");
    }

    internal static int Integer(string text, string what) =>
        int.TryParse(text.Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out var value)
            ? value
            : throw new InvalidDataException($"{what} '{text}' is not a whole number.");

    /// <summary>One record of a GTFS file, its fields found by header name.</summary>
    public readonly struct GtfsRow(Dictionary<string, int> columns, string[] fields, string file)
    {
        /// <summary>A required column's value (an empty string when the record is short).</summary>
        public string this[string column] => Optional(column) ?? throw new InvalidDataException($"{file} has no column '{column}'.");

        /// <summary>An optional column's value; null when the file has no such column.</summary>
        public string? Optional(string column) =>
            columns.TryGetValue(column, out var index) ? (index < fields.Length ? fields[index] : "") : null;
    }

    /// <summary>
    /// The records of one file of the zip, streamed, after checking its header names <paramref name="required"/>
    /// columns. A file that is not in the zip gives no records, or fails when <paramref name="isRequired"/>.
    /// Blank lines are skipped; a UTF-8 byte-order mark is dropped.
    /// </summary>
    public static IEnumerable<GtfsRow> Rows(ZipArchive archive, string name, bool isRequired, params string[] required)
    {
        ArgumentNullException.ThrowIfNull(archive);
        var entry = archive.Entries.FirstOrDefault(e => string.Equals(e.FullName, name, StringComparison.OrdinalIgnoreCase))
                    ?? archive.Entries.FirstOrDefault(e => string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase));
        if (entry is null)
        {
            if (isRequired)
            {
                throw new InvalidDataException($"The feed has no {name}.");
            }

            yield break;
        }

        using var stream = entry.Open();
        using var reader = new StreamReader(stream, new UTF8Encoding(false), detectEncodingFromByteOrderMarks: true, 1 << 16);
        Dictionary<string, int>? columns = null;
        foreach (var record in CsvReader.Stream(reader, ','))
        {
            if (columns is null)
            {
                columns = new Dictionary<string, int>(StringComparer.Ordinal);
                for (var i = 0; i < record.Fields.Length; i++)
                {
                    columns.TryAdd(record.Fields[i].Trim().TrimStart('﻿'), i);
                }

                var missing = required.Where(c => !columns.ContainsKey(c)).ToList();
                if (missing.Count > 0)
                {
                    throw new InvalidDataException($"{name} has no column {string.Join(", ", missing)}.");
                }

                continue;
            }

            if (record.Fields.Length == 1 && record.Fields[0].Length == 0)
            {
                continue;
            }

            yield return new GtfsRow(columns, record.Fields, name);
        }
    }
}
