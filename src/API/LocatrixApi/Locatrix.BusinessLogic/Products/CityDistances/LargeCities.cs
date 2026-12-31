using System.Globalization;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Products.CityDistances;

/// <summary>A large city: its code in the dataset (1 is the largest), the place, its short name, residents and centre.</summary>
public sealed record LargeCity(int Code, string PlaceId, string Name, double Residents, double Longitude, double Latitude);

/// <summary>The large cities of a country and the distance to the nearest of them (ADR-0146). Pure.</summary>
public static class LargeCities
{
    private const double EarthRadiusKm = 6371.0088;

    /// <summary>
    /// The places with at least <paramref name="atLeast"/> residents, the most residents first (then by id), numbered from
    /// 1. None, or one without a centre, throws: every distance would be to the wrong city.
    /// </summary>
    public static IReadOnlyList<LargeCity> Find(
        IEnumerable<GeoEntity> places, IReadOnlyDictionary<string, double> residents, IReadOnlyDictionary<string, double[]> centres, int atLeast)
    {
        ArgumentNullException.ThrowIfNull(places);
        ArgumentNullException.ThrowIfNull(residents);
        ArgumentNullException.ThrowIfNull(centres);
        var cities = places.Where(p => residents.TryGetValue(p.Id, out var n) && n >= atLeast)
            .OrderByDescending(p => residents[p.Id]).ThenBy(p => p.Id, StringComparer.Ordinal)
            .Select((p, i) => centres.TryGetValue(p.Id, out var at)
                ? new LargeCity(i + 1, p.Id, ShortName(p), residents[p.Id], at[0], at[1])
                : throw new InvalidDataException($"The large city {p.Id} ({p.Name}) has no centre; no distance can be computed."))
            .ToList();
        return cities.Count > 0
            ? cities
            : throw new InvalidDataException(string.Create(CultureInfo.InvariantCulture, $"No place has at least {atLeast:N0} residents: there is no large city to measure from."));
    }

    /// <summary>The nearest city to a point and the kilometres to it, unrounded; of two equally near, the larger.</summary>
    public static (LargeCity City, double Km) Nearest(double longitude, double latitude, IReadOnlyList<LargeCity> cities)
    {
        ArgumentNullException.ThrowIfNull(cities);
        return cities.Select(c => (City: c, Km: Km(longitude, latitude, c.Longitude, c.Latitude))).MinBy(c => c.Km);
    }

    /// <summary>The great-circle distance between two points, on a sphere of the Earth's mean radius (haversine).</summary>
    public static double Km(double longitudeA, double latitudeA, double longitudeB, double latitudeB)
    {
        static double Radians(double degrees) => degrees * Math.PI / 180;
        var sinLat = Math.Sin(Radians(latitudeB - latitudeA) / 2);
        var sinLon = Math.Sin(Radians(longitudeB - longitudeA) / 2);
        var h = (sinLat * sinLat) + (Math.Cos(Radians(latitudeA)) * Math.Cos(Radians(latitudeB)) * sinLon * sinLon);
        return 2 * EarthRadiusKm * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>The name without the word for the place's kind at its start, as the web app's <c>withoutKind</c> says it.</summary>
    public static string ShortName(GeoEntity place)
    {
        ArgumentNullException.ThrowIfNull(place);
        var words = place.Name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return place.Kind is { Length: > 0 } kind && words.Length > 1
            && NameNormalizer.Key(words[0]).StartsWith(NameNormalizer.Key(kind), StringComparison.Ordinal)
                ? string.Join(' ', words[1..]) : place.Name;
    }
}
