using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// The Oblique Stereographic projection (EPSG method 9809, "Double Stereographic" in Esri files) on an ellipsoid:
/// formulas of IOGP Guidance Note 7-2 (conformal sphere of Roussilhe/Schreiber as EPSG gives them). Coordinates stay
/// on the projection's own datum; <see cref="Stereo70"/> adds the shift to WGS 84.
/// </summary>
public sealed class ObliqueStereographic
{
    private readonly double _e;
    private readonly double _e2;
    private readonly double _lon0;
    private readonly double _falseEasting;
    private readonly double _falseNorthing;
    private readonly double _n;
    private readonly double _c;
    private readonly double _chi0;
    private readonly double _twoRk0;

    /// <param name="a">Semi-major axis in metres.</param>
    /// <param name="inverseFlattening">1/f of the ellipsoid.</param>
    /// <param name="lat0">Latitude of the natural origin in degrees.</param>
    /// <param name="lon0">Longitude of the natural origin in degrees.</param>
    /// <param name="k0">Scale factor at the natural origin.</param>
    public ObliqueStereographic(double a, double inverseFlattening, double lat0, double lon0, double k0, double falseEasting, double falseNorthing)
    {
        _e2 = (2 - 1 / inverseFlattening) / inverseFlattening;
        _e = Math.Sqrt(_e2);
        _lon0 = lon0 * Math.PI / 180;
        _falseEasting = falseEasting;
        _falseNorthing = falseNorthing;
        var phi0 = lat0 * Math.PI / 180;
        var sin0 = Math.Sin(phi0);
        var rho0 = a * (1 - _e2) / Math.Pow(1 - _e2 * sin0 * sin0, 1.5);
        var nu0 = a / Math.Sqrt(1 - _e2 * sin0 * sin0);
        var r = Math.Sqrt(rho0 * nu0);
        _n = Math.Sqrt(1 + _e2 * Math.Pow(Math.Cos(phi0), 4) / (1 - _e2));
        var s1 = (1 + sin0) / (1 - sin0);
        var s2 = (1 - _e * sin0) / (1 + _e * sin0);
        var w1 = Math.Pow(s1 * Math.Pow(s2, _e), _n);
        var sinChi00 = (w1 - 1) / (w1 + 1);
        _c = (_n + sin0) * (1 - sinChi00) / ((_n - sin0) * (1 + sinChi00));
        var w2 = _c * w1;
        _chi0 = Math.Asin((w2 - 1) / (w2 + 1));
        _twoRk0 = 2 * r * k0;
    }

    /// <summary>Latitude and longitude in degrees (on the projection's datum) to (easting, northing) in metres.</summary>
    public (double Easting, double Northing) Forward(double latitude, double longitude)
    {
        var phi = latitude * Math.PI / 180;
        var lambda = _n * (longitude * Math.PI / 180 - _lon0) + _lon0;
        var sin = Math.Sin(phi);
        var sa = (1 + sin) / (1 - sin);
        var sb = (1 - _e * sin) / (1 + _e * sin);
        var w = _c * Math.Pow(sa * Math.Pow(sb, _e), _n);
        var chi = Math.Asin((w - 1) / (w + 1));
        var dl = lambda - _lon0;
        var b = 1 + Math.Sin(chi) * Math.Sin(_chi0) + Math.Cos(chi) * Math.Cos(_chi0) * Math.Cos(dl);
        return (
            _falseEasting + _twoRk0 * Math.Cos(chi) * Math.Sin(dl) / b,
            _falseNorthing + _twoRk0 * (Math.Sin(chi) * Math.Cos(_chi0) - Math.Cos(chi) * Math.Sin(_chi0) * Math.Cos(dl)) / b);
    }

    /// <summary>Easting and northing in metres to (latitude, longitude) in degrees on the projection's datum.</summary>
    public (double Latitude, double Longitude) Inverse(double easting, double northing)
    {
        var x = easting - _falseEasting;
        var y = northing - _falseNorthing;
        var g = _twoRk0 * Math.Tan(Math.PI / 4 - _chi0 / 2);
        var h = 2 * _twoRk0 * Math.Tan(_chi0) + g;
        var i = Math.Atan(x / (h + y));
        var j = Math.Atan(x / (g - y)) - i;
        var chi = _chi0 + 2 * Math.Atan((y - x * Math.Tan(j / 2)) / _twoRk0);
        var lambda = j + 2 * i + _lon0;
        var lon = (lambda - _lon0) / _n + _lon0;
        var sinChi = Math.Sin(chi);
        var psi = 0.5 * Math.Log((1 + sinChi) / (_c * (1 - sinChi))) / _n;
        var phi = 2 * Math.Atan(Math.Exp(psi)) - Math.PI / 2;
        for (var k = 0; k < 20; k++)
        {
            var s = Math.Sin(phi);
            var psiI = Math.Log(Math.Tan(phi / 2 + Math.PI / 4) * Math.Pow((1 - _e * s) / (1 + _e * s), _e / 2));
            var next = phi - (psiI - psi) * Math.Cos(phi) * (1 - _e2 * s * s) / (1 - _e2);
            var done = Math.Abs(next - phi) < 1e-14;
            phi = next;
            if (done)
            {
                break;
            }
        }

        return (phi * 180 / Math.PI, lon * 180 / Math.PI);
    }
}

/// <summary>
/// Pulkovo 1942(58) / Stereo70 (EPSG:3844), Romania's national grid, to WGS 84 longitude/latitude: the oblique
/// stereographic projection on the Krasovsky 1940 ellipsoid (origin 46° N 25° E, k0 0.99975, false easting and
/// northing 500,000 m), then the seven-parameter datum shift EPSG:15995 "Pulkovo 1942(58) to WGS 84 (19)" (coordinate
/// frame rotation, EPSG:9607; accuracy 3 m; parameters as on https://epsg.io/15995, checked 2026-12-04).
/// </summary>
public static class Stereo70
{
    private const double KrasovskyA = 6378245.0;
    private const double KrasovskyInverseFlattening = 298.3;
    private const double WgsA = 6378137.0;
    private const double WgsInverseFlattening = 298.257223563;
    private const double ArcSecond = Math.PI / 180 / 3600;

    // EPSG:15995 (coordinate frame rotation): translations in metres, rotations in arc-seconds, scale in ppm.
    private const double Tx = 2.329;
    private const double Ty = -147.042;
    private const double Tz = -92.08;
    private const double Rx = 0.309 * ArcSecond;
    private const double Ry = -0.325 * ArcSecond;
    private const double Rz = -0.497 * ArcSecond;
    private const double Scale = 1 + 5.69e-6;

    /// <summary>The projection alone, on the Pulkovo 1942(58) datum.</summary>
    public static readonly ObliqueStereographic Projection = new(KrasovskyA, KrasovskyInverseFlattening, 46, 25, 0.99975, 500000, 500000);

    /// <summary>Stereo70 easting and northing in metres to WGS 84 (longitude, latitude) in degrees.</summary>
    public static (double Longitude, double Latitude) ToWgs84(double easting, double northing)
    {
        var (lat, lon) = Projection.Inverse(easting, northing);
        var (x, y, z) = ToCartesian(lat, lon, KrasovskyA, KrasovskyInverseFlattening);
        // Coordinate frame rotation (EPSG:9607): the transpose of the position-vector rotation matrix.
        var x2 = Scale * (x + Rz * y - Ry * z) + Tx;
        var y2 = Scale * (-Rz * x + y + Rx * z) + Ty;
        var z2 = Scale * (Ry * x - Rx * y + z) + Tz;
        var (lat2, lon2) = ToGeodetic(x2, y2, z2, WgsA, WgsInverseFlattening);
        return (lon2, lat2);
    }

    /// <summary>A copy of a Stereo70 geometry in WGS 84 longitude/latitude.</summary>
    public static Geometry ToWgs84(Geometry geometry)
    {
        ArgumentNullException.ThrowIfNull(geometry);
        var copy = geometry.Copy();
        copy.Apply(new Wgs84Filter());
        copy.GeometryChanged();
        return copy;
    }

    private static (double X, double Y, double Z) ToCartesian(double latitude, double longitude, double a, double inverseFlattening)
    {
        var e2 = (2 - 1 / inverseFlattening) / inverseFlattening;
        var phi = latitude * Math.PI / 180;
        var lambda = longitude * Math.PI / 180;
        var nu = a / Math.Sqrt(1 - e2 * Math.Sin(phi) * Math.Sin(phi));
        return (nu * Math.Cos(phi) * Math.Cos(lambda), nu * Math.Cos(phi) * Math.Sin(lambda), (1 - e2) * nu * Math.Sin(phi));
    }

    private static (double Latitude, double Longitude) ToGeodetic(double x, double y, double z, double a, double inverseFlattening)
    {
        var e2 = (2 - 1 / inverseFlattening) / inverseFlattening;
        var p = Math.Sqrt(x * x + y * y);
        var phi = Math.Atan2(z, p * (1 - e2));
        for (var i = 0; i < 10; i++)
        {
            var nu = a / Math.Sqrt(1 - e2 * Math.Sin(phi) * Math.Sin(phi));
            phi = Math.Atan2(z + e2 * nu * Math.Sin(phi), p);
        }

        return (phi * 180 / Math.PI, Math.Atan2(y, x) * 180 / Math.PI);
    }

    private sealed class Wgs84Filter : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq)
        {
            for (var i = 0; i < seq.Count; i++)
            {
                var (lon, lat) = ToWgs84(seq.GetX(i), seq.GetY(i));
                seq.SetX(i, lon);
                seq.SetY(i, lat);
            }
        }
    }
}
