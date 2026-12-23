using System.Globalization;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>Why a trip of a feed is not in its transit file.</summary>
internal enum GtfsTransitReason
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
internal sealed class GtfsTransitDefects
{
    private readonly List<GtfsTransitDefect> _all = [];
    private readonly Dictionary<GtfsTransitReason, List<string>> _leftOut = [];

    public IReadOnlyList<GtfsTransitDefect> All => _all;

    public void Add(string code, bool isWarning, string what, List<string> items, int? count = null) =>
        _all.Add(new GtfsTransitDefect(code, isWarning, what, count ?? items.Count, [.. items.Take(GtfsTransit.ExampleCount)]));

    public void LeftOut(GtfsTransitReason reason, string tripId)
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
                GtfsTransitReason.UnknownRoute => ("transit.trip-unknown-route", true, "trips name a route_id routes.txt does not define; not drawn"),
                GtfsTransitReason.UnknownService => ("transit.trip-unknown-service", true, "trips name a service_id neither calendar.txt nor calendar_dates.txt defines; not drawn"),
                GtfsTransitReason.NoDay => ("transit.trip-no-day", false, "trips run on no date of the calendar; not drawn"),
                GtfsTransitReason.Frequencies => ("transit.trip-frequencies", true,
                    "trips are frequency-based (frequencies.txt: they repeat at a headway, with no timetable of their own); not drawn"),
                GtfsTransitReason.MissingTime => ("transit.trip-missing-time", true,
                    "trips have an unreadable time, or no time at their first or last call; not drawn"),
                GtfsTransitReason.ImplausibleSpeed => ("transit.trip-implausible-speed", true, string.Create(CultureInfo.InvariantCulture,
                    $"trips whose blank times were interpolated between timed calls that give an impossible average speed (under {GtfsTransit.MinSpeedKmh} or over {GtfsTransit.MaxSpeedKmh} km/h, straight lines between stops): the feed's timed calls are wrong; not drawn")),
                GtfsTransitReason.TimeDecreasing => ("transit.trip-time-decreasing", true, "trips have times that go back from one stop to the next; not drawn"),
                _ => ("transit.trip-too-few-stops", true, "trips call at fewer than two stops with a position; not drawn"),
            };
            Add(code, warning, what, trips);
        }
    }
}
