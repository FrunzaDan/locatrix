using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;

/// <summary>
/// The length of a longitude/latitude line on the GRS 80 ellipsoid (ETRS89, within a metre of WGS 84): each segment is
/// measured with the meridian and prime-vertical radii of curvature at its middle latitude. For the segments of a road
/// (metres to a few kilometres) the error is far below a metre per kilometre; EPSG:3035 (equal-area, not equidistant)
/// stretches or shrinks lengths in Romania by up to about 0.7 % depending on the direction, so it is not used for lengths.
/// </summary>
public static class RoadLength
{
    private const double A = 6378137.0;
    private const double InverseFlattening = 298.257222101;
    private static readonly double E2 = (2 - 1 / InverseFlattening) / InverseFlattening;

    /// <summary>The length in metres of a LineString or MultiLineString (any other geometry: the sum of its lines' parts; points and areas count 0).</summary>
    public static double Metres(Geometry lonLat)
    {
        ArgumentNullException.ThrowIfNull(lonLat);
        var total = 0.0;
        for (var i = 0; i < lonLat.NumGeometries; i++)
        {
            switch (lonLat.GetGeometryN(i))
            {
                case LineString line:
                    total += Line(line.CoordinateSequence);
                    break;
                case GeometryCollection collection when !ReferenceEquals(collection, lonLat):
                    total += Metres(collection);
                    break;
            }
        }

        return total;
    }

    /// <summary>The length in metres of one segment between two longitude/latitude points.</summary>
    public static double Segment(double lon1, double lat1, double lon2, double lat2)
    {
        var phi = (lat1 + lat2) / 2 * Math.PI / 180;
        var s = Math.Sin(phi);
        var w = Math.Sqrt(1 - E2 * s * s);
        var meridian = A * (1 - E2) / (w * w * w);
        var primeVertical = A / w;
        var dPhi = (lat2 - lat1) * Math.PI / 180;
        var dLambda = (lon2 - lon1) * Math.PI / 180;
        var north = meridian * dPhi;
        var east = primeVertical * Math.Cos(phi) * dLambda;
        return Math.Sqrt(north * north + east * east);
    }

    private static double Line(CoordinateSequence points)
    {
        var total = 0.0;
        for (var i = 1; i < points.Count; i++)
        {
            total += Segment(points.GetX(i - 1), points.GetY(i - 1), points.GetX(i), points.GetY(i));
        }

        return total;
    }
}
