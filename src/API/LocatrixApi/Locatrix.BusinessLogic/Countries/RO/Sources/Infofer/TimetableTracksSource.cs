using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Build;
using Locatrix.Domain.Timetables;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>The tracks of a country's published timetable: its legs and the sources they come from.</summary>
/// <param name="Trains">How many trains of the timetable were read.</param>
public sealed record TimetableTracksRead(IReadOnlyList<TimetableLeg> Legs, IReadOnlyList<string> SourceIds, int Trains);

/// <summary>Finds the railway track of the trains of a country's published timetable (ADR-0110).</summary>
public interface ITimetableTracksSource
{
    string CountryCode { get; }

    /// <summary>The legs of <paramref name="timetable"/>'s trains; what has no track goes to <paramref name="issues"/>.</summary>
    Task<TimetableTracksRead> FetchAsync(TimetableArtifact timetable, IRawStore raw, IssueLog issues, CancellationToken ct);
}

/// <summary>
/// Romania's: the points and metres of the operators' timetable files (<see cref="RailStations.LoadAsync"/>, the same cached
/// files the timetable step reads) routed along the railways of OpenStreetMap (<see cref="RailTracks"/>).
/// </summary>
public sealed class RailTracksSource(OsmRailSource railways) : ITimetableTracksSource
{
    private const int ListLimit = 60;

    public string CountryCode => SirutaRegister.CountryCode;

    public async Task<TimetableTracksRead> FetchAsync(TimetableArtifact timetable, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(timetable);
        ArgumentNullException.ThrowIfNull(issues);

        // What the timetable files leave out is reported by the timetable step, from the same files: not repeated here.
        var network = await RailStations.LoadAsync(raw, new IssueLog(), ct);
        var railway = await railways.LoadAsync(CountryCode, raw, issues, ct);
        issues.Info("timetable-tracks.railways", string.Create(CultureInfo.InvariantCulture,
            $"{railway.Ways.Count:N0} pieces of railway with {railway.NodeIds.Count:N0} points read from the OpenStreetMap extract of {railway.Header.ReplicationTimestamp:yyyy-MM-dd}; {railway.MissingNodes:N0} points lie outside it."),
            SourceRegistry.OpenStreetMap.Url);
        var graph = OsmRailSource.MainGraph(railway);
        var runs = RunsOf(timetable, network);
        var extract = await raw.GetAsync(OsmPoiSource.RawSource, railways.ExtractUrl(CountryCode), ct);
        var places = await RailPlaces.FindOnceAsync(extract.Sha256, railway, graph, runs, network.Positions!, ct);
        var tracks = RailTracks.Find(graph, runs, places);
        var legs = RailTrackLegs.Of(graph, tracks);
        Report(issues, tracks, legs, network, places);
        return new TimetableTracksRead(legs, [SourceRegistry.OpenStreetMap.Id, .. network.SourceIds], runs.Count);
    }

    /// <summary>
    /// The points of every train of the published timetable, from the files it was made from. Throws when a train is not in
    /// them or stops elsewhere: the timetable is then older than the files, and its tracks would be another's.
    /// </summary>
    public static IReadOnlyList<RailRun> RunsOf(TimetableArtifact timetable, RailNetwork network)
    {
        ArgumentNullException.ThrowIfNull(timetable);
        ArgumentNullException.ThrowIfNull(network);
        var read = (network.Timetables ?? []).SelectMany(t => t.Timetable.Trains.Select(train => (Id: $"{t.Operator}|{train.Number}", Train: train)))
            .ToLookup(t => t.Id, t => t.Train, StringComparer.Ordinal);
        var runs = new List<RailRun>();
        foreach (var train in timetable.Trains)
        {
            var id = $"{train.Operator}|{train.Number}";
            var source = read[id].FirstOrDefault(t => (t.Stops ?? t.Calls).Select(s => s.Code).SequenceEqual(train.Stops.Select(s => s.Station), StringComparer.Ordinal))
                ?? throw new InvalidDataException(
                    $"The published timetable {timetable.Version} has the train {id} with other stops than the timetable files read now: build 'timetables' first.");
            if (source.Points is { } points)
            {
                runs.Add(new RailRun(id, points));
            }
        }

        return runs;
    }

    /// <summary>What was found and what was not, with the reasons.</summary>
    public static void Report(IssueLog issues, IReadOnlyList<RailWayTrack> tracks, IReadOnlyList<TimetableLeg> legs, RailNetwork network,
        RailStationPlaces places)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(tracks);
        ArgumentNullException.ThrowIfNull(legs);
        ArgumentNullException.ThrowIfNull(network);
        ArgumentNullException.ThrowIfNull(places);
        var names = network.Stations.ToDictionary(s => s.Code, s => s.Name, StringComparer.Ordinal);
        string Name(string code) => names.GetValueOrDefault(code)
            ?? (network.Positions?.GetValueOrDefault(code) is { } p ? RailStations.DisplayName(p.Name) : code);
        string Ends(RailWayTrack t) => $"{Name(t.Way.From)} – {Name(t.Way.To)}";
        static string N(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
        static string Km(double metres) => (metres / 1000).ToString("0.0", CultureInfo.InvariantCulture);
        string Difference(RailWayTrack t) => $"{Ends(t)}: {Km(t.Way.Length)} km by the timetable, {Km(t.Route!.Metres)} km of track";
        static string List(IEnumerable<string> items)
        {
            var all = items.ToList();
            return string.Join("; ", all.Take(ListLimit)) + (all.Count > ListLimit ? $"; … ({N(all.Count - ListLimit)} more)" : "");
        }

        var published = tracks.Where(t => t.Published).ToList();
        int Runs(IEnumerable<RailWayTrack> of) => of.Sum(t => t.Trains.Count);
        var excess = published.Select(t => Math.Abs(t.Excess)).Order().ToList();
        issues.Info("timetable-tracks.legs", string.Create(CultureInfo.InvariantCulture,
            $"{published.Count:N0} of {tracks.Count:N0} ways between two consecutive stops have a track ({100.0 * Runs(published) / Math.Max(1, Runs(tracks)):0.0}% of the trains' runs between two stops), published as {legs.Count:N0} legs, {legs.Count(l => l.Trains is not null):N0} of them not the usual way of their two stations. Track and timetable differ by {(excess.Count == 0 ? 0 : excess[excess.Count / 2]):0} m in the middle case."));

        if (places.Moved.Count > 0)
        {
            var byMap = places.Moved.Count(m => m.ByMap);
            issues.Warning("timetable-tracks.position",
                $"{N(places.Moved.Count)} points of the trains are elsewhere along the line than the positions file says: the timetable's metres on both sides contradict it. {N(byMap)} are put where OpenStreetMap has a station of the same name, {N(places.Moved.Count - byMap)} where the metres put them on the track; the lines start and end there: " +
                List(places.Moved.Select(m => $"{Name(m.Before.Code)} ({Km(m.Metres)} km)")) + ".", RailStations.StopsUrl);
        }

        var beside = published.Where(t => t.Check == TrackCheck.AgreesWithNeighbours).OrderByDescending(t => Math.Abs(t.Excess)).ToList();
        if (beside.Count > 0)
        {
            issues.Info("timetable-tracks.together", string.Create(CultureInfo.InvariantCulture,
                $"{beside.Count:N0} of them differ by more than {RailTracks.ToleranceMetres:0} m and {100 * RailTracks.ToleranceShare:0.#}%, but by at most {RailTracks.ConfirmedToleranceMetres:0} m, and agree together with the ways beside them, between stations OpenStreetMap has at the same place: ") +
                List(beside.Select(Difference)) + ".", RailStations.StopsUrl);
        }

        var bridged = published.Where(t => t.Way.Codes.Any(c => !t.Passed.Contains(c))).ToList();
        if (bridged.Count > 0)
        {
            issues.Info("timetable-tracks.bridged",
                $"{N(bridged.Count)} were found without some points they pass, which have no position or a misplaced one; their metres are counted: " +
                List(bridged.Select(t => $"{Ends(t)} (without {string.Join(", ", t.Way.Codes.Where(c => !t.Passed.Contains(c)).Select(Name))})")) + ".", RailStations.StopsUrl);
        }

        var length = tracks.Where(t => t.Check == TrackCheck.Length).ToList();
        if (length.Count > 0)
        {
            issues.Warning("timetable-tracks.length", string.Create(CultureInfo.InvariantCulture,
                $"{length.Count:N0} ways ({Runs(length):N0} runs) have a track whose length differs from the timetable's by more than {RailTracks.ToleranceMetres:0} m and {100 * RailTracks.ToleranceShare:0.#}%; not published, trains are drawn on a straight line there: ") +
                List(length.OrderByDescending(t => Math.Abs(t.Excess)).Select(Difference)) + ".", RailStations.StopsUrl);
        }

        var none = tracks.Where(t => t.Check is TrackCheck.NoTrack or TrackCheck.NoPosition).ToList();
        if (none.Count > 0)
        {
            issues.Warning("timetable-tracks.unrouted",
                $"{N(none.Count)} ways ({N(Runs(none))} runs) have no track in the extract that joins their stations, or a station without a position (most are abroad, outside the extract); not published: " +
                List(none.Select(Ends)) + ".", SourceRegistry.OpenStreetMap.Url);
        }
    }
}
