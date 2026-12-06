using Locatrix.BusinessLogic.Core.Tiles;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Precision;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>
/// The tiles of one zoom, built incrementally: polygons are added one at a time (already simplified for the zoom, in
/// world coordinates), cut into the tiles they touch, and kept per tile and depth class. Each tile is then written as at
/// most one MVT feature per class (a multipolygon): the classes do not overlap, so nothing needs merging, and a tile of
/// thousands of small areas stays small. Not thread-safe: one accumulator per zoom and partition cell.
/// </summary>
public sealed class FloodTileAccumulator(int zoom)
{
    private readonly Dictionary<(int X, int Y), List<Polygon>[]> _tiles = [];

    public int Zoom { get; } = zoom;

    public int TileCount => _tiles.Count;

    /// <summary>Adds a polygon that lies inside tile (<paramref name="level"/>, x, y) plus its buffer.</summary>
    public void Add(byte depth, Polygon polygon, int level, long x, long y)
    {
        FloodTiler.Clip(polygon, level, x, y, Zoom, (tx, ty, piece) =>
        {
            if (!_tiles.TryGetValue((tx, ty), out var byDepth))
            {
                _tiles[(tx, ty)] = byDepth = new List<Polygon>[FloodZonesSource.Depths.Count + 1];
            }

            (byDepth[depth] ??= []).AddRange(FloodTiler.Valid(piece));
        });
    }

    /// <summary>Adds a polygon anywhere in the world: it is cut from the smallest tile that holds it.</summary>
    public void Add(byte depth, Polygon polygon)
    {
        var (level, x, y) = FloodTiler.SmallestTileHolding(polygon.EnvelopeInternal, Zoom);
        Add(depth, polygon, level, x, y);
    }

    /// <summary>MVT bytes per tile; <paramref name="properties"/> gives each class feature's properties.</summary>
    public IEnumerable<((int Z, int X, int Y) Tile, byte[] Bytes)> Encode(
        string layer, Func<byte, IReadOnlyList<KeyValuePair<string, object>>> properties)
    {
        foreach (var ((x, y), byDepth) in _tiles)
        {
            var features = new List<TileFeature>();
            for (byte depth = 1; depth < byDepth.Length; depth++)
            {
                if (byDepth[depth] is { Count: > 0 } polygons)
                {
                    var tileUnits = polygons
                        .SelectMany(p => FloodTiler.OnGrid(FloodTiler.ToTile(p, Zoom, x, y)))
                        .SelectMany(FloodTiler.Drawable)
                        .ToArray();
                    features.Add(new TileFeature(FloodTiler.Factory.CreateMultiPolygon(tileUnits), properties(depth)));
                }
            }

            var bytes = MvtEncoder.EncodeTile(layer, features);
            if (bytes.Length > 0)
            {
                yield return ((Zoom, x, y), bytes);
            }
        }
    }
}

/// <summary>
/// Geometry helpers for the flood tiles (ADR-0016 conventions: Web Mercator world coordinates 0–1, extent 4,096, a
/// 64-unit buffer). Rings are simplified with Douglas–Peucker by one tile unit (a ring that collapses is dropped, which
/// removes areas smaller than about one unit at that zoom) and cut to tiles with Sutherland–Hodgman ring clipping: both
/// fast, and neither fails on invalid rings. Both can leave invalid polygons, though (rings crossing after
/// simplification, zero-width bridges along the box where a ring leaves and re-enters it), which the map's
/// triangulation fills wrongly; so every piece written to a tile is checked and repaired (<see cref="Valid"/>).
/// </summary>
public static class FloodTiler
{
    public const int Extent = MvtEncoder.DefaultExtent;
    public const int Buffer = 64;

    internal static readonly GeometryFactory Factory = new();

    private static readonly PrecisionModel GridModel = new(1.0);

    /// <summary>The polygon itself when it is valid; otherwise its repaired polygons (<see cref="GeometryFixer"/>).</summary>
    public static IEnumerable<Polygon> Valid(Polygon polygon) =>
        polygon.IsValid ? [polygon] : FloodShare.PolygonsOf(GeometryFixer.Fix(polygon)).Where(p => p.Area > 0);

    /// <summary>
    /// A polygon in tile units snapped to whole units, as the tile stores it. Rounding can make rings cross or touch (a
    /// hole within half a unit of its shell), which the map's triangulation fills wrongly; such polygons are snap-rounded
    /// with <see cref="GeometryPrecisionReducer"/> instead, which keeps them valid. Empty when nothing is left.
    /// </summary>
    public static IEnumerable<Polygon> OnGrid(Polygon tileUnits)
    {
        if (Rounded(tileUnits) is { IsValid: true } rounded)
        {
            return [rounded];
        }

        var reduced = GeometryPrecisionReducer.Reduce(tileUnits, GridModel);
        return FloodShare.PolygonsOf(reduced).Where(p => p.Area > 0);
    }

    private static Polygon? Rounded(Polygon polygon)
    {
        Coordinate[]? Ring(Coordinate[] ring)
        {
            var points = ring.Select(c => new Coordinate(Math.Round(c.X), Math.Round(c.Y))).ToArray();
            return points.Distinct().Count() >= 3 ? points : null;
        }

        if (Ring(polygon.ExteriorRing.Coordinates) is not { } shell)
        {
            return null;
        }

        var holes = new List<LinearRing>();
        foreach (var hole in polygon.InteriorRings)
        {
            if (Ring(hole.Coordinates) is not { } ring)
            {
                return null;
            }

            holes.Add(Factory.CreateLinearRing(ring));
        }

        return Factory.CreatePolygon(Factory.CreateLinearRing(shell), [.. holes]);
    }

    /// <summary>
    /// The most vertices one polygon of a tile may have. MapLibre GL JS triangulates each polygon of a feature in one
    /// vertex segment of at most 65,535 vertices and skips it with "Max vertices per segment is 65535" otherwise (seen at
    /// zoom 9 in the Danube Delta, 67,500); half of that leaves room for the outline the style may add.
    /// </summary>
    public const int MaxVertices = 32_768;

    /// <summary>
    /// The most rings (shell and holes) one polygon may have: MapLibre GL JS keeps the 500 largest rings of a polygon
    /// (<c>EARCUT_MAX_RINGS</c> in its fill bucket) and drops the rest, which would fill those holes.
    /// </summary>
    public const int MaxRings = 500;

    /// <summary>Coarser simplifications tried, in tile units, before a polygon is cut (8 units is a quarter pixel on a 512-px tile).</summary>
    private static readonly double[] CoarserTolerances = [2, 4, 8];

    private static bool Fits(Polygon p) => p.NumPoints <= MaxVertices && p.NumInteriorRings + 1 <= MaxRings;

    /// <summary>
    /// A tile polygon (in whole tile units) as polygons MapLibre can draw. One larger than <see cref="MaxVertices"/> or
    /// <see cref="MaxRings"/> is first simplified more coarsely (<see cref="CoarserTolerances"/>), which also drops holes
    /// smaller than the tolerance; only if that is not enough is it cut, because the map outlines every polygon and a
    /// cut shows as a line. A cut runs along a whole-unit line across the longer side of its box, again until each piece
    /// fits. A polygon under two units wide and high is left as it is.
    /// </summary>
    public static IEnumerable<Polygon> Drawable(Polygon tileUnits)
    {
        if (Fits(tileUnits))
        {
            return [tileUnits];
        }

        foreach (var tolerance in CoarserTolerances)
        {
            if (Simplify(tileUnits, tolerance) is not { } simpler)
            {
                return [];
            }

            var pieces = Valid(simpler).SelectMany(OnGrid).ToList();
            if (pieces.All(Fits))
            {
                return pieces;
            }
        }

        return Cut(tileUnits);
    }

    private static List<Polygon> Cut(Polygon tileUnits)
    {
        if (Fits(tileUnits))
        {
            return [tileUnits];
        }

        var box = tileUnits.EnvelopeInternal;
        var wide = box.Width >= box.Height;
        var cut = Math.Floor(wide ? (box.MinX + box.MaxX) / 2 : (box.MinY + box.MaxY) / 2);
        if (cut <= (wide ? box.MinX : box.MinY) || cut >= (wide ? box.MaxX : box.MaxY))
        {
            return [tileUnits];
        }

        Envelope[] halves = wide
            ? [new(box.MinX, cut, box.MinY, box.MaxY), new(cut, box.MaxX, box.MinY, box.MaxY)]
            : [new(box.MinX, box.MaxX, box.MinY, cut), new(box.MinX, box.MaxX, cut, box.MaxY)];
        return halves
            .Select(half => ClipToBox(tileUnits, half))
            .OfType<Polygon>()
            .SelectMany(Valid)
            .SelectMany(OnGrid)
            .SelectMany(Cut)
            .ToList();
    }

    /// <summary>One tile unit at zoom <paramref name="z"/>, in world coordinates.</summary>
    public static double Unit(int z) => 1.0 / ((double)(1L << z) * Extent);

    /// <summary>A longitude/latitude polygon in world coordinates.</summary>
    public static Polygon ToWorld(Polygon polygon) =>
        Factory.CreatePolygon(
            WorldRing(polygon.ExteriorRing.Coordinates),
            polygon.InteriorRings.Select(r => WorldRing(r.Coordinates)).ToArray());

    /// <summary>The tile's box in longitude/latitude, grown by <paramref name="buffer"/> tile units on each side.</summary>
    public static Envelope LonLatBox(int z, long x, long y, int buffer)
    {
        var size = 1.0 / (1L << z);
        var margin = buffer * Unit(z);
        return new Envelope(
            TileMath.Longitude((x * size) - margin), TileMath.Longitude(((x + 1) * size) + margin),
            TileMath.Latitude(((y + 1) * size) + margin), TileMath.Latitude((y * size) - margin));
    }

    /// <summary>Douglas–Peucker on every ring; null when the shell collapses (holes that collapse are dropped).</summary>
    public static Polygon? Simplify(Polygon polygon, double tolerance)
    {
        var shell = SimplifyRing(polygon.ExteriorRing.Coordinates, tolerance);
        if (shell is null)
        {
            return null;
        }

        var holes = polygon.InteriorRings
            .Select(r => SimplifyRing(r.Coordinates, tolerance))
            .Where(r => r is not null)
            .Select(r => Factory.CreateLinearRing(r))
            .ToArray();
        return Factory.CreatePolygon(Factory.CreateLinearRing(shell), holes);
    }

    private static Coordinate[]? SimplifyRing(Coordinate[] ring, double tolerance)
    {
        var simplified = DouglasPeuckerLineSimplifier.Simplify(ring, tolerance);
        return simplified.Length >= 4 ? simplified : null;
    }

    /// <summary>Clips a polygon to a box; null when nothing of the shell is left.</summary>
    public static Polygon? ClipToBox(Polygon polygon, Envelope box)
    {
        if (box.Contains(polygon.EnvelopeInternal))
        {
            return polygon;
        }

        if (!box.Intersects(polygon.EnvelopeInternal))
        {
            return null;
        }

        var shell = ClipRing(polygon.ExteriorRing.Coordinates, box);
        if (shell is null)
        {
            return null;
        }

        var holes = new List<LinearRing>();
        foreach (var hole in polygon.InteriorRings)
        {
            if (box.Contains(hole.EnvelopeInternal))
            {
                holes.Add((LinearRing)hole);
            }
            else if (box.Intersects(hole.EnvelopeInternal) && ClipRing(hole.Coordinates, box) is { } clipped)
            {
                holes.Add(Factory.CreateLinearRing(clipped));
            }
        }

        return Factory.CreatePolygon(Factory.CreateLinearRing(shell), [.. holes]);
    }

    /// <summary>Sutherland–Hodgman against the four edges of the box; null when fewer than three points are left.</summary>
    public static Coordinate[]? ClipRing(Coordinate[] ring, Envelope box)
    {
        var points = new List<Coordinate>(ring.Length);
        points.AddRange(ring.Take(ring.Length - 1));
        points = ClipEdge(points, c => c.X >= box.MinX, (a, b) => AtX(a, b, box.MinX));
        points = ClipEdge(points, c => c.X <= box.MaxX, (a, b) => AtX(a, b, box.MaxX));
        points = ClipEdge(points, c => c.Y >= box.MinY, (a, b) => AtY(a, b, box.MinY));
        points = ClipEdge(points, c => c.Y <= box.MaxY, (a, b) => AtY(a, b, box.MaxY));
        if (points.Count < 3)
        {
            return null;
        }

        points.Add(points[0].Copy());
        return [.. points];
    }

    private static List<Coordinate> ClipEdge(List<Coordinate> input, Func<Coordinate, bool> inside, Func<Coordinate, Coordinate, Coordinate> cross)
    {
        if (input.Count == 0)
        {
            return input;
        }

        var output = new List<Coordinate>(input.Count + 4);
        var previous = input[^1];
        var previousInside = inside(previous);
        foreach (var current in input)
        {
            var currentInside = inside(current);
            if (currentInside != previousInside)
            {
                output.Add(cross(previous, current));
            }

            if (currentInside)
            {
                output.Add(current);
            }

            previous = current;
            previousInside = currentInside;
        }

        return output;
    }

    private static Coordinate AtX(Coordinate a, Coordinate b, double x) => new(x, a.Y + ((b.Y - a.Y) * (x - a.X) / (b.X - a.X)));

    private static Coordinate AtY(Coordinate a, Coordinate b, double y) => new(a.X + ((b.X - a.X) * (y - a.Y) / (b.Y - a.Y)), y);

    /// <summary>
    /// Recursively clips <paramref name="polygon"/> (world coordinates, inside tile level/x/y plus buffer) down to the
    /// tiles of zoom <paramref name="z"/>, each with its buffer.
    /// </summary>
    public static void Clip(Polygon polygon, int level, long x, long y, int z, Action<int, int, Polygon> emit)
    {
        if (level == z)
        {
            emit((int)x, (int)y, polygon);
            return;
        }

        var childSize = 1.0 / (1L << (level + 1));
        var margin = Buffer * Unit(z);
        for (var dy = 0; dy < 2; dy++)
        {
            for (var dx = 0; dx < 2; dx++)
            {
                var cx = (2 * x) + dx;
                var cy = (2 * y) + dy;
                var box = new Envelope(
                    (cx * childSize) - margin, ((cx + 1) * childSize) + margin,
                    (cy * childSize) - margin, ((cy + 1) * childSize) + margin);
                if (ClipToBox(polygon, box) is { } piece)
                {
                    Clip(piece, level + 1, cx, cy, z, emit);
                }
            }
        }
    }

    /// <summary>The deepest tile (at most zoom <paramref name="z"/>) that holds the whole envelope.</summary>
    public static (int Level, long X, long Y) SmallestTileHolding(Envelope env, int z)
    {
        var (level, x, y) = (0, 0L, 0L);
        for (var l = 1; l <= z; l++)
        {
            var n = 1L << l;
            var minX = (long)Math.Floor(env.MinX * n);
            var maxX = (long)Math.Floor(env.MaxX * n);
            var minY = (long)Math.Floor(env.MinY * n);
            var maxY = (long)Math.Floor(env.MaxY * n);
            if (minX != maxX || minY != maxY || minX < 0 || minY < 0 || minX >= n || minY >= n)
            {
                break;
            }

            (level, x, y) = (l, minX, minY);
        }

        return (level, x, y);
    }

    /// <summary>World coordinates of tile (z, x, y) to its tile units.</summary>
    public static Polygon ToTile(Polygon polygon, int z, int x, int y)
    {
        var scale = (double)(1L << z) * Extent;
        Coordinate[] Ring(Coordinate[] ring) =>
            ring.Select(c => new Coordinate((c.X * scale) - ((double)x * Extent), (c.Y * scale) - ((double)y * Extent))).ToArray();
        return Factory.CreatePolygon(
            Factory.CreateLinearRing(Ring(polygon.ExteriorRing.Coordinates)),
            polygon.InteriorRings.Select(r => Factory.CreateLinearRing(Ring(r.Coordinates))).ToArray());
    }

    private static LinearRing WorldRing(Coordinate[] ring) =>
        Factory.CreateLinearRing(ring.Select(c => new Coordinate(TileMath.WorldX(c.X), TileMath.WorldY(c.Y))).ToArray());
}
