using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Sources.Usgs;

/// <summary>One event as read from the USGS FDSN event service (GeoJSON format).</summary>
public sealed record EarthquakeEvent(
    string Id, string Network, double Magnitude, string? MagnitudeType, DateTimeOffset Time, string? Place, string? Title,
    string? Url, string? Status, double Longitude, double Latitude, double? DepthKm);

/// <summary>
/// Earthquakes of magnitude 2.5 and above since 1900 inside the country's bounding box, from the USGS ComCat catalogue
/// (FDSN event web service). Only events whose preferred origin is authored by USGS (network "us") are published:
/// that is the part covered by the USGS public-domain statement. Events from other catalogues (e.g. ISC-GEM,
/// CC BY-SA 3.0) are left out and listed in the build report.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-earthquakes</c>, ADR-0063).</param>
public sealed class EarthquakesOverlayBuilder(LowestLevelPlacing placing, string countryCode) : IOverlayBuilder, IDeclaredOverlayProperties, ICountrySpecific
{
    /// <summary>The layer's properties, declared before it runs so point counts are checked at start-up (ADR-0045).</summary>
    public static readonly IReadOnlyList<OverlayProperty> Properties =
    [
        new OverlayProperty("magnitude", "Magnitude", OverlayPropertyKind.Number, Decimals: 1),
        new OverlayProperty("magnitudeType", "Magnitude type", OverlayPropertyKind.Text),
        new OverlayProperty("time", "Date and time (UTC)", OverlayPropertyKind.Date),
        new OverlayProperty("depthKm", "Depth", OverlayPropertyKind.Number, "km", 0),
        new OverlayProperty("place", "Location (USGS)", OverlayPropertyKind.Text),
        new OverlayProperty("url", "USGS event page", OverlayPropertyKind.Url),
        OsmLayers.MunicipalityProperty,
        OsmLayers.UatProperty,
    ];

    public IReadOnlyList<OverlayProperty> DeclaredProperties => Properties;

    public const string ServiceUrl = "https://earthquake.usgs.gov/fdsnws/event/1/query";
    private const string UsgsNetwork = "us";

    /// <summary>The service refuses queries above this many events.</summary>
    private const int ServiceLimit = 20000;

    /// <summary>The id without its country's prefix.</summary>
    public const string LocalId = "earthquakes";

    public string OverlayId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    public double MinMagnitude { get; init; } = 2.5;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var bbox = context.Bbox ?? throw new InvalidDataException("The country's bounding box is not known (county boundaries missing).");
        string Coord(double v) => v.ToString("0.##", CultureInfo.InvariantCulture);
        var west = Math.Floor(bbox[0] * 10) / 10;
        var south = Math.Floor(bbox[1] * 10) / 10;
        var east = Math.Ceiling(bbox[2] * 10) / 10;
        var north = Math.Ceiling(bbox[3] * 10) / 10;
        var url = $"{ServiceUrl}?format=geojson&eventtype=earthquake&starttime=1900-01-01&orderby=time-asc" +
                  $"&minmagnitude={Coord(MinMagnitude)}&minlatitude={Coord(south)}&maxlatitude={Coord(north)}" +
                  $"&minlongitude={Coord(west)}&maxlongitude={Coord(east)}";

        var file = await context.Raw.GetAsync("usgs", url, ct);
        var events = Parse(file.ReadAllBytes(), out var total);
        context.RowsRead = total;
        if (total > events.Count)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{total - events.Count} events have no magnitude and are not published.", url);
        }

        if (events.Count >= ServiceLimit)
        {
            throw new InvalidDataException($"The query returned {events.Count} events, the service maximum; results may be cut off.");
        }

        var excluded = events.Where(e => e.Network != UsgsNetwork).ToList();
        if (excluded.Count > 0)
        {
            context.Issues.Info("licence.excluded",
                $"{excluded.Count} events whose preferred origin comes from another catalogue ({string.Join(", ", excluded.Select(e => e.Network).Distinct().Order(StringComparer.Ordinal))}) are not published, because the USGS public-domain statement covers only USGS-authored data: " +
                string.Join("; ", excluded.Take(25).Select(e => $"{e.Time:yyyy-MM-dd} M{e.Magnitude.ToString("0.0", CultureInfo.InvariantCulture)}")) +
                (excluded.Count > 25 ? "; …" : ""), url);
        }

        var published = events.Where(e => e.Network == UsgsNetwork).ToList();
        if (published.Count == 0)
        {
            throw new InvalidDataException("No USGS-authored events in the response.");
        }

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var outside = 0;
        var features = published.Select(e =>
            {
                var point = factory.CreatePoint(new Coordinate(e.Longitude, e.Latitude));
                var properties = new Dictionary<string, object?>
                {
                    ["magnitude"] = e.Magnitude,
                    ["magnitudeType"] = e.MagnitudeType,
                    ["time"] = e.Time.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture),
                    ["depthKm"] = e.DepthKm is { } d ? Math.Round(d, 1, MidpointRounding.AwayFromZero) : null,
                    ["place"] = e.Place,
                    ["url"] = e.Url,
                };
                if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
                {
                    outside++;
                }

                return new OverlayFeature(e.Id, e.Title ?? $"M {e.Magnitude} earthquake", point, properties);
            })
            .ToList();
        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "earthquakes", CountryPacks.LowestLevelPolygonsOf(context.Country).SourceUrl);

        var first = published.Min(e => e.Time).Year;
        var last = published.Max(e => e.Time).Year;
        var draft = new OverlayDraft(
            OverlayId,
            "Earthquakes (magnitude 2.5 and above)",
            $"Earthquakes of magnitude {MinMagnitude.ToString("0.0", CultureInfo.InvariantCulture)} and above in and around the country since {first}, from the U.S. Geological Survey's earthquake catalogue (ComCat).",
            Categories.Hazards,
            OverlayGeometry.Point,
            [SourceRegistry.UsgsComcat.Id],
            first == last ? first.ToString(CultureInfo.InvariantCulture) : $"{first}–{last}",
            Properties,
            new OverlayStyle(SizeBy: "magnitude", SizeDomain: [MinMagnitude, 8]),
            [url],
            file.RetrievedAt,
            null,
            [
                "Events inside the bounding box of the country's county boundaries, so some lie in neighbouring countries or the Black Sea.",
                "The catalogue is not equally complete over time: before the 1970s only large events are listed, and small events are better recorded in recent decades.",
                $"Each event's municipality (UAT) is found by Clar in {context.Country.LowestLevelPolygonsName}; events outside every UAT (abroad, the sea) have none.",
                "Magnitudes are of different types (Mw, mb, ML…), as reported by USGS.",
                "Events whose main entry in ComCat (the \"preferred origin\") comes from another catalogue (for example ISC-GEM, licensed CC BY-SA 3.0) are not shown; see the update report.",
                "The map shows one year at a time, by the year of each event's time (UTC).",
            ],
            Decimals: 3,
            Time: new OverlayTime("time", OverlayTimeResolution.Year));

        return new OverlayBuildOutput(draft, features);
    }

    /// <param name="total">Events in the response, including those without a magnitude (not returned).</param>
    public static List<EarthquakeEvent> Parse(byte[] geojson, out int total)
    {
        using var doc = JsonDocument.Parse(geojson);
        var events = new List<EarthquakeEvent>();
        total = 0;
        foreach (var f in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            total++;
            var p = f.GetProperty("properties");
            var c = f.GetProperty("geometry").GetProperty("coordinates");
            if (p.GetProperty("mag").ValueKind != JsonValueKind.Number)
            {
                continue;
            }

            events.Add(new EarthquakeEvent(
                f.GetProperty("id").GetString()!,
                Text(p, "net") ?? "",
                p.GetProperty("mag").GetDouble(),
                Text(p, "magType"),
                DateTimeOffset.FromUnixTimeMilliseconds(p.GetProperty("time").GetInt64()),
                Text(p, "place"),
                Text(p, "title"),
                Text(p, "url"),
                Text(p, "status"),
                c[0].GetDouble(),
                c[1].GetDouble(),
                c.GetArrayLength() > 2 && c[2].ValueKind == JsonValueKind.Number ? c[2].GetDouble() : null));
        }

        return events;
    }

    private static string? Text(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
