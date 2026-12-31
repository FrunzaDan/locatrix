using System.Globalization;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The railway lines with the passenger trains scheduled on them on an average weekday, both directions together: the same
/// trains and the same rule as the train calls of <c>ro-rail-service</c> (<see cref="RailStations.WeekdayShare"/>), on the
/// tracks the trains are drawn along (ADR-0110, <see cref="RailTracks"/>). The lines are OpenStreetMap's: an ODbL layer (ADR-0018).
/// </summary>
public sealed class RailTrafficOverlayBuilder(OsmRailSource railways) : IOverlayBuilder, IRomaniaSpecific
{
    private const int ListLimit = 40;

    /// <summary>How often the pieces are looked for again without the points whose pieces had no track.</summary>
    private const int MaxRounds = 5;

    /// <summary>The classes, by the trains per weekday they start at.</summary>
    public static readonly IReadOnlyList<(double From, OverlayCategory Category)> Classes =
    [
        (0, new OverlayCategory("under-10", "Fewer than 10 trains")),
        (10, new OverlayCategory("10-20", "10 to 19 trains")),
        (20, new OverlayCategory("20-40", "20 to 39 trains")),
        (40, new OverlayCategory("40-80", "40 to 79 trains")),
        (80, new OverlayCategory("80-plus", "80 trains or more")),
    ];

    public string OverlayId => "ro-rail-traffic";

    /// <summary>The class of a number of trains; the number is rounded first, so 9.6 trains are "10 to 19".</summary>
    public static string ClassOf(double trains) =>
        Classes.Last(c => Math.Round(trains, MidpointRounding.AwayFromZero) >= c.From).Category.Value;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var network = await RailStations.LoadAsync(context.Raw, context.Issues, ct);
        var railway = await railways.LoadAsync(context.Geography.CountryCode, context.Raw, context.Issues, ct);
        context.RowsRead = network.Summary.TrainsRead;
        var graph = OsmRailSource.MainGraph(railway);
        var trains = Trains(network);
        var runs = trains.Select(t => new RailRun(t.Id, t.Points)).ToList();
        var extract = await context.Raw.GetAsync(OsmPoiSource.RawSource, railways.ExtractUrl(context.Geography.CountryCode), ct);
        var pieces = Pieces(graph, trains, await RailPlaces.FindOnceAsync(extract.Sha256, railway, graph, runs, network.Positions!, ct));
        var found = pieces.Where(p => p.Track.Published).ToList();
        var lines = new RailLines(graph, found.Select(p => p.Track.Route!), RailTrackLegs.LineTolerance);
        var names = network.Stations.ToDictionary(s => s.Code, s => s.Name, StringComparer.Ordinal);
        string Name(string code) => names.GetValueOrDefault(code) ?? RailStations.DisplayName(network.Positions![code].Name);
        string Ends(RailPiece piece) => $"{Name(piece.Track.Way.From)} – {Name(piece.Track.Way.To)}";

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var features = new List<OverlayFeature>();
        var used = new Dictionary<string, int>(StringComparer.Ordinal);
        // Busier lines last, so they are drawn on top.
        foreach (var line in RailTraffic.Lay(found, p => lines.Of(p.Track.Route!)).Where(l => l.TrainsPerWeekday > 0).OrderBy(l => l.TrainsPerWeekday))
        {
            var id = $"{line.Pieces[0].Track.Way.From}-{line.Pieces[0].Track.Way.To}";
            used[id] = used.GetValueOrDefault(id) + 1;
            features.Add(new OverlayFeature(used[id] == 1 ? id : $"{id}-{used[id]}", Ends(line.Pieces[0]),
                factory.CreateLineString([.. line.Points.Select(p => new Coordinate(p[0], p[1]))]),
                new Dictionary<string, object?>
                {
                    ["trainsPerWeekday"] = line.TrainsPerWeekday,
                    ["trainsClass"] = ClassOf(line.TrainsPerWeekday),
                    ["operators"] = string.Join("; ", line.Operators),
                    ["lengthKm"] = Math.Round(RailLines.Length(line.Points) / 1000, 1, MidpointRounding.AwayFromZero),
                }));
        }

        var missing = pieces.Where(p => !p.Track.Published).OrderByDescending(p => p.TrainsPerWeekday).ToList();
        var incomplete = missing.SelectMany(p => p.Track.Trains).Distinct(StringComparer.Ordinal).Count();
        context.Issues.Info("rail-traffic.pieces", string.Create(CultureInfo.InvariantCulture,
            $"{found.Count:N0} pieces of railway between two timing points, {found.Sum(p => p.Track.Way.Length) / 1000.0:N0} km by the timetables, drawn as {features.Count:N0} lines; by class: {string.Join(", ", Classes.Select(c => $"{c.Category.Label}: {features.Count(f => (string)f.Properties["trainsClass"]! == c.Category.Value):N0}"))}."));
        if (missing.Count > 0)
        {
            context.Issues.Warning("rail-traffic.no-track", string.Create(CultureInfo.InvariantCulture,
                $"{missing.Count:N0} pieces have no track whose length agrees with the timetables and are not on the map; {incomplete:N0} of {trains.Count:N0} trains use one: ")
                + string.Join("; ", missing.Take(ListLimit).Select(Ends)) + (missing.Count > ListLimit ? $"; … ({missing.Count - ListLimit} more)" : "") + ".", RailStations.StopsUrl);
        }

        var busiest = features.Count == 0 ? 1 : features.Max(f => (double)f.Properties["trainsPerWeekday"]!);
        var draft = new OverlayDraft(
            OverlayId,
            "Railway lines with their passenger trains",
            "Railway lines with the passenger trains scheduled on each piece of line on an average weekday, both directions together, from the timetables of the railway operators published by Informatică Feroviară on data.gov.ro. The lines are drawn as mapped in OpenStreetMap. A separate layer under the Open Database License (ODbL): © OpenStreetMap contributors.",
            Categories.Transport,
            OverlayGeometry.Line,
            [SourceRegistry.OpenStreetMap.Id, .. network.SourceIds],
            network.Period.Replace('-', '–'),
            [
                new OverlayProperty("trainsPerWeekday", "Trains per weekday (average, both directions)", OverlayPropertyKind.Number, "trains", 1),
                new OverlayProperty("trainsClass", "Trains per weekday", OverlayPropertyKind.Text),
                new OverlayProperty("operators", "Operators", OverlayPropertyKind.Text),
                new OverlayProperty("lengthKm", "Length of the line drawn", OverlayPropertyKind.Number, "km", 1),
            ],
            new OverlayStyle(ColorBy: "trainsClass", Categories: [.. Classes.Select(c => c.Category)],
                SizeBy: "trainsPerWeekday", SizeDomain: [0, Math.Ceiling(busiest)], Ordered: true, Icon: "train"),
            [railways.ExtractUrl(context.Geography.CountryCode), .. network.SourceUrls],
            network.RetrievedAt,
            network.SourceUpdatedAt,
            [
                string.Create(CultureInfo.InvariantCulture,
                    $"Timetable {network.Period.Replace('-', '–')}, valid from {network.ValidFrom:yyyy-MM-dd} to {network.ValidTo:yyyy-MM-dd}, of the operators: {string.Join(", ", network.Operators)}. Operators without a timetable for this year on data.gov.ro are not included."),
                string.Create(CultureInfo.InvariantCulture,
                    $"Trains per weekday: for each train, the share of the {network.Weekdays} Monday–Friday dates of the timetable on which its calendar says it runs, summed over the trains that pass, in both directions. It is an average weekday: seasonal trains count for the part of the year they run, and public holidays are not treated apart."),
                "Only scheduled passenger trains are counted. Freight trains, empty runs and extra trains are not in these timetables, so a line with few trains here may still be busy.",
                "Road vehicles replacing trains (services numbered \"Auto…\") and trains without a usable calendar are not counted; see the update report.",
                "Each piece of line runs between two timing points of the timetables and has their names. Where two pieces share the rails near a junction, the shared part is drawn once, with the trains of both and the name of the busier one. The track of a piece is the shortest one in OpenStreetMap that joins the points, and it is shown only when its length agrees with the timetable's.",
                string.Create(CultureInfo.InvariantCulture,
                    $"Pieces without such a track are missing: {missing.Count}, used by {incomplete} of the {trains.Count} trains, so a gap in a line does not mean that no train runs there. The update report lists them."),
                string.Create(CultureInfo.InvariantCulture,
                    $"The lines come from the OpenStreetMap extract of {railway.Header.ReplicationTimestamp:yyyy-MM-dd} by Geofabrik, simplified by Clar to about {RailTrackLegs.LineTolerance:0} m. Of two tracks side by side one is drawn."),
            ],
            Decimals: 5,
            Licence: OsmLayers.Licence);
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The trains counted, as <see cref="RailStations.Aggregate"/> counts them, with their share of a weekday.</summary>
    public static IReadOnlyList<CountedTrain> Trains(RailNetwork network)
    {
        ArgumentNullException.ThrowIfNull(network);
        var trains = new List<CountedTrain>();
        foreach (var (name, _, _, timetable) in network.Timetables ?? [])
        {
            var weekdays = timetable.Weekdays().ToList();
            trains.AddRange(timetable.Trains.Where(t => t.Points is not null && RailStations.Counts(t, timetable))
                .Select(t => new CountedTrain($"{name}|{t.Number}", name, t.Points!, RailStations.WeekdayShare(t, weekdays))));
        }

        return trains;
    }

    /// <summary>
    /// The pieces of line with their trains and tracks. Points that lead a route astray, found between passenger stops, are
    /// left out. So is a point whose pieces do not agree with the timetable: the piece from the point before it to the point
    /// after it often does. A point where trains start or end stays, else those trains would be missing beside it unseen.
    /// </summary>
    public static IReadOnlyList<RailPiece> Pieces(RailGraph graph, IReadOnlyList<CountedTrain> trains, RailStationPlaces places)
    {
        ArgumentNullException.ThrowIfNull(trains);
        ArgumentNullException.ThrowIfNull(places);
        var leftOut = RailTracks.Find(graph, [.. trains.Select(t => new RailRun(t.Id, t.Points))], places)
            .Where(t => t.Published).SelectMany(t => t.Way.Codes.Except(t.Passed)).ToHashSet(StringComparer.Ordinal);
        var ends = trains.SelectMany(t => (string[])[t.Points[0].Code, t.Points[^1].Code]).ToHashSet(StringComparer.Ordinal);
        var operators = trains.DistinctBy(t => t.Id).ToDictionary(t => t.Id, t => t.Operator, StringComparer.Ordinal);
        for (var round = 1; ; round++)
        {
            var runs = RailTraffic.Refine(trains, code => leftOut.Contains(code) || !places.Positions.ContainsKey(code));
            var tracks = RailTracks.Find(graph, runs, places);
            var astray = tracks.Where(t => !t.Published).SelectMany(t => (string[])[t.Way.From, t.Way.To])
                .CountBy(code => code, StringComparer.Ordinal).ToDictionary(StringComparer.Ordinal);
            var worst = tracks.Where(t => !t.Published)
                .Select(t => ((string[])[t.Way.From, t.Way.To]).Where(c => !ends.Contains(c)).OrderByDescending(c => astray[c]).FirstOrDefault())
                .OfType<string>().ToList();
            if (round == MaxRounds || worst.Count == 0)
            {
                return RailTraffic.Count(runs, tracks, operators);
            }

            leftOut.UnionWith(worst);
        }
    }
}
