using System.Collections.Concurrent;
using NetTopologySuite.Coverage;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Core.Tiles;

/// <summary>A feature to tile: geometry in longitude/latitude (points, lines or polygons) and its tile properties.</summary>
public sealed record VectorFeature(Geometry Geometry, IReadOnlyList<KeyValuePair<string, object>> Properties);

/// <summary>
/// Cuts features into one MVT layer per tile for a range of zooms (ADR-0016). Per zoom, polygons and lines (ADR-0045)
/// are simplified by one tile unit (Douglas–Peucker; topology preserving for polygons) and clipped to each tile plus a buffer,
/// recursively from the smallest tile that holds the whole feature; points go to the tile that contains them. Features keep their input
/// order inside every tile, so a reader draws them in that order.
/// </summary>
public static class VectorTiler
{
    public const int DefaultBuffer = 64;

    /// <summary>
    /// A coverage polygon whose envelope is under this many tile units both ways (8 of 4096: about one pixel on a
    /// 512-pixel tile) is written as one point per zoom, so no place vanishes from the low zooms (wave F3).
    /// </summary>
    public const double DotUnits = 8;

    /// <returns>Uncompressed MVT bytes by (z, x, y), only for tiles with at least one feature.</returns>
    public static Dictionary<(int Z, int X, int Y), byte[]> Tile(
        IReadOnlyList<VectorFeature> features, string layerName, int minZoom, int maxZoom,
        int extent = MvtEncoder.DefaultExtent, int buffer = DefaultBuffer)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(minZoom);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(maxZoom, 20);
        ArgumentOutOfRangeException.ThrowIfLessThan(maxZoom, minZoom);

        var projected = features.Select(f =>
        {
            var g = ToWorld(f.Geometry);
            _ = g.EnvelopeInternal; // computed once here; read concurrently below
            return g;
        }).ToList();

        var result = new ConcurrentDictionary<(int Z, int X, int Y), byte[]>();
        Parallel.For(minZoom, maxZoom + 1, z =>
        {
            var tiles = new Dictionary<(int X, int Y), List<TileFeature>>();
            var scale = (double)(1L << z);
            var tolerance = 1.0 / (scale * extent);
            var margin = buffer / (scale * extent);
            for (var i = 0; i < features.Count; i++)
            {
                var geometry = projected[i];
                var properties = features[i].Properties;
                if (geometry is Point or MultiPoint)
                {
                    foreach (var point in geometry.Coordinates)
                    {
                        var (tx, ty) = TileOf(point.X, point.Y, z);
                        Add(tiles, tx, ty, ToTile(new Point(point.X, point.Y), z, tx, ty, extent), properties);
                    }

                    continue;
                }

                // Lines need no topology kept (and a multiline may repeat a part, which the topology-preserving
                // simplifier refuses); polygons keep theirs so rings do not cross.
                var simplified = geometry is ILineal
                    ? DouglasPeuckerSimplifier.Simplify(geometry, tolerance)
                    : TopologyPreservingSimplifier.Simplify(geometry, tolerance);
                if (simplified.IsEmpty)
                {
                    continue;
                }

                if (!simplified.IsValid)
                {
                    simplified = GeometryFixer.Fix(simplified);
                }

                var (level, sx, sy) = SmallestTileHolding(simplified.EnvelopeInternal, z);
                Clip(simplified, level, sx, sy, z, margin, (tx, ty, piece) =>
                    Add(tiles, tx, ty, ToTile(piece, z, tx, ty, extent), properties));
            }

            foreach (var ((x, y), tileFeatures) in tiles)
            {
                var bytes = MvtEncoder.EncodeTile(layerName, tileFeatures, extent);
                if (bytes.Length > 0)
                {
                    result[(z, x, y)] = bytes;
                }
            }
        });

        return new Dictionary<(int Z, int X, int Y), byte[]>(result);
    }

    /// <summary>
    /// Cuts a polygon coverage (polygons that share their borders, such as municipalities; ADR-0011, ADR-0016 amendment)
    /// into one MVT layer per tile. Unlike <see cref="Tile"/>, each zoom simplifies the whole coverage at once with
    /// <see cref="CoverageSimplifier"/>, so a border shared by two neighbours stays one line: no gaps or slivers open
    /// between them. Each zoom is simplified from the next finer one (finest first), so a coarser zoom never shows a
    /// vertex the finer one dropped. A polygon about a pixel across or less is written as a point (<see cref="DotUnits"/>),
    /// so no place disappears from a coarse zoom. Features keep their input order inside every tile.
    /// </summary>
    /// <param name="features">Polygons or multipolygons in longitude/latitude that form a coverage.</param>
    /// <param name="toleranceUnits">Simplification tolerance at every zoom, in that zoom's tile units.</param>
    /// <returns>Uncompressed MVT bytes by (z, x, y), only for tiles with at least one feature.</returns>
    public static Dictionary<(int Z, int X, int Y), byte[]> TileCoverage(
        IReadOnlyList<VectorFeature> features, string layerName, int minZoom, int maxZoom,
        double toleranceUnits = 1, int extent = MvtEncoder.DefaultExtent, int buffer = DefaultBuffer)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(minZoom);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(maxZoom, 20);
        ArgumentOutOfRangeException.ThrowIfLessThan(maxZoom, minZoom);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(toleranceUnits);
        if (features.FirstOrDefault(f => f.Geometry is not (Polygon or MultiPolygon)) is { } other)
        {
            throw new ArgumentException($"A coverage holds polygons only, not {other.Geometry.GeometryType}.", nameof(features));
        }

        var levels = new Geometry[maxZoom - minZoom + 1][];
        var current = features.Select(f => ToWorld(f.Geometry)).ToArray();
        for (var z = maxZoom; z >= minZoom; z--)
        {
            current = CoverageSimplifier.Simplify(current, toleranceUnits / ((double)(1L << z) * extent));
            foreach (var g in current)
            {
                _ = g.EnvelopeInternal; // computed once here; read concurrently below
            }

            levels[z - minZoom] = current;
        }

        var result = new ConcurrentDictionary<(int Z, int X, int Y), byte[]>();
        Parallel.For(minZoom, maxZoom + 1, z =>
        {
            var tiles = new Dictionary<(int X, int Y), List<TileFeature>>();
            var margin = buffer / ((double)(1L << z) * extent);
            var simplified = levels[z - minZoom];
            for (var i = 0; i < features.Count; i++)
            {
                var geometry = simplified[i];
                if (geometry.IsEmpty)
                {
                    continue;
                }

                // Clipping needs valid polygons; the coverage simplifier keeps valid input valid, so this is a guard.
                if (!geometry.IsValid)
                {
                    geometry = GeometryFixer.Fix(geometry);
                }

                var properties = features[i].Properties;
                var unit = 1.0 / ((double)(1L << z) * extent);
                if (geometry.EnvelopeInternal.Width < DotUnits * unit && geometry.EnvelopeInternal.Height < DotUnits * unit)
                {
                    // About a pixel or less across (and the encoder may round it away): a point, so the place stays on the map.
                    var inside = geometry.InteriorPoint;
                    var (dx, dy) = TileOf(inside.X, inside.Y, z);
                    Add(tiles, dx, dy, ToTile(inside, z, dx, dy, extent), properties);
                    continue;
                }

                var (level, sx, sy) = SmallestTileHolding(geometry.EnvelopeInternal, z);
                Clip(geometry, level, sx, sy, z, margin, (tx, ty, piece) =>
                    Add(tiles, tx, ty, ToTile(piece, z, tx, ty, extent), properties));
            }

            foreach (var ((x, y), tileFeatures) in tiles)
            {
                var bytes = MvtEncoder.EncodeTile(layerName, tileFeatures, extent);
                if (bytes.Length > 0)
                {
                    result[(z, x, y)] = bytes;
                }
            }
        });

        return new Dictionary<(int Z, int X, int Y), byte[]>(result);
    }

    /// <summary>Recursively clips <paramref name="geometry"/> (inside tile level/x/y) down to the tiles of zoom <paramref name="z"/>.</summary>
    private static void Clip(Geometry geometry, int level, long x, long y, int z, double margin, Action<int, int, Geometry> emit)
    {
        if (level == z)
        {
            emit((int)x, (int)y, geometry);
            return;
        }

        var childSize = 1.0 / (1L << (level + 1));
        for (var dy = 0; dy < 2; dy++)
        {
            for (var dx = 0; dx < 2; dx++)
            {
                var cx = (2 * x) + dx;
                var cy = (2 * y) + dy;
                var box = new Envelope(
                    (cx * childSize) - margin, ((cx + 1) * childSize) + margin,
                    (cy * childSize) - margin, ((cy + 1) * childSize) + margin);
                var env = geometry.EnvelopeInternal;
                if (!box.Intersects(env))
                {
                    continue;
                }

                var piece = box.Contains(env) ? geometry : Parts(geometry.Intersection(geometry.Factory.ToGeometry(box)), geometry is ILineal);
                if (piece is not null)
                {
                    Clip(piece, level + 1, cx, cy, z, margin, emit);
                }
            }
        }
    }

    /// <summary>
    /// The part of an intersection of the clipped kind: its lines when <paramref name="lineal"/> (the points where a
    /// line only touches the box are dropped), else its polygons; null when nothing of that kind is left.
    /// </summary>
    private static Geometry? Parts(Geometry geometry, bool lineal)
    {
        if (lineal ? geometry is LineString or MultiLineString : geometry is Polygon or MultiPolygon)
        {
            return geometry.IsEmpty ? null : geometry;
        }

        var parts = Enumerable.Range(0, geometry.NumGeometries)
            .Select(geometry.GetGeometryN)
            .SelectMany(g => Enumerable.Range(0, g.NumGeometries).Select(g.GetGeometryN))
            .Where(g => !g.IsEmpty && (lineal ? g is LineString : g is Polygon))
            .ToArray();
        return parts.Length switch
        {
            0 => null,
            1 => parts[0],
            _ when lineal => geometry.Factory.CreateMultiLineString(parts.Cast<LineString>().ToArray()),
            _ => geometry.Factory.CreateMultiPolygon(parts.Cast<Polygon>().ToArray()),
        };
    }

    /// <summary>
    /// The deepest tile (at most zoom <paramref name="z"/>) that holds the whole envelope without its buffer: only
    /// then can no part of the feature belong to a tile outside the recursion.
    /// </summary>
    private static (int Level, long X, long Y) SmallestTileHolding(Envelope env, int z)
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

    private static (int X, int Y) TileOf(double worldX, double worldY, int z)
    {
        var n = 1L << z;
        return ((int)Math.Clamp((long)Math.Floor(worldX * n), 0, n - 1), (int)Math.Clamp((long)Math.Floor(worldY * n), 0, n - 1));
    }

    private static void Add(
        Dictionary<(int X, int Y), List<TileFeature>> tiles, int x, int y, Geometry geometry, IReadOnlyList<KeyValuePair<string, object>> properties)
    {
        if (!tiles.TryGetValue((x, y), out var list))
        {
            tiles[(x, y)] = list = [];
        }

        list.Add(new TileFeature(geometry, properties));
    }

    /// <summary>World coordinates of zoom <paramref name="z"/> tile (x, y) to its tile units.</summary>
    private static Geometry ToTile(Geometry geometry, int z, int x, int y, int extent)
    {
        var scale = (double)(1L << z) * extent;
        var transform = new AffineTransformation();
        transform.Scale(scale, scale);
        transform.Translate(-(double)x * extent, -(double)y * extent);
        return transform.Transform(geometry);
    }

    private static Geometry ToWorld(Geometry geometry)
    {
        var copy = geometry.Copy();
        copy.Apply(new WorldFilter());
        copy.GeometryChanged();
        return copy;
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
