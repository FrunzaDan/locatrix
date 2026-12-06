namespace Locatrix.BusinessLogic.Core.Tiles;

/// <summary>
/// Web Mercator tile arithmetic. "World" coordinates run from 0 to 1 across the map, x eastwards from 180° W and
/// y downwards from the north edge (85.0511° N), so tile (z, x, y) covers [x, x + 1] × [y, y + 1] / 2^z.
/// </summary>
public static class TileMath
{
    /// <summary>The latitude limit of Web Mercator (the map is square).</summary>
    public const double MaxLatitude = 85.0511287798066;

    public static double WorldX(double longitude) => (longitude + 180.0) / 360.0;

    public static double WorldY(double latitude)
    {
        var lat = Math.Clamp(latitude, -MaxLatitude, MaxLatitude) * Math.PI / 180.0;
        return (1.0 - (Math.Log(Math.Tan(lat) + (1.0 / Math.Cos(lat))) / Math.PI)) / 2.0;
    }

    public static double Longitude(double worldX) => (worldX * 360.0) - 180.0;

    public static double Latitude(double worldY) => Math.Atan(Math.Sinh(Math.PI * (1.0 - (2.0 * worldY)))) * 180.0 / Math.PI;

    /// <summary>
    /// The PMTiles v3 tile id: the position on the Hilbert curve of zoom <paramref name="z"/>, after all tiles of
    /// the lower zooms (spec §4.1: z0 = 0; z1 (0,0) = 1 … (1,0) = 4).
    /// </summary>
    public static ulong TileId(int z, long x, long y)
    {
        ArgumentOutOfRangeException.ThrowIfGreaterThan(z, 31);
        var n = 1L << z;
        if (x < 0 || y < 0 || x >= n || y >= n)
        {
            throw new ArgumentOutOfRangeException(nameof(x), $"Tile {z}/{x}/{y} is outside the zoom level.");
        }

        // Tiles of every lower zoom: (4^z − 1) / 3.
        var acc = ((1UL << (2 * z)) - 1) / 3;
        ulong d = 0;
        for (var s = n / 2; s > 0; s /= 2)
        {
            var rx = (x & s) > 0 ? 1L : 0L;
            var ry = (y & s) > 0 ? 1L : 0L;
            d += (ulong)(s * s * ((3 * rx) ^ ry));
            if (ry == 0)
            {
                if (rx == 1)
                {
                    x = s - 1 - (x & (s - 1));
                    y = s - 1 - (y & (s - 1));
                }

                (x, y) = (y, x);
            }
        }

        return acc + d;
    }
}
