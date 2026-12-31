using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Build;
using Locatrix.Domain.Timetables;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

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
/// <c>ro-rail-stations</c> overlay and the per-UAT dataset (the same raw cache), each station placed in its UAT with the
/// same <see cref="LowestLevelPlacing"/>. The trains left out are the ones those leave out: replacement buses ("Auto…") and
/// trains without a usable calendar; and trains whose stops lack a time. A station that lies elsewhere on the railway than its
/// position says (<see cref="RailPlaces"/>) keeps the position and is marked.
/// </summary>
public sealed class RailTimetableSource(LowestLevelPlacing placing, OsmRailSource railways) : ITimetableSource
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
            (lon, lat) => locator.Find(factory.CreatePoint(new Coordinate(lon, lat)))?.Id, issues, await MovedAsync(network, raw, issues, ct));
        return new TimetableRead(artifact, network.SourceIds);
    }

    /// <summary>The stations that lie elsewhere on the railway; none, with a warning, when the railways cannot be read: the timetable does without.</summary>
    private async Task<IReadOnlyList<MovedStation>> MovedAsync(RailNetwork network, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        try
        {
            var railway = await railways.LoadAsync(CountryCode, raw, new IssueLog(), ct);
            var runs = RailTrafficOverlayBuilder.Trains(network).Select(t => new RailRun(t.Id, t.Points)).ToList();
            var extract = await raw.GetAsync(OsmPoiSource.RawSource, railways.ExtractUrl(CountryCode), ct);
            return (await RailPlaces.FindOnceAsync(extract.Sha256, railway, graph: null, runs, network.Positions!, ct)).Moved;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            issues.Warning("timetables.position-unchecked", $"The station positions were not checked against the railways: {ex.Message}");
            return [];
        }
    }

    /// <summary>
    /// The file's content from the network read: every train counted by <see cref="RailStations.Aggregate"/>'s rules with
    /// a time at each stop, its stations with their positions and UAT (<paramref name="placeOf"/>: longitude, latitude →
    /// place id or null). Public for tests.
    /// </summary>
    /// <param name="moved">The stations that lie elsewhere on the railway (<see cref="RailPlaces"/>).</param>
    public static TimetableArtifact ToArtifact(
        RailNetwork network, string countryCode, string timeZone, Func<double, double, string?> placeOf, IssueLog issues,
        IReadOnlyList<MovedStation>? moved = null)
    {
        ArgumentNullException.ThrowIfNull(network);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(issues);
        var timetables = network.Timetables ?? throw new InvalidDataException("The rail network was read without its timetables.");
        var known = network.Stations.ToDictionary(s => s.Code, StringComparer.Ordinal);
        var suspect = (network.Suspect ?? []).SelectMany(s => (string[])[s.From.Code, s.To.Code]).ToHashSet(StringComparer.Ordinal);
        var off = (moved ?? []).Where(m => m.Metres >= RailPlaces.SuspectMetres).ToDictionary(m => m.Before.Code, m => m.Metres, StringComparer.Ordinal);
        var operators = new List<TimetableOperator>();
        var trains = new List<TimetableTrain>();
        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        List<string> untimed = [], twice = [], holidayBit = [], withoutPasses = [];
        foreach (var (op, sourceId, url, timetable) in timetables)
        {
            var count = 0;
            foreach (var train in timetable.Trains)
            {
                var label = $"{train.Category} {train.Number} ({op})";
                if (train.IsReplacementBus)
                {
                    continue;
                }

                if (train.Calendars.Count == 0 || train.Calendars.Any(c => !c.Runs) || !RunsAtAll(train, timetable))
                {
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

                var passes = Passes(train);
                if (passes is null)
                {
                    withoutPasses.Add(label);
                }

                trains.Add(new TimetableTrain(
                    op, train.Number, train.Category,
                    [.. train.Calendars.Select(c => new TimetableCalendar(Date(c.From), Date(c.To), c.Days))],
                    [.. stops.Select((s, i) => new TimetableStop(s.Code, i == 0 ? null : s.Arrival, i == stops.Count - 1 ? null : s.Departure))],
                    passes is { Count: > 0 } ? passes : null));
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
                suspect.Contains(code) || off.ContainsKey(code) ? true : null);
        }).ToList();
        Report(issues, trains, operators, stations, untimed, twice, holidayBit, withoutPasses, off);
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

    /// <summary>
    /// The timing points a train goes through between its stops, with their times (ADR-0110); empty when it has none, null
    /// when a time is missing or the times of the stops and points together go back: then none is published for the train.
    /// </summary>
    public static IReadOnlyList<TimetablePass>? Passes(RailTrain train)
    {
        ArgumentNullException.ThrowIfNull(train);
        if (train.Points is not { } points)
        {
            return null;
        }

        var passes = new List<TimetablePass>();
        var stop = -1;
        var previous = int.MinValue;
        for (var i = 0; i < points.Count; i++)
        {
            var (_, _, arrival, departure, stops, _) = points[i];
            foreach (var time in (int?[])[i == 0 ? points[0].Departure : arrival, i == points.Count - 1 ? arrival : departure])
            {
                if (time is not { } t || t < previous)
                {
                    return null;
                }

                previous = t;
            }

            if (stops)
            {
                stop++;
            }
            else if (points[i - 1].Code != points[i].Code && points[i + 1].Code != points[i].Code)
            {
                passes.Add(new TimetablePass(stop, points[i].Code, arrival!.Value, departure > arrival ? departure : null));
            }
        }

        return passes;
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
        List<string> untimed, List<string> twice, List<string> holidayBit, List<string> withoutPasses,
        Dictionary<string, double> off)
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
        // The reader (RailStations.LoadAsync) already reports replacement buses (rail.replacement-bus) and trains without
        // a running day (rail.no-running-day, the calendar warnings) into this log: not repeated here.
        if (untimed.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{N(untimed.Count)} trains lack a departure or arrival time at a stop, or their times go back; not published: {List(untimed)}.",
                RailStations.OrganisationUrl);
        }

        var passing = trains.Where(t => t.Passes is not null).ToList();
        issues.Info("timetables.passes",
            $"{N(passing.Count)} trains also carry the {N(passing.Sum(t => t.Passes!.Count))} timing points they go through without a passenger stop, with the planned times.",
            RailStations.OrganisationUrl);
        if (withoutPasses.Count > 0)
        {
            issues.Warning("timetables.passes-untimed",
                $"{N(withoutPasses.Count)} trains are published with their stops only: a point they pass lacks a time, or the times go back: {List(withoutPasses)}.",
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
            LowestLevelPlacing.ReportOutside(issues, outside, stations.Count(s => s.Longitude is not null), "placed stations", RailStations.StopsUrl);
        }

        var misplaced = stations.Where(s => off.ContainsKey(s.Code)).OrderByDescending(s => off[s.Code]).ToList();
        if (misplaced.Count > 0)
        {
            issues.Warning("timetables.position-off", string.Create(CultureInfo.InvariantCulture,
                $"{misplaced.Count:N0} stations lie {RailPlaces.SuspectMetres:0} m or more from the position the positions file gives them: the timetable's metres on both sides, or OpenStreetMap's station of the same name together with them, put them elsewhere on the track. The file keeps the position and marks it with positionSuspect; the trains' tracks stop at the right place: ") +
                string.Join("; ", misplaced.Select(s => string.Create(CultureInfo.InvariantCulture, $"{s.Name} ({off[s.Code] / 1000:0.0} km)"))) + ".",
                RailStations.StopsUrl);
        }

        // The reader reports the suspect stretches (rail.position-suspect, a warning); here only what the file marks.
        var doubtful = stations.Count(s => s.PositionSuspect == true);
        if (doubtful > 0)
        {
            issues.Info("timetables.position-marked",
                $"{N(doubtful)} stations end a stretch reported as rail.position-suspect or are listed under timetables.position-off: they are drawn where the positions file puts them and carry positionSuspect in the file.",
                RailStations.StopsUrl);
        }
    }
}
