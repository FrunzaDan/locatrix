namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>Distances on a sphere of the mean Earth radius: good to 0.3%, far below what the length check allows.</summary>
public static class Geodesy
{
    private const double Radius = 6371008.8;

    /// <summary>Metres of one degree of latitude.</summary>
    public const double MetresPerDegree = Radius * Math.PI / 180;

    /// <summary>Great-circle distance in metres.</summary>
    public static double Metres(double longitudeA, double latitudeA, double longitudeB, double latitudeB)
    {
        static double Radians(double degrees) => degrees * Math.PI / 180;
        var sinLat = Math.Sin(Radians(latitudeB - latitudeA) / 2);
        var sinLon = Math.Sin(Radians(longitudeB - longitudeA) / 2);
        var h = (sinLat * sinLat) + (Math.Cos(Radians(latitudeA)) * Math.Cos(Radians(latitudeB)) * sinLon * sinLon);
        return 2 * Radius * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>
    /// The metres from a point to the nearest place of a short straight piece, and how far along the piece it lies (0 to 1);
    /// computed on a plane, exact enough over the few kilometres between two nodes of a track.
    /// </summary>
    public static (double Metres, double Along) MetresToSegment(
        double longitude, double latitude, double fromLongitude, double fromLatitude, double toLongitude, double toLatitude)
    {
        var scale = Math.Cos(latitude * Math.PI / 180);
        double dx = (toLongitude - fromLongitude) * scale, dy = toLatitude - fromLatitude;
        double px = (longitude - fromLongitude) * scale, py = latitude - fromLatitude;
        var square = (dx * dx) + (dy * dy);
        var along = square == 0 ? 0 : Math.Clamp(((px * dx) + (py * dy)) / square, 0, 1);
        return (Metres(longitude, latitude, fromLongitude + ((toLongitude - fromLongitude) * along), fromLatitude + ((toLatitude - fromLatitude) * along)), along);
    }
}
