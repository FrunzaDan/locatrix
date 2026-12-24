using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>A boarding place: its kind and whether it is the element that stands for the stop (see <see cref="OsmTransportStops"/>).</summary>
public sealed record StopClass(string Kind, bool Primary);

/// <summary>
/// Public-transport stops where passengers board, from OpenStreetMap, as one ODbL point overlay (ADR-0018). OSM maps
/// one stop several ways (a waiting place, a platform drawn as a line or area, the vehicle's stop position on the road
/// or track, the platforms of a station); this layer keeps one point per boarding place:
/// <list type="bullet">
/// <item>Bus (and trolleybus) stops: <c>highway=bus_stop</c> nodes; bus platforms not tagged so (lines, areas, nodes)
/// unless a bus-stop node with the same (or no) name lies within <see cref="Within"/> of them.</item>
/// <item>Tram stops: <c>railway=tram_stop</c> nodes; tram platforms unless such a node is near.</item>
/// <item>Train and metro: one point per <c>railway=station|halt</c> (a station area only if no station node with its
/// name is near); their platforms and stop positions are parts of the station and are left out.</item>
/// <item>Bus stations: <c>amenity=bus_station</c>, nodes first, areas when no node is near.</item>
/// </list>
/// Stop positions (<c>public_transport=stop_position</c>) are left out unless also tagged as a bus or tram stop. Two
/// bus-stop nodes are never merged: the two directions of a street are separate boarding places.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-osm-transport-stops-points</c>, ADR-0063).</param>
public sealed class OsmTransportStops(OsmPoiSource source, string countryCode) : IOverlayBuilder, ICountrySpecific
{
    public const string Bus = "bus";
    public const string Tram = "tram";
    public const string Train = "train";
    public const string Metro = "metro";
    public const string BusStation = "bus-station";

    public static readonly IReadOnlyList<OverlayCategory> Kinds =
    [
        new(Bus, "Bus or trolleybus stop"),
        new(Tram, "Tram stop"),
        new(Train, "Train station or halt"),
        new(Metro, "Metro station"),
        new(BusStation, "Bus station"),
    ];

    /// <summary>The id without its country's prefix ("-points" as every OpenStreetMap point layer).</summary>
    public const string LocalId = "osm-transport-stops-points";

    public string OverlayId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    /// <summary>Elements read from the extract for this layer (classified, or counted as left out, later).</summary>
    public static bool Matches(OsmTags tags) =>
        tags["highway"] is "bus_stop" or "platform"
        || tags["railway"] is "tram_stop" or "station" or "halt" or "platform"
        || tags["public_transport"] is "platform" or "stop_position"
        || tags.Is("amenity", "bus_station");

    /// <summary>The kind of boarding place an element is; null when it is left out (stop positions, rail platforms).</summary>
    public static StopClass? Classify(IReadOnlyDictionary<string, string> tags, OsmElementType type)
    {
        string? T(string key) => tags.TryGetValue(key, out var v) ? v : null;
        var node = type == OsmElementType.Node;
        var busStop = T("highway") == "bus_stop";
        var tramStop = T("railway") == "tram_stop";

        if (T("railway") is "station" or "halt")
        {
            return new StopClass(T("station") == "subway" || T("subway") == "yes" ? Metro : Train, node);
        }

        if (T("amenity") == "bus_station")
        {
            return new StopClass(BusStation, node);
        }

        if (busStop)
        {
            return new StopClass(Bus, node);
        }

        if (tramStop)
        {
            return new StopClass(Tram, node);
        }

        var platform = T("public_transport") == "platform" || T("highway") == "platform" || T("railway") == "platform";
        if (!platform)
        {
            return null; // a stop position, or a relation that matched on another tag
        }

        if (T("tram") == "yes")
        {
            return new StopClass(T("bus") == "yes" || T("trolleybus") == "yes" ? Bus : Tram, false);
        }

        if (T("railway") == "platform" || T("train") == "yes" || T("subway") == "yes" || T("light_rail") == "yes")
        {
            return T("bus") == "yes" || T("trolleybus") == "yes" ? new StopClass(Bus, false) : null;
        }

        return new StopClass(Bus, false);
    }

    /// <summary>How near (metres) a primary element must be for a platform or area of the same kind to be its duplicate.</summary>
    public static double Within(string kind) => kind switch
    {
        Bus => 30,
        Tram => 50,
        _ => 200,
    };

    /// <summary>
    /// Leaves out each secondary element (platform, area) that has a primary element of the same kind within
    /// <see cref="Within"/> metres whose name is the same, or where either has no name. Primaries are always kept.
    /// </summary>
    /// <returns>The kept elements, in input order, and the number left out.</returns>
    public static (List<(LocatedPoi Poi, StopClass Class)> Kept, int Duplicates) Deduplicate(IReadOnlyList<(LocatedPoi Poi, StopClass Class)> stops)
    {
        var primaries = new STRtree<(LocatedPoi Poi, StopClass Class)>();
        foreach (var s in stops.Where(s => s.Class.Primary))
        {
            primaries.Insert(s.Poi.Poi.Location.EnvelopeInternal, s);
        }

        primaries.Build();
        var kept = new List<(LocatedPoi, StopClass)>();
        var duplicates = 0;
        foreach (var s in stops)
        {
            if (!s.Class.Primary && HasPrimaryNear(s, primaries))
            {
                duplicates++;
                continue;
            }

            kept.Add(s);
        }

        return (kept, duplicates);
    }

    private static bool HasPrimaryNear((LocatedPoi Poi, StopClass Class) stop, STRtree<(LocatedPoi Poi, StopClass Class)> primaries)
    {
        var point = stop.Poi.Poi.Location;
        var metres = Within(stop.Class.Kind);
        var dLat = metres / 110_540.0;
        var dLon = metres / (111_320.0 * Math.Cos(point.Y * Math.PI / 180));
        var search = new Envelope(point.X - dLon, point.X + dLon, point.Y - dLat, point.Y + dLat);
        var name = NameKey(stop.Poi);
        return primaries.Query(search).Any(p =>
            p.Class.Kind == stop.Class.Kind
            && DistanceMetres(point, p.Poi.Poi.Location) <= metres
            && (name.Length == 0 || NameKey(p.Poi) is var other && (other.Length == 0 || other == name)));
    }

    private static string NameKey(LocatedPoi poi) => NameNormalizer.Key(OsmLayers.Tag(poi, "name"));

    /// <summary>Equirectangular distance: exact enough below a kilometre.</summary>
    public static double DistanceMetres(Point a, Point b)
    {
        var x = (b.X - a.X) * 111_320.0 * Math.Cos((a.Y + b.Y) / 2 * Math.PI / 180);
        var y = (b.Y - a.Y) * 110_540.0;
        return Math.Sqrt((x * x) + (y * y));
    }

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var snapshot = await source.LoadAsync(context.Raw, context.Geography, context.Issues, ct);
        var matched = snapshot.Pois.Where(p => MatchesTags(p.Poi.Tags)).ToList();
        context.RowsRead = matched.Count;
        var classified = matched.Select(p => (Poi: p, Class: Classify(p.Poi.Tags, p.Poi.Type))).ToList();
        var leftOut = classified.Where(c => c.Class is null).ToList();
        var unplaced = snapshot.Unplaced.Where(u => MatchesTags(u.Tags) && Classify(u.Tags, u.Type) is not null).ToList();
        var inside = OsmLayers.InsideCountry(classified.Where(c => c.Class is not null).Select(c => c.Poi).ToList(), unplaced, snapshot, context.Issues, "stops");
        var classes = classified.Where(c => c.Class is not null).ToDictionary(c => c.Poi.Poi.Key, c => c.Class!, StringComparer.Ordinal);
        var (stops, duplicates) = Deduplicate(inside.Select(p => (p, classes[p.Poi.Key])).ToList());

        context.Issues.Info("osm.summary",
            $"{OsmLayers.CountText(matched.Count)} elements read (bus stops, platforms, stop positions, stations); {OsmLayers.CountText(leftOut.Count)} left out as stop positions or train/metro platforms (parts of a station); " +
            $"{OsmLayers.CountText(duplicates)} platforms or station areas left out as duplicates of a nearby stop node; {OsmLayers.CountText(stops.Count)} stops published: " +
            string.Join(", ", Kinds.Select(k => $"{k.Label} {OsmLayers.CountText(stops.Count(s => s.Class.Kind == k.Value))}")) + ".",
            snapshot.ExtractUrl);

        var operators = OsmLayers.PublishableOperators(stops.Select(s => OsmLayers.Tag(s.Poi, "operator")));
        var withheld = stops.Count(s => OsmLayers.Tag(s.Poi, "operator") is { } o && !operators.Contains(o));
        if (withheld > 0)
        {
            context.Issues.Info("osm.operator-withheld",
                $"{withheld} operator values are not published: they name no company or public body and recur fewer than {OsmLayers.RecurringOperator} times, so they could be a person's name.");
        }

        var labels = Kinds.ToDictionary(k => k.Value, k => k.Label, StringComparer.Ordinal);
        var features = stops.Select(s =>
        {
            var properties = new Dictionary<string, object?>
            {
                ["kind"] = s.Class.Kind,
                ["routeRef"] = OsmLayers.Tag(s.Poi, "route_ref"),
                ["operator"] = OsmLayers.Tag(s.Poi, "operator") is { } o && operators.Contains(o) ? o : null,
            };
            OsmLayers.AddPlace(properties, s.Poi, context.Geography);
            return new OverlayFeature(s.Poi.Poi.Key, OsmLayers.Tag(s.Poi, "name") ?? $"Unnamed {labels[s.Class.Kind].ToLowerInvariant()}",
                s.Poi.Poi.Location, properties);
        }).ToList();

        var draft = new OverlayDraft(
            OverlayId,
            "Public transport stops (OpenStreetMap)",
            "Bus, trolleybus and tram stops, train and metro stations and bus stations, one point per boarding place, as mapped by OpenStreetMap's volunteers. A separate layer under the Open Database License (ODbL): © OpenStreetMap contributors.",
            Categories.Transport,
            OverlayGeometry.Point,
            [SourceRegistry.OpenStreetMap.Id],
            OsmLayers.Period(snapshot),
            [
                new OverlayProperty("kind", "Kind", OverlayPropertyKind.Text),
                new OverlayProperty("routeRef", "Routes (from OpenStreetMap)", OverlayPropertyKind.Text),
                new OverlayProperty("operator", "Operator", OverlayPropertyKind.Text),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
                OsmLayers.OsmProperty,
            ],
            new OverlayStyle(ColorBy: "kind", Categories: Kinds),
            [snapshot.ExtractUrl],
            snapshot.File.RetrievedAt,
            snapshot.SnapshotTime,
            [
                .. OsmLayers.SourceNotes(snapshot),
                OsmLayers.CoordinatesNote,
                "One point per boarding place: bus-stop and tram-stop nodes, plus platforms with no such node within 30 m (bus) or 50 m (tram) under the same or no name; one point per train or metro station or halt (their platforms and stop positions are parts of the station); bus stations. Stops on the two sides of a street are two boarding places.",
                "Routes are the route_ref tag as mapped (often missing or out of date); the operator is shown only when it names a company or public body, or recurs 3 or more times.",
            ],
            Decimals: 5,
            Licence: OsmLayers.Licence);

        return new OverlayBuildOutput(draft, features);
    }

    private static bool MatchesTags(IReadOnlyDictionary<string, string> tags)
    {
        string? T(string key) => tags.TryGetValue(key, out var v) ? v : null;
        return T("highway") is "bus_stop" or "platform"
            || T("railway") is "tram_stop" or "station" or "halt" or "platform"
            || T("public_transport") is "platform" or "stop_position"
            || T("amenity") == "bus_station";
    }
}
