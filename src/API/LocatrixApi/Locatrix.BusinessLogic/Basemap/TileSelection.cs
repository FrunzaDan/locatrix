using Locatrix.BusinessLogic.Core.Tiles;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;

namespace Locatrix.BusinessLogic.Basemap;

/// <summary>A tile and its PMTiles id.</summary>
public readonly record struct TileRef(int Z, int X, int Y, ulong Id);

/// <summary>Which tiles of a zoom range a basemap extract keeps.</summary>
public static class TileSelection
{
    /// <summary>The tile columns and rows that intersect <paramref name="box"/> at zoom <paramref name="z"/>, inclusive.</summary>
    public static (int X0, int Y0, int X1, int Y1) Range(int z, GeoBox box)
    {
        var n = 1 << z;
        int Column(double worldX) => Math.Clamp((int)Math.Floor(worldX * n), 0, n - 1);
        return (Column(TileMath.WorldX(box.West)), Column(TileMath.WorldY(box.North)),
            Column(TileMath.WorldX(box.East)), Column(TileMath.WorldY(box.South)));
    }

    /// <summary>
    /// Every tile from <paramref name="minZoom"/> to <paramref name="maxZoom"/> that intersects the box and, when a
    /// mask is given, that the mask keeps; sorted by tile id (the order of a clustered archive).
    /// </summary>
    public static List<TileRef> InBox(GeoBox box, int minZoom, int maxZoom, RegionMask? mask = null)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(minZoom);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(maxZoom, 30);
        ArgumentOutOfRangeException.ThrowIfLessThan(maxZoom, minZoom);
        var tiles = new List<TileRef>();
        for (var z = minZoom; z <= maxZoom; z++)
        {
            var (x0, y0, x1, y1) = Range(z, box);
            for (var x = x0; x <= x1; x++)
            {
                for (var y = y0; y <= y1; y++)
                {
                    if (mask is null || mask.Keeps(z, x, y))
                    {
                        tiles.Add(new TileRef(z, x, y, TileMath.TileId(z, x, y)));
                    }
                }
            }
        }

        tiles.Sort((a, b) => a.Id.CompareTo(b.Id));
        return tiles;
    }
}

/// <summary>
/// Keeps every tile below <see cref="FromZoom"/>, and from there only the tiles that come within a margin of an
/// outline (the country). Works in Web Mercator world coordinates, where tiles are squares.
/// </summary>
public sealed class RegionMask
{
    /// <summary>Earth's equatorial circumference in km (WGS 84), the width of the Web Mercator world at the equator.</summary>
    private const double EquatorKm = 40_075.016686;

    private readonly IPreparedGeometry _area;
    private readonly GeometryFactory _factory;

    public int FromZoom { get; }

    public double MarginKm { get; }

    /// <param name="outline">Polygons in longitude/latitude degrees.</param>
    public RegionMask(Geometry outline, double marginKm, int fromZoom)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(marginKm);
        FromZoom = fromZoom;
        MarginKm = marginKm;
        _factory = outline.Factory;

        // A km in world units at the outline's middle latitude (the Mercator scale grows by 1 / cos(latitude)).
        var middle = outline.EnvelopeInternal.Centre.Y;
        var margin = marginKm / (EquatorKm * Math.Cos(middle * Math.PI / 180));
        var world = outline.Copy();
        world.Apply(new WorldFilter());
        world.GeometryChanged();
        var simplified = NetTopologySuite.Simplify.DouglasPeuckerSimplifier.Simplify(world, margin / 10);
        _area = PreparedGeometryFactory.Prepare(simplified.Buffer(margin, 4));
    }

    public bool Keeps(int z, int x, int y)
    {
        if (z < FromZoom)
        {
            return true;
        }

        var size = 1.0 / (1 << z);
        var tile = _factory.ToGeometry(new Envelope(x * size, (x + 1) * size, y * size, (y + 1) * size));
        return _area.Intersects(tile);
    }

    private sealed class WorldFilter : ICoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq, int i)
        {
            seq.SetX(i, TileMath.WorldX(seq.GetX(i)));
            seq.SetY(i, TileMath.WorldY(seq.GetY(i)));
        }
    }
}
