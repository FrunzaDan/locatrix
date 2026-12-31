using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Domain.Timetables;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The scheduled train time from every municipality (UAT) to the capital and to its county's seat (ADR-0114): the shortest
/// trip of a day (<see cref="RailTrips"/>), and of the timetable's Mondays to Fridays the median day. The trains and stations
/// are those of the published timetable file (<see cref="RailTimetableSource.ToArtifact"/>), so a reader can find each trip there.
/// Municipalities only; one without a trip has no value, never 0. One period: the timetable year ("2026-2027").
/// A value that rests on a station that may lie in another municipality (<see cref="MayLieElsewhere"/>) carries
/// <see cref="StationFlag"/>; it is published as it is.
/// </summary>
public sealed class RailTravelTimeBuilder(LowestLevelPlacing placing, OsmRailSource railways) : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>The flag of a value that would be longer or missing without the stations that may lie in another municipality.</summary>
    public const string StationFlag = "station_place_doubtful";

    public const string StationFlagLabel = "rests on a station whose published position is doubtful: it may lie in another municipality";

    public static readonly IndicatorDefinition ToCapital = new(
        "train_minutes_to_capital", "Train time to the capital",
        "The shortest scheduled train trip of a day from the municipality's stations to Bucharest, changes included, on a typical weekday (the median Monday–Friday of the timetable year). The wait for the first train is not counted. Scheduled, not live.",
        "minutes", Aggregation.None, 0, [],
        "median over the timetable's Monday–Friday dates of the day's shortest trip: arrival at the destination − departure from the municipality",
        IndicatorDirection.LowerIsBetter);

    public static readonly IndicatorDefinition ToCountySeat = new(
        "train_minutes_to_county_seat", "Train time to the county seat",
        "The shortest scheduled train trip of a day from the municipality's stations to the seat of its county, changes included, on a typical weekday (the median Monday–Friday of the timetable year). The wait for the first train is not counted. Scheduled, not live.",
        "minutes", Aggregation.None, 0, [],
        ToCapital.Formula,
        IndicatorDirection.LowerIsBetter);

    /// <summary>Up to how many places a reason without a value names in the build report.</summary>
    private const int ListLimit = 60;

    /// <summary>From how much shorter a trip of some dates is than the median one it is reported.</summary>
    private const int MuchSlowerSeconds = 3600;

    public string DatasetId => "ro-rail-travel-time";

    public IReadOnlyCollection<string> IndicatorIds => [ToCapital.Id, ToCountySeat.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var network = await RailStations.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = network.Summary.TrainsRead;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        // What the file leaves out is reported by the step that writes it (timetables), not again here.
        var railway = await railways.LoadAsync(context.Geography.CountryCode, context.Raw, context.Issues, ct);
        var runs = RailTrafficOverlayBuilder.Trains(network).Select(t => new RailRun(t.Id, t.Points)).ToList();
        var extract = await context.Raw.GetAsync(OsmPoiSource.RawSource, railways.ExtractUrl(context.Geography.CountryCode), ct);
        var places = await RailPlaces.FindOnceAsync(extract.Sha256, railway, graph: null, runs, network.Positions!, ct);
        var timetable = RailTimetableSource.ToArtifact(network, context.Geography.CountryCode, RailTimetableSource.TimeZone,
            (lon, lat) => locator.Find(factory.CreatePoint(new Coordinate(lon, lat)))?.Id, new IssueLog(), places.Moved);
        var polygons = await CountryPacks.LowestLevelPolygonsOf(context.Country).LoadAsync(context.Geography, new IssueLog(), ct);
        var elsewhere = MayLieElsewhere(timetable, places, polygons);
        var seats = await CountySeats.LoadAsync(context.Raw, context.Geography, ct);
        var (observations, withoutTrip) = PerUat(timetable, seats, context.Geography, context.Issues, elsewhere, ct);
        var marked = observations.Where(o => o.Flag == StationFlag).ToList();

        var withoutSeat = string.Join(", ", seats.WithoutSeat.Select(id => NameOf(context.Geography, id)));
        var draft = new DatasetDraft(
            DatasetId,
            "Train time to the capital and to the county seat",
            "How long the shortest scheduled train trip takes from each municipality (UAT) with a station to Bucharest and to its county seat, changes included, on a typical weekday of the timetable year. Computed by Clar from the timetables of the railway operators published by Informatică Feroviară on data.gov.ro. Scheduled times, not live.",
            Categories.Transport,
            ["transport", "rail", "trains", "travel time", "timetable", "county seat", "capital", "uat"],
            [.. network.SourceIds, SourceRegistry.AncpiUat.Id, SirutaRegister.Source.Id],
            TemporalResolution.Snapshot,
            "Yearly (each December's new timetable)",
            [ToCapital, ToCountySeat],
            [.. network.SourceUrls, context.Geography.SourceUrl],
            network.RetrievedAt,
            network.SourceUpdatedAt,
            [
                RailStationsOverlayBuilder.TimetableNote(network),
                "The time of a day is that of its shortest scheduled trip: from the departure from any station of the municipality to the arrival at any station of the destination, with every change and wait on the way. The wait for the first train and the way to and from the stations are not in it, so a place with a single fast train a day can have a short time.",
                string.Create(CultureInfo.InvariantCulture,
                    $"The value is the median day of the {network.Weekdays} Monday–Friday dates of the timetable. A day without a trip counts as longer than any other, and of the two days in the middle the shorter is taken, so the value is always the time of a trip in the timetable. Public holidays are not treated apart."),
                string.Create(CultureInfo.InvariantCulture,
                    $"Assumed by Clar, not given by the source: a change of trains takes at least {RailTrips.MinChangeSeconds / 60} minutes, at the same station; staying on a train is no change; nobody walks or takes a bus between two stations, not even in one city; a trip starts on the day it is counted for, may run past midnight and lasts at most {RailTrips.MaxTripSeconds / 3600} hours."),
                "Trains of every category and operator count, also when a trip changes from one operator to another; one ticket may not cover such a trip.",
                "Scheduled times, never live: delays, cancelled trains and missed connections are not in them.",
                "A municipality has no value, never 0, when no passenger train stops in it or when most of those days have no trip to the destination by train alone; the capital and the county seats have none for the time to themselves. The update report says how many places each reason leaves without a value.",
                withoutSeat.Length > 0
                    ? $"The capital and the county seats are those that the SIRUTA register marks as such. It marks none in: {withoutSeat}. The municipalities there have no time to a county seat."
                    : "The capital and the county seats are those that the SIRUTA register marks as such.",
                .. withoutTrip.Where(w => w.Value.Count > 0).Select(w =>
                    $"{(w.Key == ToCapital.Id ? "Without a trip to the capital" : "Without a trip to the county seat")} on most of those days, though they have a station: {string.Join(", ", w.Value)}. Only a station inside the destination's boundary counts as arriving: the line from a place may end just outside it, or have no train to the rest of the network."),
                "A station counts for the municipality whose ANCPI polygon holds its position. Some published positions are 500 m or more off (the update report lists them under the timetables), so such a station may lie in another municipality than the one it counts for.",
                .. marked.Count == 0 ? (string[])[] :
                [
                    string.Create(CultureInfo.InvariantCulture,
                        $"Values marked because they rest on such a station, in the municipality or at the destination: {marked.Count(o => o.IndicatorId == ToCapital.Id)} times to the capital and {marked.Count(o => o.IndicatorId == ToCountySeat.Id)} times to a county seat, in {marked.Select(o => o.GeoId).Distinct(StringComparer.Ordinal).Count()} municipalities. Without the station the time would be longer, or there would be none. The value itself is not changed. A station gives no mark when it lies farther inside the municipality's boundary than its position is off plus {RailPlaces.SamePlaceMetres:0} m: then there is no doubt which municipality it is in."),
                ],
                "Buses that replace trains are not counted. While a line is closed, the trip goes the long way round by train, or there is none; with the replacement bus it can be much shorter. The update report names the places where the closure of a line makes an hour or more of difference.",
                RailStationsOverlayBuilder.CalendarNote,
                RailStationsOverlayBuilder.LeftOutNote,
                RailStationsOverlayBuilder.PositionsNote,
                string.Create(CultureInfo.InvariantCulture, $"The period {network.Period} is the timetable year."),
            ],
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [StationFlag] = StationFlagLabel });
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The stations marked <see cref="TimetableStation.PositionSuspect"/> that may lie in another municipality than the one
    /// their position puts them in: nearer to its boundary than their position is off (<see cref="MovedStation.Metres"/>, 0 where
    /// OpenStreetMap has the station at the same place) plus <see cref="RailPlaces.SamePlaceMetres"/>, as near as the two maps
    /// must agree. Where nothing says how far a position is off, the station is always among them.
    /// </summary>
    public static IReadOnlySet<string> MayLieElsewhere(
        TimetableArtifact timetable, RailStationPlaces places, IReadOnlyDictionary<string, Geometry> polygons)
    {
        ArgumentNullException.ThrowIfNull(timetable);
        ArgumentNullException.ThrowIfNull(places);
        ArgumentNullException.ThrowIfNull(polygons);
        var off = places.Moved.ToDictionary(m => m.Before.Code, m => m.Metres, StringComparer.Ordinal);
        return timetable.Stations.Where(s => s is { PositionSuspect: true, PlaceId: not null, Longitude: not null, Latitude: not null })
            .Where(s =>
            {
                double? metres = off.TryGetValue(s.Code, out var m) ? m : places.Confirmed.Contains(s.Code) ? 0 : null;
                return metres is null || !polygons.TryGetValue(s.PlaceId!, out var polygon)
                    || MetresToBoundary(polygon, s.Longitude!.Value, s.Latitude!.Value) <= metres + RailPlaces.SamePlaceMetres;
            })
            .Select(s => s.Code).ToHashSet(StringComparer.Ordinal);
    }

    private static double MetresToBoundary(Geometry polygon, double longitude, double latitude)
    {
        var least = double.PositiveInfinity;
        foreach (var ring in NetTopologySuite.Geometries.Utilities.LinearComponentExtracter.GetLines(polygon).Cast<LineString>())
        {
            var points = ring.CoordinateSequence;
            for (var i = 1; i < points.Count; i++)
            {
                least = Math.Min(least, Geodesy.MetresToSegment(longitude, latitude,
                    points.GetX(i - 1), points.GetY(i - 1), points.GetX(i), points.GetY(i)).Metres);
            }
        }

        return least;
    }

    /// <summary>
    /// Both indicators, in minutes, for every UAT with a trip on the median date; what has none goes to <paramref name="issues"/>
    /// by reason, and per indicator the names of the UATs that have a station but no trip on that date are returned.
    /// </summary>
    /// <param name="elsewhere">
    /// The stations that may lie in another municipality (<see cref="MayLieElsewhere"/>): a value that is not the same when they
    /// belong to no municipality gets <see cref="StationFlag"/>. Changing trains at them stays possible.
    /// </param>
    public static (List<Observation> Values, IReadOnlyDictionary<string, IReadOnlyList<string>> WithoutTrip) PerUat(
        TimetableArtifact timetable, CountySeats seats, GeographyReference geography, IssueLog issues,
        IReadOnlySet<string>? elsewhere = null, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(timetable);
        ArgumentNullException.ThrowIfNull(seats);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var trips = new RailTrips(timetable);
        var groups = trips.SameTrains(trips.Weekdays);
        string[] destinations = [seats.Capital, .. seats.ByCounty.Values];
        // The groups do not depend on each other and the search only reads the timetable; each result has the place of its group.
        List<(IReadOnlyDictionary<string, IReadOnlyDictionary<string, int>> Shortest, int Dates)> Days(RailTrips of)
        {
            var found = new (IReadOnlyDictionary<string, IReadOnlyDictionary<string, int>> Shortest, int Dates)[groups.Count];
            Parallel.For(0, groups.Count, new ParallelOptions { CancellationToken = ct },
                i => found[i] = (of.Shortest(groups[i][0], destinations), groups[i].Count));
            return [.. found];
        }

        var days = Days(trips);
        // The same days when only the stations that surely lie in their municipality count for one.
        var sure = elsewhere is { Count: > 0 }
            ? Days(new RailTrips(timetable with { Stations = [.. timetable.Stations.Select(s => elsewhere.Contains(s.Code) ? s with { PlaceId = null } : s)] }))
            : days;

        issues.Info("rail.travel-days", string.Create(CultureInfo.InvariantCulture,
            $"{trips.Weekdays.Count} Monday–Friday dates of the timetable with {groups.Count} different sets of trains (those of the days before and after included); {timetable.Trains.Count:N0} trains."));

        if (elsewhere is { Count: > 0 })
        {
            issues.Info("rail.travel-doubtful-stations", string.Create(CultureInfo.InvariantCulture,
                $"{elsewhere.Count:N0} of the {timetable.Stations.Count(s => s.PositionSuspect == true):N0} stations with a doubtful position may lie in another municipality than the one they count for: ") +
                string.Join(", ", timetable.Stations.Where(s => elsewhere.Contains(s.Code)).Select(s => $"{s.Name} in {NameOf(geography, s.PlaceId ?? "")}")) + ".");
        }

        var withStation = timetable.Stations.Select(s => s.PlaceId).OfType<string>().ToHashSet(StringComparer.Ordinal);
        var uats = geography.AtLevel(GeoLevels.Lau).ToList();
        var observations = new List<Observation>();
        var withoutTrip = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        foreach (var (indicator, destinationOf) in ((IndicatorDefinition, Func<GeoEntity, string?>)[])
            [(ToCapital, _ => seats.Capital), (ToCountySeat, u => seats.ByCounty.GetValueOrDefault(u.ParentId ?? ""))])
        {
            var (values, someDays) = (0, 0);
            var slower = new List<(GeoEntity Uat, int Seconds, int Best)>();
            var marked = new List<GeoEntity>();
            var without = Enum.GetValues<NoValue>().ToDictionary(r => r, _ => new List<GeoEntity>());
            foreach (var uat in uats)
            {
                var destination = destinationOf(uat);
                NoValue? reason =
                    !withStation.Contains(uat.Id) ? NoValue.NoStation
                    : destination == uat.Id ? NoValue.Itself
                    : destination is null ? NoValue.NoDestination
                    : !withStation.Contains(destination) ? NoValue.DestinationWithoutStation
                    : null;
                if (reason is null)
                {
                    List<(int? Seconds, int Dates)> Of(List<(IReadOnlyDictionary<string, IReadOnlyDictionary<string, int>> Shortest, int Dates)> found) =>
                        [.. found.Select(d => (d.Shortest[destination!].TryGetValue(uat.Id, out var s) ? s : (int?)null, d.Dates))];
                    var ofDays = Of(days);
                    if (RailTrips.Median(ofDays) is { } seconds)
                    {
                        var rests = RailTrips.Median(Of(sure)) != seconds;
                        observations.Add(new Observation(indicator.Id, uat.Id, timetable.Period, seconds / 60.0, rests ? StationFlag : null));
                        values++;
                        if (rests)
                        {
                            marked.Add(uat);
                        }

                        someDays += ofDays.Exists(d => d.Seconds is null) ? 1 : 0;
                        if (ofDays.Min(d => d.Seconds) is { } best && seconds - best >= MuchSlowerSeconds)
                        {
                            slower.Add((uat, seconds, best));
                        }

                        continue;
                    }

                    reason = ofDays.Exists(d => d.Seconds is not null) ? NoValue.FewDays : NoValue.NoTrip;
                }

                without[reason.Value].Add(uat);
            }

            issues.Info("rail.travel-coverage", string.Create(CultureInfo.InvariantCulture,
                $"{indicator.Id}: {values:N0} of {uats.Count:N0} UATs have a value; {someDays:N0} of them have no trip on some of the dates. ") +
                "Without a value: " + string.Join("; ", without.Where(w => w.Value.Count > 0).Select(w => $"{Reason(w.Key)}: {Listed(w.Key, w.Value, geography)}")) + ".");
            if (marked.Count > 0)
            {
                issues.Info("rail.travel-doubtful-value", string.Create(CultureInfo.InvariantCulture,
                    $"{indicator.Id}: {marked.Count:N0} values are marked '{StationFlag}': without the stations that may lie in another municipality they would be longer or missing: ") +
                    string.Join(", ", marked.Select(u => Named(u, geography))) + ".");
            }

            if (slower.Count > 0)
            {
                issues.Info("rail.travel-slower", $"{indicator.Id}: {slower.Count} UATs have a trip at least {MuchSlowerSeconds / 60} minutes shorter on some of the dates than on the median one, mostly where a line is closed for part of the year and buses replace its trains (not counted): " +
                    string.Join(", ", slower.OrderByDescending(s => s.Seconds - s.Best).Select(s => string.Create(CultureInfo.InvariantCulture, $"{Named(s.Uat, geography)} {s.Seconds / 60.0} instead of {s.Best / 60.0}"))) + ".");
            }

            withoutTrip[indicator.Id] = [.. without[NoValue.NoTrip].Concat(without[NoValue.FewDays]).Select(u => Named(u, geography))];
        }

        return (observations, withoutTrip);
    }

    /// <summary>Why a UAT has no value.</summary>
    private enum NoValue
    {
        NoStation,
        Itself,
        NoDestination,
        DestinationWithoutStation,
        NoTrip,
        FewDays,
    }

    private static string Reason(NoValue reason) => reason switch
    {
        NoValue.NoStation => "no station with passenger trains",
        NoValue.Itself => "is the destination",
        NoValue.NoDestination => "the register names no seat of its county",
        NoValue.DestinationWithoutStation => "the destination has no station",
        NoValue.NoTrip => "a station, but no trip on any of the dates",
        _ => "a trip on fewer than half of the dates",
    };

    /// <summary>How many, and which where they are few and do not go without saying.</summary>
    private static string Listed(NoValue reason, List<GeoEntity> uats, GeographyReference geography)
    {
        var count = uats.Count.ToString("N0", CultureInfo.InvariantCulture);
        return uats.Count > ListLimit || reason == NoValue.Itself ? count : $"{count}: {string.Join(", ", uats.Select(u => Named(u, geography)))}";
    }

    /// <summary>"Cernica (Ilfov)".</summary>
    private static string Named(GeoEntity uat, GeographyReference geography) => uat.ParentId is { } county ? $"{uat.Name} ({NameOf(geography, county)})" : uat.Name;

    private static string NameOf(GeographyReference geography, string id) => geography.Matcher.ById(id)?.Name ?? id;
}
