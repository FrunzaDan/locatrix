using NetTopologySuite.Algorithm;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Formats.FileGdb;

/// <summary>
/// A geometry blob of a FileGDB row (Esri shape buffer, compressed with varints). Only 2D polygons are decoded
/// (shape type 5, or the general polygon 51 without curves, Z or M): the only geometries the risk-zone file holds.
/// </summary>
public sealed class GdbShape(ReadOnlyMemory<byte> blob, GdbGeometryDefinition definition)
{
    private const ulong CurvesFlag = 0x20000000;
    private const ulong ZFlag = 0x80000000;
    private const ulong MFlag = 0x40000000;

    public ReadOnlyMemory<byte> Blob { get; } = blob;

    public GdbGeometryDefinition Definition { get; } = definition;

    /// <summary>
    /// The polygon or multipolygon, or null for an empty shape. Esri rings are clockwise for shells and counter-clockwise
    /// for holes; a hole belongs to the shell before it that contains it. Coordinates are in the field's spatial reference.
    /// </summary>
    public Geometry? ToPolygonal(GeometryFactory factory)
    {
        var rings = ReadRings();
        if (rings is null)
        {
            return null;
        }

        var shells = new List<(LinearRing Shell, List<LinearRing> Holes)>();
        foreach (var ring in rings)
        {
            var linear = factory.CreateLinearRing(ring);
            if (Orientation.IsCCW(ring))
            {
                var owner = OwnerOf(shells, linear, ring);
                if (owner < 0)
                {
                    throw new InvalidDataException("FileGDB polygon: a hole lies outside every shell before it.");
                }

                shells[owner].Holes.Add(linear);
            }
            else
            {
                shells.Add((linear, []));
            }
        }

        var polygons = shells.Select(s => factory.CreatePolygon(s.Shell, [.. s.Holes])).ToArray();
        return polygons.Length == 1 ? polygons[0] : factory.CreateMultiPolygon(polygons);
    }

    /// <summary>
    /// The last shell whose box holds the hole; a point-in-ring test only decides between several such shells (a shell
    /// of the flood layer has up to 1.5 million points and tens of thousands of holes).
    /// </summary>
    private static int OwnerOf(List<(LinearRing Shell, List<LinearRing> Holes)> shells, LinearRing hole, Coordinate[] ring)
    {
        var candidates = new List<int>();
        for (var i = shells.Count - 1; i >= 0; i--)
        {
            if (shells[i].Shell.EnvelopeInternal.Contains(hole.EnvelopeInternal))
            {
                candidates.Add(i);
            }
        }

        return candidates.Count <= 1
            ? (candidates.Count == 1 ? candidates[0] : -1)
            : candidates.FirstOrDefault(i => PointLocation.IsInRing(ring[0], shells[i].Shell.Coordinates), -1);
    }

    /// <summary>
    /// The point count and bounding box from the start of the blob, without decoding the coordinates: enough to decide
    /// whether a shape is needed at all. The box is null for an empty shape.
    /// </summary>
    public (long Points, Envelope? Box) ReadHeader()
    {
        var b = Blob.Span;
        var p = 0;
        var type = VarUInt(b, ref p);
        if ((type & 0xff) == 0)
        {
            return (0, null);
        }

        CheckType(type);
        var points = (long)VarUInt(b, ref p);
        if (points == 0)
        {
            return (0, null);
        }

        VarUInt(b, ref p); // rings
        var d = Definition;
        var x0 = (VarUInt(b, ref p) / d.XyScale) + d.XOrigin;
        var y0 = (VarUInt(b, ref p) / d.XyScale) + d.YOrigin;
        var x1 = (VarUInt(b, ref p) / d.XyScale) + x0;
        var y1 = (VarUInt(b, ref p) / d.XyScale) + y0;
        return (points, new Envelope(x0, x1, y0, y1));
    }

    private static void CheckType(ulong type)
    {
        if ((type & 0xff) is not (5 or 51) || (type & (CurvesFlag | ZFlag | MFlag)) != 0)
        {
            throw new FileGdbNotSupportedException($"FileGDB geometry type 0x{type:x} is not supported (2D polygons only).");
        }
    }

    /// <summary>The rings as stored (closed), or null for an empty shape.</summary>
    public Coordinate[][]? ReadRings()
    {
        var b = Blob.Span;
        var p = 0;
        var type = VarUInt(b, ref p);
        if ((type & 0xff) == 0)
        {
            return null;
        }

        CheckType(type);
        var points = (long)VarUInt(b, ref p);
        if (points == 0)
        {
            return null;
        }

        var parts = (int)VarUInt(b, ref p);
        if (parts <= 0 || parts > points)
        {
            throw new InvalidDataException($"FileGDB polygon: {parts} rings for {points} points.");
        }

        for (var i = 0; i < 4; i++)
        {
            VarUInt(b, ref p); // bounding box
        }

        var counts = new long[parts];
        long sum = 0;
        for (var i = 0; i < parts - 1; i++)
        {
            counts[i] = (long)VarUInt(b, ref p);
            sum += counts[i];
        }

        counts[parts - 1] = points - sum;
        var d = Definition;
        long x = 0, y = 0;
        var rings = new Coordinate[parts][];
        for (var r = 0; r < parts; r++)
        {
            if (counts[r] < 4)
            {
                throw new InvalidDataException($"FileGDB polygon: a ring of {counts[r]} points.");
            }

            var ring = new Coordinate[counts[r]];
            for (var i = 0; i < ring.Length; i++)
            {
                x += VarInt(b, ref p);
                y += VarInt(b, ref p);
                ring[i] = new Coordinate((x / d.XyScale) + d.XOrigin, (y / d.XyScale) + d.YOrigin);
            }

            if (!ring[0].Equals2D(ring[^1]))
            {
                throw new InvalidDataException("FileGDB polygon: a ring is not closed.");
            }

            rings[r] = ring;
        }

        if (p != b.Length)
        {
            throw new InvalidDataException($"FileGDB polygon: {b.Length - p} bytes left after the coordinates.");
        }

        return rings;
    }

    private static ulong VarUInt(ReadOnlySpan<byte> b, ref int p)
    {
        ulong value = 0;
        for (var shift = 0; ; shift += 7)
        {
            var x = b[p++];
            value |= (ulong)(x & 0x7f) << shift;
            if ((x & 0x80) == 0)
            {
                return value;
            }
        }
    }

    /// <summary>Signed varint: bit 6 of the first byte is the sign, the rest are 6 + 7n magnitude bits.</summary>
    private static long VarInt(ReadOnlySpan<byte> b, ref int p)
    {
        var x = b[p++];
        var negative = (x & 0x40) != 0;
        long value = x & 0x3f;
        for (var shift = 6; (x & 0x80) != 0; shift += 7)
        {
            x = b[p++];
            value |= (long)(x & 0x7f) << shift;
        }

        return negative ? -value : value;
    }
}
