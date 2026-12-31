using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>A station whose position was replaced.</summary>
/// <param name="Before">The position of the positions file.</param>
/// <param name="ByMap">Whether <paramref name="After"/> is OpenStreetMap's place of the same name; else it follows from the metres.</param>
public sealed record MovedStation(RailStopPoint Before, RailStopPoint After, bool ByMap)
{
    public double Metres { get; } = Geodesy.Metres(Before.Longitude, Before.Latitude, After.Longitude, After.Latitude);
}

/// <summary>The places of the stations to route with.</summary>
/// <param name="Confirmed">The codes of the stations OpenStreetMap has at the same place.</param>
public sealed record RailStationPlaces(
    IReadOnlyDictionary<string, RailStopPoint> Positions, IReadOnlySet<string> Confirmed, IReadOnlyList<MovedStation> Moved);

/// <summary>
/// Finds the stations the positions file puts at a wrong place along the line. Such a station makes the track on one side of
/// it too short and on the other as much too long, while the track between the stations around it is as long as the timetable
/// says. Its place is then the station of the same name in OpenStreetMap, or, where the map has none, where the timetable's
/// metres on both sides put it on that track (one, or up to <see cref="MaxTogether"/> in a row). A move must bring all the
/// stretches at the station, also those of other lines, closer to the timetable, so a station with a right position beside a
/// misplaced one stays. One that OpenStreetMap has at the same place stays too: two maps outweigh the metres.
/// </summary>
public sealed class RailPlaces
{
    /// <summary>
    /// By how many metres the stretches at a station must come closer to the timetable for a move, together: a station
    /// 200 m off along the line, about the length of a platform. Below that the position is as good as the measurement.
    /// </summary>
    public const double MinGain = 400;

    /// <summary>Within how many metres of the positions file's place a station of the same name in OpenStreetMap confirms it.</summary>
    public const double SamePlaceMetres = 300;

    /// <summary>How far away a station of the same name may still be the one meant; the worst position of 2026-27 is 6.6 km off.</summary>
    public const double SameNameMetres = 10_000;

    /// <summary>
    /// From how many metres off a station's published position is marked as suspect: beyond the distance at which a route
    /// looks for its track, so further away than any of its platforms.
    /// </summary>
    public const double SuspectMetres = 500;

    /// <summary>How many stations in a row may be placed together.</summary>
    public const int MaxTogether = 3;

    /// <summary>What a stretch without a track, or with one much too long, counts as being off (metres).</summary>
    private const double WorstError = 10_000;

    private const int MaxRounds = 50;

    /// <summary>The places last found, shared by the steps of a run that ask for the same trains (<see cref="FindOnceAsync"/>).</summary>
    private static readonly RunMemo<RailStationPlaces> Memo = new();

    private readonly RailRouter _router;
    private readonly Dictionary<string, RailStopPoint> _positions;
    private readonly Dictionary<(string, string), int> _metres = [];
    private readonly ILookup<string, (string, string)> _stretchesOf;
    private readonly List<(IReadOnlyList<string> Codes, IReadOnlyList<int> Metres)> _windows = [];
    private readonly Dictionary<(RailStopPoint, RailStopPoint), double> _errors = [];

    private readonly Dictionary<string, RailStopPoint> _mapped = new(StringComparer.Ordinal);
    private readonly HashSet<string> _confirmed = new(StringComparer.Ordinal);

    private RailPlaces(
        RailGraph graph, IReadOnlyList<RailRun> runs, IReadOnlyDictionary<string, RailStopPoint> positions, IReadOnlyList<OsmRailStation> stations)
    {
        _router = new RailRouter(graph);
        _positions = new Dictionary<string, RailStopPoint>(positions, StringComparer.Ordinal);
        var named = stations.ToLookup(s => NameKey(s.Name), StringComparer.Ordinal);
        foreach (var position in positions.Values)
        {
            var nearest = named[NameKey(position.Name)]
                .Select(s => (Station: s, Metres: Geodesy.Metres(position.Longitude, position.Latitude, s.Longitude, s.Latitude)))
                .Where(s => s.Metres <= SameNameMetres).OrderBy(s => s.Metres).Take(1).ToList();
            if (nearest is [{ Metres: <= SamePlaceMetres }])
            {
                _confirmed.Add(position.Code);
            }
            else if (nearest is [var (station, _)])
            {
                _mapped[position.Code] = position with { Longitude = station.Longitude, Latitude = station.Latitude };
            }
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var run in runs)
        {
            var points = RailTraffic.Merge(run.Points, code => !positions.ContainsKey(code));
            for (var i = 1; i < points.Count; i++)
            {
                // Two trains that give a pair of points different metres go different ways; the short one is the direct one.
                var pair = Pair(points[i - 1].Code, points[i].Code);
                _metres[pair] = Math.Min(points[i].Metres, _metres.GetValueOrDefault(pair, int.MaxValue));
                for (var length = 3; length <= MaxTogether + 2 && i + length - 2 < points.Count; length++)
                {
                    var window = points.Skip(i - 1).Take(length).ToList();
                    if (window.DistinctBy(p => p.Code).Count() == length && seen.Add(string.Join('>', window.Select(p => p.Code))))
                    {
                        _windows.Add(([.. window.Select(p => p.Code)], [.. window.Select((p, k) => k == 0 ? 0 : p.Metres)]));
                    }
                }
            }
        }

        _stretchesOf = _metres.Keys.SelectMany(p => ((string Code, (string, string) Pair)[])[(p.Item1, p), (p.Item2, p)])
            .ToLookup(p => p.Code, p => p.Pair, StringComparer.Ordinal);
    }

    /// <summary>
    /// The name without what differs between the two maps: case, diacritics and the words for the kind of stop. What stands in
    /// brackets stays: it is the line's number, and the halts of one name on two lines are kilometres apart.
    /// </summary>
    private static string NameKey(string name)
    {
        var line = name.IndexOf('(', StringComparison.Ordinal) is >= 0 and var at ? name[at..].Trim() : "";
        return RailStationsOverlayBuilder.OsmBaseName(name) + line;
    }

    /// <summary>
    /// <see cref="Find"/> with the trains in the order of their ids, once a run (<see cref="RunMemo{T}"/>) for the same
    /// extract, positions and trains: the travel time, the traffic, the timetable and its tracks ask the same. The key is
    /// what the search reads, not the timetable files, so a step that takes other trains from them gets its own answer. The
    /// callers read the files themselves, so each records its requests (ADR-0038); the result must not be changed.
    /// </summary>
    /// <param name="extractSha256">The SHA-256 of the extract <paramref name="railway"/> was read from.</param>
    /// <param name="graph">The <see cref="OsmRailSource.MainGraph"/> of <paramref name="railway"/>; null: made here when it is needed.</param>
    public static Task<RailStationPlaces> FindOnceAsync(
        string extractSha256, OsmRailNetwork railway, RailGraph? graph, IReadOnlyList<RailRun> runs,
        IReadOnlyDictionary<string, RailStopPoint> positions, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(railway);
        ArgumentNullException.ThrowIfNull(runs);
        ArgumentNullException.ThrowIfNull(positions);
        List<RailRun> ordered = [.. runs.OrderBy(r => r.Id, StringComparer.Ordinal)];
        return Memo.GetAsync(KeyOf(extractSha256, ordered, positions), new IssueLog(),
            (_, _) => Task.FromResult(Find(graph ?? OsmRailSource.MainGraph(railway), ordered, positions, railway.Stations)), ct);
    }

    private static string KeyOf(string extractSha256, IReadOnlyList<RailRun> runs, IReadOnlyDictionary<string, RailStopPoint> positions)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        void Add(string line) => hash.AppendData(Encoding.UTF8.GetBytes(line + "\n"));
        Add(extractSha256);
        foreach (var p in positions.Values)
        {
            Add(string.Create(CultureInfo.InvariantCulture, $"{p.Code}\t{p.Name}\t{p.Type}\t{p.Longitude:R}\t{p.Latitude:R}"));
        }

        foreach (var run in runs)
        {
            Add(string.Join('\t', run.Points.Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.Code} {p.Metres}"))));
        }

        return Convert.ToHexStringLower(hash.GetHashAndReset());
    }

    /// <summary>The positions to route with.</summary>
    /// <param name="stations">The stations OpenStreetMap has.</param>
    public static RailStationPlaces Find(
        RailGraph graph, IReadOnlyList<RailRun> runs, IReadOnlyDictionary<string, RailStopPoint> positions, IReadOnlyList<OsmRailStation> stations)
    {
        ArgumentNullException.ThrowIfNull(graph);
        ArgumentNullException.ThrowIfNull(runs);
        ArgumentNullException.ThrowIfNull(positions);
        ArgumentNullException.ThrowIfNull(stations);
        var places = new RailPlaces(graph, runs, positions, stations);
        places.Improve();
        return new RailStationPlaces(places._positions, places._confirmed,
        [
            .. places._positions.Values.Where(p => positions[p.Code] != p).Select(p => new MovedStation(positions[p.Code], p, p == places._mapped.GetValueOrDefault(p.Code)))
                .OrderByDescending(m => m.Metres).ThenBy(m => m.Before.Code, StringComparer.Ordinal),
        ]);
    }

    private void Improve()
    {
        var near = _stretchesOf.Select(s => s.Key).ToHashSet(StringComparer.Ordinal);
        for (var round = 0; round < MaxRounds && near.Count > 0; round++)
        {
            var changed = new HashSet<string>(StringComparer.Ordinal);
            var moves = _mapped.Where(m => near.Contains(m.Key) && !_confirmed.Contains(m.Key)).Select(m => Weigh([m.Value], [m.Key])).Concat(_windows.Where(w => w.Codes.Any(near.Contains)).Select(Propose));
            foreach (var move in moves.OfType<Move>().OrderByDescending(m => m.ByMap).ThenByDescending(m => m.Surplus).ThenBy(m => m.Key, StringComparer.Ordinal))
            {
                // A move is only as good as the places around it: those that changed in this round are looked at in the next.
                if (move.Around.Any(changed.Contains))
                {
                    continue;
                }

                foreach (var place in move.Places)
                {
                    _positions[place.Code] = place;
                    changed.Add(place.Code);
                    if (move.ByMap)
                    {
                        _confirmed.Add(place.Code);
                    }
                }
            }

            near = changed.SelectMany(c => _stretchesOf[c]).SelectMany(p => (string[])[p.Item1, p.Item2]).ToHashSet(StringComparer.Ordinal);
        }
    }

    /// <summary>Stations to put at new places; <paramref name="Around"/>: every station whose position the gain was computed with.</summary>
    private sealed record Move(string Key, IReadOnlyList<RailStopPoint> Places, IReadOnlyList<string> Around, double Surplus)
    {
        public bool ByMap => Key == Places[0].Code;
    }

    private Move? Propose((IReadOnlyList<string> Codes, IReadOnlyList<int> Metres) window)
    {
        var inner = window.Codes.Skip(1).Take(window.Codes.Count - 2).ToList();
        if (inner.Any(_confirmed.Contains) || ErrorsAt(inner) < MinGain * inner.Count)
        {
            return null;
        }

        var (first, last) = (_positions[window.Codes[0]], _positions[window.Codes[^1]]);
        var total = window.Metres.Sum();
        if (total == 0 || Route(first, last, total) is not { } route || !RailTracks.Within(route.Metres - total, total))
        {
            return null;
        }

        var line = route.Track(_router.Graph);
        var places = new List<RailStopPoint>();
        double metres = 0;
        for (var i = 0; i < inner.Count; i++)
        {
            metres += window.Metres[i + 1];
            var (longitude, latitude) = RailLines.PlaceAt(line, metres / total);
            places.Add(_positions[inner[i]] with { Longitude = Math.Round(longitude, 6), Latitude = Math.Round(latitude, 6) });
        }

        return Weigh(places, window.Codes);
    }

    /// <summary>The move of stations to new places, or null when it brings their stretches too little closer to the timetable.</summary>
    private Move? Weigh(List<RailStopPoint> places, IReadOnlyList<string> window)
    {
        var codes = places.Select(p => p.Code).ToList();
        RailStopPoint At(string code) => places.FirstOrDefault(p => p.Code == code) ?? _positions[code];
        var gain = ErrorsAt(codes) - Stretches(codes).Sum(s => Error(s, At(s.Item1), At(s.Item2)));
        var needed = MinGain * places.Count;
        return gain < needed ? null : new Move(string.Join('>', window), places,
            [.. window.Concat(Stretches(codes).SelectMany(s => (string[])[s.Item1, s.Item2])).Distinct(StringComparer.Ordinal)], gain - needed);
    }

    private List<(string, string)> Stretches(IReadOnlyList<string> codes) => [.. codes.SelectMany(c => _stretchesOf[c]).Distinct()];

    private double ErrorsAt(IReadOnlyList<string> codes) => Stretches(codes).Sum(s => Error(s, _positions[s.Item1], _positions[s.Item2]));

    private double Error((string, string) stretch, RailStopPoint from, RailStopPoint to)
    {
        if (!_errors.TryGetValue((from, to), out var error))
        {
            var metres = _metres[stretch];
            error = _errors[(from, to)] = Route(from, to, metres) is { } route ? Math.Min(WorstError, Math.Abs(route.Metres - metres)) : WorstError;
        }

        return error;
    }

    private RailRoute? Route(RailStopPoint from, RailStopPoint to, int metres) =>
        _router.Find([new RoutePoint(from.Longitude, from.Latitude, 0), new RoutePoint(to.Longitude, to.Latitude, metres)]);

    private static (string, string) Pair(string a, string b) => string.CompareOrdinal(a, b) < 0 ? (a, b) : (b, a);
}
