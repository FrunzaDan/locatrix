using System.Globalization;
using System.Text;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Tiles;

/// <summary>
/// One feature of a vector tile: geometry in tile units (0 to the extent, y down; rounded by the encoder) and
/// property values (strings, integers or finite doubles; nulls are left out by the caller, MVT has no null).
/// </summary>
public sealed record TileFeature(Geometry Geometry, IReadOnlyList<KeyValuePair<string, object>> Properties);

/// <summary>
/// Encodes one layer as a Mapbox Vector Tile 2.1 (github.com/mapbox/vector-tile-spec, 2.1): points, multipoints,
/// lines and multilines (ADR-0045), polygons and multipolygons. Coordinates are rounded to whole tile units; rings and
/// lines that collapse (a line to one position) are dropped.
/// Exterior rings are written with positive area in tile coordinates (clockwise on screen), holes negative.
/// </summary>
public static class MvtEncoder
{
    public const int DefaultExtent = 4096;

    private const uint MoveTo = 1;
    private const uint LineTo = 2;
    private const uint ClosePath = 7;

    /// <returns>The tile bytes (uncompressed), or an empty array when no feature has a drawable geometry.</returns>
    public static byte[] EncodeTile(string layerName, IReadOnlyList<TileFeature> features, int extent = DefaultExtent)
    {
        var keys = new List<string>();
        var keyIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        var values = new List<object>();
        var valueIndex = new Dictionary<object, int>();
        var encodedFeatures = new List<byte[]>();

        foreach (var feature in features)
        {
            var (type, commands) = EncodeGeometry(feature.Geometry);
            if (commands.Count == 0)
            {
                continue;
            }

            var tags = new List<uint>();
            foreach (var (key, value) in feature.Properties)
            {
                if (!keyIndex.TryGetValue(key, out var k))
                {
                    k = keys.Count;
                    keys.Add(key);
                    keyIndex[key] = k;
                }

                var normalised = Normalise(value);
                if (!valueIndex.TryGetValue(normalised, out var v))
                {
                    v = values.Count;
                    values.Add(normalised);
                    valueIndex[normalised] = v;
                }

                tags.Add((uint)k);
                tags.Add((uint)v);
            }

            using var f = new ProtoWriter();
            f.WritePacked(2, tags);
            f.WriteVarint(3, type);
            f.WritePacked(4, commands);
            encodedFeatures.Add(f.ToArray());
        }

        if (encodedFeatures.Count == 0)
        {
            return [];
        }

        using var layer = new ProtoWriter();
        layer.WriteVarint(15, 2);
        layer.WriteString(1, layerName);
        foreach (var f in encodedFeatures)
        {
            layer.WriteBytes(2, f);
        }

        foreach (var key in keys)
        {
            layer.WriteString(3, key);
        }

        foreach (var value in values)
        {
            layer.WriteBytes(4, EncodeValue(value));
        }

        layer.WriteVarint(5, (ulong)extent);

        using var tile = new ProtoWriter();
        tile.WriteBytes(3, layer.ToArray());
        return tile.ToArray();
    }

    /// <summary>The MVT geometry type and command integers for a geometry in tile units.</summary>
    public static (ulong Type, List<uint> Commands) EncodeGeometry(Geometry geometry)
    {
        var commands = new List<uint>();
        long cx = 0, cy = 0;

        void Param(long x, long y)
        {
            commands.Add(ZigZag(x - cx));
            commands.Add(ZigZag(y - cy));
            cx = x;
            cy = y;
        }

        switch (geometry)
        {
            case Point p when !p.IsEmpty:
                commands.Add(Command(MoveTo, 1));
                Param(Round(p.X), Round(p.Y));
                return (1, commands);
            case MultiPoint mp when !mp.IsEmpty:
                var points = mp.Geometries.Cast<Point>().Where(p => !p.IsEmpty).Select(p => (Round(p.X), Round(p.Y))).Distinct().ToList();
                commands.Add(Command(MoveTo, points.Count));
                foreach (var (x, y) in points)
                {
                    Param(x, y);
                }

                return (1, commands);
            case LineString or MultiLineString when !geometry.IsEmpty:
                for (var i = 0; i < geometry.NumGeometries; i++)
                {
                    var line = Line((LineString)geometry.GetGeometryN(i));
                    if (line is null)
                    {
                        continue;
                    }

                    commands.Add(Command(MoveTo, 1));
                    Param(line[0].X, line[0].Y);
                    commands.Add(Command(LineTo, line.Count - 1));
                    foreach (var (x, y) in line.Skip(1))
                    {
                        Param(x, y);
                    }
                }

                return (2, commands);
            case Polygon or MultiPolygon:
                for (var i = 0; i < geometry.NumGeometries; i++)
                {
                    var polygon = (Polygon)geometry.GetGeometryN(i);
                    var shell = Ring(polygon.ExteriorRing, exterior: true);
                    if (shell is null)
                    {
                        continue;
                    }

                    var rings = new List<List<(long X, long Y)>> { shell };
                    rings.AddRange(polygon.InteriorRings.Select(h => Ring(h, exterior: false)).OfType<List<(long X, long Y)>>());
                    foreach (var ring in rings)
                    {
                        commands.Add(Command(MoveTo, 1));
                        Param(ring[0].X, ring[0].Y);
                        commands.Add(Command(LineTo, ring.Count - 1));
                        foreach (var (x, y) in ring.Skip(1))
                        {
                            Param(x, y);
                        }

                        commands.Add(Command(ClosePath, 1));
                    }
                }

                return (3, commands);
            case GeometryCollection { IsEmpty: true } or Point or MultiPoint or LineString or MultiLineString:
                return (0, commands);
            default:
                throw new NotSupportedException($"Vector tiles: {geometry.GeometryType} is not supported.");
        }
    }

    /// <summary>A line in whole tile units without repeated points; null when it collapses to one position.</summary>
    private static List<(long X, long Y)>? Line(LineString line)
    {
        var points = new List<(long X, long Y)>(line.NumPoints);
        foreach (var c in line.Coordinates)
        {
            var p = (Round(c.X), Round(c.Y));
            if (points.Count == 0 || points[^1] != p)
            {
                points.Add(p);
            }
        }

        return points.Count < 2 ? null : points;
    }

    /// <summary>
    /// A ring in whole tile units without its closing point and repeated points, oriented for MVT; null when it
    /// collapses to less than a triangle or to no area.
    /// </summary>
    private static List<(long X, long Y)>? Ring(LineString ring, bool exterior)
    {
        var points = new List<(long X, long Y)>(ring.NumPoints);
        foreach (var c in ring.Coordinates)
        {
            var p = (Round(c.X), Round(c.Y));
            if (points.Count == 0 || points[^1] != p)
            {
                points.Add(p);
            }
        }

        if (points.Count > 1 && points[0] == points[^1])
        {
            points.RemoveAt(points.Count - 1);
        }

        if (points.Count < 3)
        {
            return null;
        }

        double twiceArea = 0;
        for (var i = 0; i < points.Count; i++)
        {
            var (x1, y1) = points[i];
            var (x2, y2) = points[(i + 1) % points.Count];
            twiceArea += ((double)x1 * y2) - ((double)x2 * y1);
        }

        if (twiceArea == 0)
        {
            return null;
        }

        if ((twiceArea > 0) != exterior)
        {
            points.Reverse();
        }

        return points;
    }

    private static object Normalise(object value) => value switch
    {
        string s => s,
        int i => (long)i,
        long l => l,
        double d when double.IsFinite(d) && d == Math.Floor(d) && Math.Abs(d) < 9e15 => (long)d,
        double d when double.IsFinite(d) => d,
        _ => throw new NotSupportedException($"Vector tiles: unsupported property value {Convert.ToString(value, CultureInfo.InvariantCulture)}."),
    };

    private static byte[] EncodeValue(object value)
    {
        using var w = new ProtoWriter();
        switch (value)
        {
            case string s:
                w.WriteString(1, s);
                break;
            case long l:
                w.WriteVarint(6, ZigZag(l));
                break;
            case double d:
                w.WriteDouble(3, d);
                break;
            default:
                throw new NotSupportedException();
        }

        return w.ToArray();
    }

    private static long Round(double v) => (long)Math.Round(v, MidpointRounding.AwayFromZero);

    private static uint Command(uint id, int count) => (id & 0x7) | ((uint)count << 3);

    private static uint ZigZag(long v) => (uint)((v << 1) ^ (v >> 63));

    /// <summary>The few protobuf encodings MVT needs.</summary>
    private sealed class ProtoWriter : IDisposable
    {
        private readonly MemoryStream buffer = new();

        public void WriteVarint(int field, ulong value)
        {
            Tag(field, 0);
            Varint(buffer, value);
        }

        public void WriteString(int field, string value) => WriteBytes(field, Encoding.UTF8.GetBytes(value));

        public void WriteBytes(int field, byte[] value)
        {
            Tag(field, 2);
            Varint(buffer, (ulong)value.Length);
            buffer.Write(value);
        }

        public void WriteDouble(int field, double value)
        {
            Tag(field, 1);
            Span<byte> bytes = stackalloc byte[8];
            BitConverter.TryWriteBytes(bytes, value);
            if (!BitConverter.IsLittleEndian)
            {
                bytes.Reverse();
            }

            buffer.Write(bytes);
        }

        public void WritePacked(int field, List<uint> values)
        {
            using var packed = new MemoryStream();
            foreach (var v in values)
            {
                Varint(packed, v);
            }

            WriteBytes(field, packed.ToArray());
        }

        public byte[] ToArray() => buffer.ToArray();

        public void Dispose() => buffer.Dispose();

        private void Tag(int field, int wireType) => Varint(buffer, (ulong)((field << 3) | wireType));
    }

    internal static void Varint(Stream stream, ulong value)
    {
        while (value >= 0x80)
        {
            stream.WriteByte((byte)(value | 0x80));
            value >>= 7;
        }

        stream.WriteByte((byte)value);
    }
}
