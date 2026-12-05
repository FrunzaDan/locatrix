using System.Globalization;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Timetables;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Timetables;

/// <summary>A country's timetables as read: the file without version and credits, and the sources it comes from.</summary>
public sealed record TimetableRead(TimetableArtifact Artifact, IReadOnlyList<string> SourceIds);

/// <summary>A country's published passenger timetables (ADR-0051).</summary>
public interface ITimetableSource
{
    string CountryCode { get; }

    /// <summary>Reads the timetables; what is left out goes to <paramref name="issues"/>. Throws when nothing can be read.</summary>
    Task<TimetableRead> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct);
}

/// <summary>
/// Romania's railway timetables (ADR-0051): the operators' files Informatică Feroviară publishes on data.gov.ro and the
/// station positions of the GTFS exporter, read by the same <see cref="RailStations.LoadAsync"/> as the
/// <c>rail-stations</c> overlay and the per-UAT dataset (the same raw cache), each station placed in its UAT with the
/// same <see cref="UatPlacing"/>. The trains left out are the ones those leave out: replacement buses ("Auto…") and
/// trains without a usable calendar; and trains whose stops lack a time.
/// </summary>
public sealed class RailTimetableSource(UatPlacing placing) : ITimetableSource
{
    /// <summary>The timetables' times are Romanian local time (the railway's own, as the stations show them).</summary>
    public const string TimeZone = "Europe/Bucharest";

    private const int ListLimit = 40;

    public string CountryCode => SirutaRegister.CountryCode;

    public async Task<TimetableRead> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var network = await RailStations.LoadAsync(raw, issues, ct);
        var locator = await placing.LocatorAsync(geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var artifact = ToArtifact(network, CountryCode, TimeZone,
            (lon, lat) => locator.Find(factory.CreatePoint(new Coordinate(lon, lat)))?.Id, issues);
        return new TimetableRead(artifact, network.SourceIds);
    }

    /// <summary>
    /// The file's content from the network read: every train counted by <see cref="RailStations.Aggregate"/>'s rules with
    /// a time at each stop, its stations with their positions and UAT (<paramref name="placeOf"/>: longitude, latitude →
    /// place id or null). Public for tests.
    /// </summary>
    public static TimetableArtifact ToArtifact(
        RailNetwork network, string countryCode, string timeZone, Func<double, double, string?> placeOf, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(network);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(issues);
        var timetables = network.Timetables ?? throw new InvalidDataException("The rail network was read without its timetables.");
        var known = network.Stations.ToDictionary(s => s.Code, StringComparer.Ordinal);
        var suspect = (network.Suspect ?? []).SelectMany(s => (string[])[s.From.Code, s.To.Code]).ToHashSet(StringComparer.Ordinal);
        var operators = new List<TimetableOperator>();
        var trains = new List<TimetableTrain>();
        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        List<string> buses = [], unusable = [], untimed = [], twice = [], holidayBit = [];
        foreach (var (op, sourceId, url, timetable) in timetables)
        {
            var count = 0;
            foreach (var train in timetable.Trains)
            {
                var label = $"{train.Category} {train.Number} ({op})";
                if (train.IsReplacementBus)
                {
                    buses.Add(label);
                    continue;
                }

                if (train.Calendars.Count == 0 || train.Calendars.Any(c => !c.Runs) || !RunsAtAll(train, timetable))
                {
                    unusable.Add(label);
                    continue;
                }

                var stops = train.Stops ?? train.Calls;
                if (!Timed(stops))
                {
                    untimed.Add(label);
                    continue;
                }

                if (train.CallsTwiceAtAStation)
                {
                    twice.Add(label);
                }

                if (train.Calendars.Any(c => c.HolidayBitMatters))
                {
                    holidayBit.Add(label);
                }

                foreach (var stop in stops)
                {
                    names.TryAdd(stop.Code, RailStations.DisplayName(stop.Name));
                }

                trains.Add(new TimetableTrain(
                    op, train.Number, train.Category,
                    [.. train.Calendars.Select(c => new TimetableCalendar(Date(c.From), Date(c.To), c.Days))],
                    [.. stops.Select((s, i) => new TimetableStop(s.Code, i == 0 ? null : s.Arrival, i == stops.Count - 1 ? null : s.Departure))]));
                count++;
            }

            operators.Add(new TimetableOperator(op, sourceId, url, count));
        }

        var stations = names.Keys.Order(StringComparer.Ordinal).Select(code =>
        {
            var service = known.GetValueOrDefault(code);
            var point = service?.Point;
            return new TimetableStation(
                code, service?.Name ?? names[code],
                point is null ? null : placeOf(point.Longitude, point.Latitude),
                point is null ? null : Math.Round(point.Longitude, 5),
                point is null ? null : Math.Round(point.Latitude, 5),
                suspect.Contains(code) ? true : null);
        }).ToList();
        Report(issues, trains, operators, stations, buses, unusable, untimed, twice, holidayBit);
        return new TimetableArtifact(
            TimetableArtifact.CurrentSchemaVersion, "", countryCode, network.Period, Date(network.ValidFrom), Date(network.ValidTo),
            timeZone, operators, stations,
            [.. trains.OrderBy(t => t.Operator, StringComparer.Ordinal).ThenBy(t => t.Number, StringComparer.Ordinal)]);
    }

    /// <summary>A departure at every stop but the last and an arrival at every stop but the first, never going back.</summary>
    public static bool Timed(IReadOnlyList<RailCall> stops)
    {
        ArgumentNullException.ThrowIfNull(stops);
        if (stops.Count < 2)
        {
            return false;
        }

        var previous = int.MinValue;
        for (var i = 0; i < stops.Count; i++)
        {
            var times = (i == 0 ? [] : new[] { stops[i].Arrival }).Concat(i == stops.Count - 1 ? [] : [stops[i].Departure]);
            foreach (var time in times)
            {
                if (time is not { } t || t < previous)
                {
                    return false;
                }

                previous = t;
            }
        }

        return true;
    }

    private static bool RunsAtAll(RailTrain train, RailTimetableFile timetable)
    {
        for (var d = timetable.ValidFrom; d <= timetable.ValidTo; d = d.AddDays(1))
        {
            if (train.RunsOn(d))
            {
                return true;
            }
        }

        return false;
    }

    private static string Date(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static void Report(
        IssueLog issues, List<TimetableTrain> trains, List<TimetableOperator> operators, List<TimetableStation> stations,
        List<string> buses, List<string> unusable, List<string> untimed, List<string> twice, List<string> holidayBit)
    {
        static string N(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
        static string List(IEnumerable<string> items)
        {
            var all = items.ToList();
            return string.Join("; ", all.Take(ListLimit)) + (all.Count > ListLimit ? $"; … ({N(all.Count - ListLimit)} more)" : "");
        }

        var stops = trains.Sum(t => t.Stops.Count);
        issues.Info("timetables.trains",
            $"{N(trains.Count)} trains with {N(stops)} passenger stops published from the timetables of {N(operators.Count)} operators ({string.Join(", ", operators.Select(o => $"{o.Name}: {N(o.Trains)}"))}).",
            RailStations.OrganisationUrl);
        if (buses.Count > 0)
        {
            issues.Info("timetables.replacement-bus",
                $"{N(buses.Count)} services numbered \"Auto…\" are road vehicles replacing trains and are not published as trains: {List(buses)}.",
                RailStations.OrganisationUrl);
        }

        if (unusable.Count > 0)
        {
            issues.Info("timetables.no-calendar",
                $"{N(unusable.Count)} trains without a usable calendar (none, an undocumented entry type, or no running day) are not published: {List(unusable)}.",
                RailStations.OrganisationUrl);
        }

        if (untimed.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{N(untimed.Count)} trains lack a departure or arrival time at a stop, or their times go back; not published: {List(untimed)}.",
                RailStations.OrganisationUrl);
        }

        if (twice.Count > 0)
        {
            issues.Info("timetables.calls-twice",
                $"{N(twice.Count)} trains call twice at the same station (they turn back through it); both calls are kept in order: {List(twice)}.",
                RailStations.OrganisationUrl);
        }

        if (holidayBit.Count > 0)
        {
            // Assumed (owner may overturn, 2026-12-05): the bit is left unread rather than guessed.
            issues.Info("timetables.holiday-bit",
                $"{N(holidayBit.Count)} published trains run on some weekdays only and carry Zile bit 7, which seems to mean \"also on public holidays\" but is not documented; it is not applied, so they are shown only on the weekdays their calendar names: {List(holidayBit)}.",
                RailStations.OrganisationUrl);
        }

        var unplaced = stations.Where(s => s.Longitude is null).ToList();
        if (unplaced.Count > 0)
        {
            var affected = trains.Count(t => t.Stops.Any(s => unplaced.Any(u => u.Code == s.Station)));
            issues.Info("timetables.station-no-position",
                $"{N(unplaced.Count)} of {N(stations.Count)} stations have no position in the station positions file; they are kept without one, and the {N(affected)} trains that stop there are not drawn between those stops: {List(unplaced.Select(s => $"{s.Name} ({s.Code})"))}.",
                RailStations.StopsUrl);
        }

        var outside = stations.Count(s => s.Longitude is not null && s.PlaceId is null);
        if (outside > 0)
        {
            UatPlacing.ReportOutside(issues, outside, stations.Count(s => s.Longitude is not null), "placed stations", RailStations.StopsUrl);
        }

        var doubtful = stations.Where(s => s.PositionSuspect == true).ToList();
        if (doubtful.Count > 0)
        {
            issues.Warning("timetables.position-suspect",
                $"{N(doubtful.Count)} stations end a stretch whose positions disagree with the railway length (see rail.position-suspect; the rail-stations overlay checks them against OpenStreetMap): they are drawn where the positions file puts them and marked: {List(doubtful.Select(s => $"{s.Name} ({s.Code})"))}.",
                RailStations.StopsUrl);
        }
    }
}
