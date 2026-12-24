using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// Railway stations with scheduled passenger trains in the current timetable year (<see cref="RailStations"/>): the
/// stations of the operators' timetables on data.gov.ro, placed at the GTFS exporter's positions (matched by station
/// code), with the operators, the trains calling in the year and the average train calls on a weekday, and the UAT
/// found by Locatrix (<see cref="LowestLevelPlacing"/>). The positions of stretches that disagree with the railway length are
/// checked against OpenStreetMap's stations (<see cref="CheckWithOsm"/>): the result goes to the build report only, and
/// no OSM coordinate is published (that would make the layer ODbL, ADR-0018).
/// </summary>
public sealed class RailStationsOverlayBuilder(LowestLevelPlacing placing, OsmPoiSource osm) : IOverlayBuilder, IRomaniaSpecific
{
    /// <summary>An OSM station of the same name farther than this from the exporter's position is not taken as the same station.</summary>
    public const double SameNameWithinKm = 30;

    public string OverlayId => "ro-rail-stations";

    /// <summary>One end of a suspect stretch: its distance to the nearest OSM station of the same name, when there is one within <see cref="SameNameWithinKm"/>.</summary>
    public sealed record OsmEnd(RailStopPoint Stop, double? OsmKm, string? OsmName, double? OsmLongitude, double? OsmLatitude);

    /// <summary>
    /// A suspect stretch checked against OSM: each end's distance to OSM's station of the same name, the straight line
    /// between the two OSM stations and whether it fits the railway length (<see cref="OsmAgreesWithKm"/>).
    /// </summary>
    public sealed record OsmCheck(OsmEnd From, OsmEnd To, double RailKm, double StraightKm, double? OsmStraightKm)
    {
        /// <summary>Both ends found in OSM, and OSM's straight line is no more than the suspect margin longer than the railway.</summary>
        public bool OsmAgreesWithKm => OsmStraightKm is { } km && km <= RailKm + RailStations.SuspectExcessKm;

        /// <summary>The end whose exporter position is farther from OSM's station of its name (null unless both are found).</summary>
        public OsmEnd? Misplaced => From.OsmKm is { } a && To.OsmKm is { } b ? (a >= b ? From : To) : null;
    }

    /// <summary>
    /// Checks each suspect stretch against OSM's <c>railway=station|halt</c> points (name, longitude, latitude): names are
    /// compared by <see cref="RailStations.BaseName"/> after leading "Halta"/"Gara" words, the nearest of that name within
    /// <see cref="SameNameWithinKm"/> is taken. Public for tests.
    /// </summary>
    public static List<OsmCheck> CheckWithOsm(
        IEnumerable<(RailStopPoint From, RailStopPoint To, double RailKm, double StraightKm)> suspect,
        IReadOnlyList<(string Name, double Longitude, double Latitude)> osmStations)
    {
        ArgumentNullException.ThrowIfNull(suspect);
        ArgumentNullException.ThrowIfNull(osmStations);
        var byName = osmStations.GroupBy(s => OsmBaseName(s.Name), StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.ToList(), StringComparer.Ordinal);
        OsmEnd End(RailStopPoint stop)
        {
            var nearest = byName.TryGetValue(OsmBaseName(stop.Name), out var same)
                ? same.Select(o => (Station: o, Km: RailStations.DistanceKm(stop, new RailStopPoint("", o.Name, "", o.Longitude, o.Latitude)))).MinBy(x => x.Km)
                : default;
            return nearest.Station.Name is not null && nearest.Km <= SameNameWithinKm
                ? new OsmEnd(stop, nearest.Km, nearest.Station.Name, nearest.Station.Longitude, nearest.Station.Latitude)
                : new OsmEnd(stop, null, null, null, null);
        }

        return
        [
            .. suspect.Select(s =>
            {
                var from = End(s.From);
                var to = End(s.To);
                double? osmKm = from.OsmLongitude is { } x1 && to.OsmLongitude is { } x2
                    ? RailStations.DistanceKm(new RailStopPoint("", "", "", x1, from.OsmLatitude!.Value), new RailStopPoint("", "", "", x2, to.OsmLatitude!.Value))
                    : null;
                return new OsmCheck(from, to, s.RailKm, s.StraightKm, osmKm);
            }),
        ];
    }

    /// <summary>OSM's "Halta Azomureș" and the timetable's "Azomureș h." are both "AZOMURES".</summary>
    public static string OsmBaseName(string name)
    {
        var key = RailStations.BaseName(name);
        foreach (var word in (string[])["HALTA ", "GARA ", "STATIA "])
        {
            if (key.StartsWith(word, StringComparison.Ordinal) && key.Length > word.Length)
            {
                return key[word.Length..];
            }
        }

        return key;
    }

    /// <summary>The build report's words for one checked stretch.</summary>
    public static string Describe(OsmCheck check)
    {
        ArgumentNullException.ThrowIfNull(check);
        string End(OsmEnd end) => end.OsmKm is { } km
            ? string.Create(CultureInfo.InvariantCulture, $"{RailStations.DisplayName(end.Stop.Name)} {km:0.0} km from OSM's \"{end.OsmName}\"")
            : $"{RailStations.DisplayName(end.Stop.Name)} has no OSM station of that name within {SameNameWithinKm.ToString(CultureInfo.InvariantCulture)} km";
        var verdict = check.OsmStraightKm is not { } osmKm
            ? "not decided"
            : check.OsmAgreesWithKm
                ? $"OSM agrees with the railway km ({osmKm.ToString("0.0", CultureInfo.InvariantCulture)} km straight), so the exporter's position of {RailStations.DisplayName(check.Misplaced!.Stop.Name)} is the one off"
                : $"OSM does not fit the railway km either ({osmKm.ToString("0.0", CultureInfo.InvariantCulture)} km straight)";
        return string.Create(CultureInfo.InvariantCulture,
            $"{RailStations.DisplayName(check.From.Stop.Name)} – {RailStations.DisplayName(check.To.Stop.Name)} ({check.RailKm:0.0} km by rail, {check.StraightKm:0.0} km straight): {End(check.From)}; {End(check.To)}; {verdict}");
    }

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var network = await RailStations.LoadAsync(context.Raw, context.Issues, ct);
        if (network.Suspect is { Count: > 0 } suspect)
        {
            var snapshot = await osm.LoadAsync(context.Raw, context.Geography, context.Issues, ct);
            var stations = snapshot.Pois
                .Select(p => p.Poi)
                .Where(p => p.Tags.TryGetValue("railway", out var r) && r is "station" or "halt" && p.Tags.ContainsKey("name"))
                .Select(p => (Name: p.Tags["name"], Longitude: p.Location.X, Latitude: p.Location.Y))
                .ToList();
            var checks = CheckWithOsm(suspect, stations);
            context.Issues.Warning("rail.position-osm",
                $"The {checks.Count} stretches whose positions disagree with the railway km, checked against {stations.Count} OpenStreetMap railway=station/halt points (extract of {snapshot.SnapshotDate}; report only, no OSM position is used on the map): " +
                string.Join("; ", checks.Select(Describe)) + ".",
                snapshot.ExtractUrl);
        }

        context.RowsRead = network.Summary.TrainsRead;
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var outside = 0;
        var features = new List<OverlayFeature>();
        foreach (var station in network.Stations.Where(s => s.Point is not null))
        {
            var point = factory.CreatePoint(new Coordinate(station.Point!.Longitude, station.Point.Latitude));
            var properties = new Dictionary<string, object?>
            {
                ["code"] = station.Code,
                ["operators"] = string.Join("; ", station.Operators),
                ["trainsPerWeekday"] = station.TrainsPerWeekday,
                ["trains"] = station.Trains,
            };
            if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
            {
                outside++;
            }

            features.Add(new OverlayFeature(station.Code, station.Name, point, properties));
        }

        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "stations", RailStations.StopsUrl);
        var busiest = features.Count == 0 ? 1 : features.Max(f => (double)f.Properties["trainsPerWeekday"]!);
        var draft = new OverlayDraft(
            OverlayId,
            "Railway stations with passenger trains",
            "Railway stations and halts where passenger trains are scheduled to stop, from the timetables of the railway operators published by Informatică Feroviară on data.gov.ro, with the trains calling there on an average weekday.",
            Categories.Transport,
            OverlayGeometry.Point,
            network.SourceIds,
            network.Period.Replace('-', '–'),
            [
                new OverlayProperty("trainsPerWeekday", "Train calls per weekday (average)", OverlayPropertyKind.Number, "trains", 1),
                new OverlayProperty("trains", "Different trains in the timetable year", OverlayPropertyKind.Number, "trains", 0),
                new OverlayProperty("operators", "Operators", OverlayPropertyKind.Text),
                new OverlayProperty("code", "Station code (timetable)", OverlayPropertyKind.Text),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
            ],
            new OverlayStyle(SizeBy: "trainsPerWeekday", SizeDomain: [0, Math.Ceiling(busiest)]),
            network.SourceUrls,
            network.RetrievedAt,
            network.SourceUpdatedAt,
            [.. Notes(network), "Each station's municipality (UAT) is found by Clar in ANCPI's UAT polygons; stations abroad (border and cross-border stations) have none."],
            Decimals: 5);

        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The note on the calendars' days, for everything read from them.</summary>
    public const string CalendarNote =
        "The calendar's weekdays are read as Monday to Sunday from the lowest bit (Monday) upward; the timetables' own entries of single dates confirm it (Sundays for the Sunday bit, Fridays for the Friday bit). Its other bits are not documented and not used.";

    /// <summary>The note on what is left out of the timetables.</summary>
    public const string LeftOutNote =
        "Road vehicles replacing trains (services numbered \"Auto…\") and trains without a usable calendar are not counted; see the update report.";

    /// <summary>The note on where the stations' positions come from.</summary>
    public const string PositionsNote =
        "Station positions come from the data.gov.ro GTFS exporter by Vasile Coțovanu (https://github.com/vasile/data.gov.ro-gtfs-exporter, MIT License), matched by station code. Stations it does not place, and stretches whose positions disagree with the railway length, are listed in the update report.";

    /// <summary>The note on the timetable's year, dates and operators.</summary>
    public static string TimetableNote(RailNetwork network)
    {
        ArgumentNullException.ThrowIfNull(network);
        return string.Create(CultureInfo.InvariantCulture,
            $"Timetable {network.Period.Replace('-', '–')}, valid from {network.ValidFrom:yyyy-MM-dd} to {network.ValidTo:yyyy-MM-dd}, of the operators: {string.Join(", ", network.Operators)}. Operators without a timetable for this year on data.gov.ro are not included.");
    }

    /// <summary>The notes the overlay and the per-UAT dataset share: what is counted, how, and from where.</summary>
    public static IReadOnlyList<string> Notes(RailNetwork network)
    {
        ArgumentNullException.ThrowIfNull(network);
        return
        [
            TimetableNote(network),
            "A station is counted when at least one train is scheduled to stop there for passengers (stop type \"C\", or \"A\", which the timetables use only at large stations) or starts or ends there. Technical stops and stations passed without stopping are not counted.",
            string.Create(CultureInfo.InvariantCulture,
                $"Train calls per weekday: for each train, the share of the {network.Weekdays} Monday–Friday dates of the timetable on which its calendar says it runs, summed over the trains stopping at the station. It is an average weekday: seasonal trains count for the part of the year they run, and public holidays are not treated apart."),
            CalendarNote,
            LeftOutNote,
            PositionsNote,
        ];
    }
}
