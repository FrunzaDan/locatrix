using System.Globalization;
using Locatrix.Domain.Timetables;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The shortest scheduled train trips from every place to a few destinations (ADR-0114). A trip starts at any station of its
/// place on the asked date, ends at any station of the destination, may run past midnight and lasts at most
/// <see cref="MaxTripSeconds"/>. Whoever changes trains needs <see cref="MinChangeSeconds"/> at the same station; staying on a
/// train is no change, and nobody walks between stations.
/// <para>
/// A profile connection scan: every ride from a stop to the next, the last to leave first. For each ride it finds the earliest
/// arrival at the destination of whoever is on it: by staying on the train, by getting off there, or by changing to a ride
/// looked at before. So one scan gives the trips from every station at every time of the day.
/// </para>
/// </summary>
public sealed class RailTrips
{
    /// <summary>
    /// The least time between getting off one train and leaving with the next: an assumption, not a published figure. The same
    /// as the web app's <c>MIN_CHANGE_SECONDS</c> (<c>shared/timetable/connection-scan.ts</c>, ADR-0113): change both together.
    /// </summary>
    public const int MinChangeSeconds = 5 * 60;

    /// <summary>The longest trip counted, from the first departure to the arrival: an assumption.</summary>
    public const int MaxTripSeconds = RailTimetable.Day;

    private const int None = int.MaxValue;

    private readonly TimetableArtifact _timetable;
    private readonly Dictionary<string, int> _stations;
    private readonly string?[] _placeOf;
    private readonly List<(DateOnly From, DateOnly To, int Days)[]> _calendars;

    /// <summary>How many days before the asked date a train may have started and still run after its midnight.</summary>
    private readonly int _daysBefore;

    public RailTrips(TimetableArtifact timetable)
    {
        ArgumentNullException.ThrowIfNull(timetable);
        _timetable = timetable;
        _stations = timetable.Stations.Select((s, i) => (s.Code, i)).ToDictionary(s => s.Code, s => s.i, StringComparer.Ordinal);
        _placeOf = [.. timetable.Stations.Select(s => s.PlaceId)];
        _calendars = [.. timetable.Trains.Select(t => t.Calendars.Select(c => (Date(c.From), Date(c.To), c.Days)).ToArray())];
        _daysBefore = timetable.Trains.Select(t => t.Stops[^1].Arrival!.Value / RailTimetable.Day).DefaultIfEmpty().Max();
        Weekdays = [.. new RailTimetableFile(Date(timetable.ValidFrom), Date(timetable.ValidTo), []).Weekdays()];
    }

    /// <summary>The Monday–Friday dates of the timetable's validity.</summary>
    public IReadOnlyList<DateOnly> Weekdays { get; }

    /// <summary>
    /// The dates in groups on which the same trains run, those of the days around them included: the trips of a group's dates
    /// are the same, so each is computed once.
    /// </summary>
    public IReadOnlyList<IReadOnlyList<DateOnly>> SameTrains(IEnumerable<DateOnly> dates)
    {
        var running = new Dictionary<DateOnly, string>();
        string Running(DateOnly date) => running.TryGetValue(date, out var trains)
            ? trains
            : running[date] = string.Concat(_calendars.Select(c => Runs(c, date) ? '1' : '0'));
        return [.. dates.GroupBy(d => string.Concat(Enumerable.Range(-_daysBefore, _daysBefore + 2).Select(n => Running(d.AddDays(n)))), StringComparer.Ordinal)
            .Select(g => g.ToList())];
    }

    /// <summary>Place → the seconds of its shortest trip of <paramref name="date"/>, per destination; a place without a trip is missing.</summary>
    public IReadOnlyDictionary<string, IReadOnlyDictionary<string, int>> Shortest(DateOnly date, IEnumerable<string> destinations)
    {
        ArgumentNullException.ThrowIfNull(destinations);
        var (rides, runs) = Rides(date);
        return destinations.Distinct(StringComparer.Ordinal)
            .ToDictionary(d => d, d => (IReadOnlyDictionary<string, int>)ShortestTo(d, rides, runs), StringComparer.Ordinal);
    }

    /// <summary>
    /// The median of a value per date, where a date without one counts as longer than any: null when it falls on such a date.
    /// Of an even number of dates the lower of the two in the middle, so it is always the time of a real trip.
    /// </summary>
    public static int? Median(IEnumerable<(int? Seconds, int Dates)> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var sorted = values.OrderBy(v => v.Seconds ?? None).ToList();
        var before = (sorted.Sum(v => v.Dates) - 1) / 2;
        foreach (var (seconds, dates) in sorted)
        {
            if (before < dates)
            {
                return seconds;
            }

            before -= dates;
        }

        return null;
    }

    private Dictionary<string, int> ShortestTo(string destination, List<Ride> rides, int runs)
    {
        // Per run, the earliest arrival at the destination of whoever is on it after the ride looked at.
        var onBoard = new int[runs];
        Array.Fill(onBoard, None);
        // Per station, its departures that lead to the destination, the last first; each arrives before the ones before it.
        var departures = new List<(int Departs, int Arrives)>?[_placeOf.Length];
        var shortest = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var ride in rides)
        {
            var arrives = onBoard[ride.Run];
            if (_placeOf[ride.To] == destination)
            {
                arrives = Math.Min(arrives, ride.Arrives);
            }
            else if (departures[ride.To] is { } onward)
            {
                for (var i = onward.Count - 1; i >= 0; i--)
                {
                    if (onward[i].Departs >= ride.Arrives + MinChangeSeconds)
                    {
                        arrives = Math.Min(arrives, onward[i].Arrives);
                        break;
                    }
                }
            }

            if (arrives == None)
            {
                continue;
            }

            onBoard[ride.Run] = arrives;
            var here = departures[ride.From] ??= [];
            if (here.Count == 0 || arrives < here[^1].Arrives)
            {
                here.Add((ride.Departs, arrives));
            }

            var takes = arrives - ride.Departs;
            if (ride.Departs < RailTimetable.Day && takes <= MaxTripSeconds && _placeOf[ride.From] is { } place && place != destination
                && takes < shortest.GetValueOrDefault(place, None))
            {
                shortest[place] = takes;
            }
        }

        return shortest;
    }

    /// <summary>
    /// The rides that leave on <paramref name="date"/> or later and arrive while a trip of that date may last, the last to
    /// leave first; with seconds from that date's midnight. The trains of the days before that still run are among them.
    /// </summary>
    private (List<Ride> Rides, int Runs) Rides(DateOnly date)
    {
        var rides = new List<Ride>();
        var runs = 0;
        for (var n = -_daysBefore; n <= 1; n++)
        {
            var shift = n * RailTimetable.Day;
            for (var t = 0; t < _calendars.Count; t++)
            {
                if (!Runs(_calendars[t], date.AddDays(n)))
                {
                    continue;
                }

                var stops = _timetable.Trains[t].Stops;
                for (var i = 0; i + 1 < stops.Count; i++)
                {
                    var (departs, arrives) = (stops[i].Departure!.Value + shift, stops[i + 1].Arrival!.Value + shift);
                    if (departs >= 0 && arrives < RailTimetable.Day + MaxTripSeconds)
                    {
                        rides.Add(new Ride(runs, i, _stations[stops[i].Station], _stations[stops[i + 1].Station], departs, arrives));
                    }
                }

                runs++;
            }
        }

        // Of a train's rides at one time (no time between two stops) the later one first: it is what the earlier leads to.
        rides.Sort((a, b) => a.Departs != b.Departs ? b.Departs.CompareTo(a.Departs) : a.Run != b.Run ? a.Run.CompareTo(b.Run) : b.Stop.CompareTo(a.Stop));
        return (rides, runs);
    }

    private static bool Runs((DateOnly From, DateOnly To, int Days)[] calendars, DateOnly date) =>
        Array.Exists(calendars, c => date >= c.From && date <= c.To && (c.Days & (1 << RailTimetable.WeekdayIndex(date))) != 0);

    private static DateOnly Date(string date) => DateOnly.ParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>A run of a train from its stop number <paramref name="Stop"/> to the next.</summary>
    private readonly record struct Ride(int Run, int Stop, int From, int To, int Departs, int Arrives);
}
