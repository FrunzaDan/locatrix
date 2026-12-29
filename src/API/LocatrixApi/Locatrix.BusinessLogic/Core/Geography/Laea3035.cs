using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// ETRS89-extended / LAEA Europe (EPSG:3035), the equal-area projection of the European statistical grids: longitude and
/// latitude (ETRS89, within a metre of WGS 84 in Europe) to easting and northing in metres and back. Ellipsoidal formulas
/// of IOGP Guidance Note 7-2 (Lambert Azimuthal Equal Area, EPSG method 9820) on GRS 1980.
/// </summary>
public static class Laea3035
{
    private const double A = 6378137.0;
    private const double InverseFlattening = 298.257222101;
    private const double FalseEasting = 4321000.0;
    private const double FalseNorthing = 3210000.0;
    private const double Lon0 = 10.0 * Math.PI / 180;
    private const double Lat0 = 52.0 * Math.PI / 180;

    private static readonly double E2 = (2 - 1 / InverseFlattening) / InverseFlattening;
    private static readonly double E = Math.Sqrt(E2);
    private static readonly double QP = Q(Math.PI / 2);
    private static readonly double Beta0 = Math.Asin(Q(Lat0) / QP);
    private static readonly double Rq = A * Math.Sqrt(QP / 2);
    private static readonly double D = A * (Math.Cos(Lat0) / Math.Sqrt(1 - E2 * Math.Sin(Lat0) * Math.Sin(Lat0))) / (Rq * Math.Cos(Beta0));

    /// <summary>Longitude and latitude in degrees to (easting, northing) in metres.</summary>
    public static (double Easting, double Northing) Forward(double longitude, double latitude)
    {
        var lat = latitude * Math.PI / 180;
        var dLon = longitude * Math.PI / 180 - Lon0;
        var beta = Math.Asin(Q(lat) / QP);
        var b = Rq * Math.Sqrt(2 / (1 + Math.Sin(Beta0) * Math.Sin(beta) + Math.Cos(Beta0) * Math.Cos(beta) * Math.Cos(dLon)));
        return (
            FalseEasting + b * D * Math.Cos(beta) * Math.Sin(dLon),
            FalseNorthing + b / D * (Math.Cos(Beta0) * Math.Sin(beta) - Math.Sin(Beta0) * Math.Cos(beta) * Math.Cos(dLon)));
    }

    /// <summary>Easting and northing in metres to (longitude, latitude) in degrees.</summary>
    public static (double Longitude, double Latitude) Inverse(double easting, double northing)
    {
        var x = easting - FalseEasting;
        var y = northing - FalseNorthing;
        var rho = Math.Sqrt(x / D * (x / D) + D * y * (D * y));
        if (rho == 0)
        {
            return (Lon0 * 180 / Math.PI, Lat0 * 180 / Math.PI);
        }

        var c = 2 * Math.Asin(rho / (2 * Rq));
        var beta = Math.Asin(Math.Cos(c) * Math.Sin(Beta0) + D * y * Math.Sin(c) * Math.Cos(Beta0) / rho);
        var lon = Lon0 + Math.Atan2(x * Math.Sin(c), D * rho * Math.Cos(Beta0) * Math.Cos(c) - D * D * y * Math.Sin(Beta0) * Math.Sin(c));
        var e4 = E2 * E2;
        var e6 = e4 * E2;
        var lat = beta
                  + (E2 / 3 + 31 * e4 / 180 + 517 * e6 / 5040) * Math.Sin(2 * beta)
                  + (23 * e4 / 360 + 251 * e6 / 3780) * Math.Sin(4 * beta)
                  + 761 * e6 / 45360 * Math.Sin(6 * beta);
        return (lon * 180 / Math.PI, lat * 180 / Math.PI);
    }

    /// <summary>A copy of a longitude/latitude geometry in EPSG:3035 metres.</summary>
    public static Geometry Project(Geometry geometry)
    {
        var copy = geometry.Copy();
        copy.Apply(new ForwardFilter());
        copy.GeometryChanged();
        return copy;
    }

    /// <summary>A copy of an EPSG:3035 geometry in longitude/latitude.</summary>
    public static Geometry Unproject(Geometry geometry)
    {
        ArgumentNullException.ThrowIfNull(geometry);
        var copy = geometry.Copy();
        copy.Apply(new InverseFilter());
        copy.GeometryChanged();
        return copy;
    }

    private sealed class InverseFilter : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq)
        {
            for (var i = 0; i < seq.Count; i++)
            {
                var (lon, lat) = Inverse(seq.GetX(i), seq.GetY(i));
                seq.SetX(i, lon);
                seq.SetY(i, lat);
            }
        }
    }

    private static double Q(double lat)
    {
        var s = Math.Sin(lat);
        return (1 - E2) * (s / (1 - E2 * s * s) - 1 / (2 * E) * Math.Log((1 - E * s) / (1 + E * s)));
    }

    private sealed class ForwardFilter : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq)
        {
            for (var i = 0; i < seq.Count; i++)
            {
                var (e, n) = Forward(seq.GetX(i), seq.GetY(i));
                seq.SetX(i, e);
                seq.SetY(i, n);
            }
        }
    }
}
