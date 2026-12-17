using NetTopologySuite.Algorithm;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Implementation;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// Whether a polygonal geometry covers a point, as a prepared geometry's <c>Covers</c> says it: the same ray-crossing
/// count (<see cref="RayCrossingCounter"/>, boundary included) over every ring segment whose y-range holds the point.
/// The prepared geometry's index keeps a segment object and an interval-tree node per segment (~120 bytes) and, over
/// packed coordinates (<see cref="PackedGeometry"/>), a <see cref="Coordinate"/> per point as well; this one reads the
/// rings' own packed arrays and keeps about 9 bytes a segment: horizontal bands of the envelope, each listing the
/// segments that reach into it.
/// </summary>
public sealed class PointInAreaIndex
{
    /// <summary>Segments per band on average: a point is tested against about twice as many.</summary>
    private const int SegmentsPerBand = 4;

    private readonly Envelope envelope;
    private readonly double[][] rings;
    private readonly int[] ringStarts;
    private readonly double scale;
    private readonly int[] bandStarts;
    private readonly int[] segments;

    /// <param name="area">A polygon or multipolygon; its packed rings are read in place, others are copied.</param>
    public PointInAreaIndex(Geometry area)
    {
        ArgumentNullException.ThrowIfNull(area);
        if (area is not IPolygonal)
        {
            throw new ArgumentException($"Point-in-area needs a polygon or multipolygon, not a {area.GeometryType}.", nameof(area));
        }

        envelope = area.EnvelopeInternal;
        var xy = new List<double[]>();
        for (var i = 0; i < area.NumGeometries; i++)
        {
            var polygon = (Polygon)area.GetGeometryN(i);
            if (polygon.IsEmpty)
            {
                continue;
            }

            xy.Add(Ordinates(polygon.ExteriorRing.CoordinateSequence));
            for (var h = 0; h < polygon.NumInteriorRings; h++)
            {
                xy.Add(Ordinates(polygon.GetInteriorRingN(h).CoordinateSequence));
            }
        }

        rings = [.. xy.Where(r => r.Length >= 4)];
        ringStarts = new int[rings.Length + 1];
        for (var r = 0; r < rings.Length; r++)
        {
            ringStarts[r + 1] = ringStarts[r] + (rings[r].Length / 2) - 1;
        }

        var count = ringStarts[^1];
        var bands = Math.Max(1, count / SegmentsPerBand);
        scale = envelope.Height > 0 ? bands / envelope.Height : 0;
        bandStarts = new int[bands + 1];
        ForEachSegmentBand((_, band) => bandStarts[band + 1]++);
        for (var b = 0; b < bands; b++)
        {
            bandStarts[b + 1] += bandStarts[b];
        }

        segments = new int[bandStarts[^1]];
        var next = bandStarts[..^1];
        ForEachSegmentBand((segment, band) => segments[next[band]++] = segment);
    }

    /// <summary>Whether the point lies inside or on the boundary (what a prepared geometry's <c>Covers</c> gives).</summary>
    public bool Covers(Coordinate point)
    {
        ArgumentNullException.ThrowIfNull(point);
        if (!envelope.Covers(point))
        {
            return false;
        }

        var counter = new RayCrossingCounter(point);
        var from = new Coordinate();
        var to = new Coordinate();
        var band = Band(point.Y);
        for (var k = bandStarts[band]; k < bandStarts[band + 1]; k++)
        {
            var segment = segments[k];
            var ring = RingOf(segment);
            var xy = rings[ring];
            var i = 2 * (segment - ringStarts[ring]);
            from.X = xy[i];
            from.Y = xy[i + 1];
            to.X = xy[i + 2];
            to.Y = xy[i + 3];
            counter.CountSegment(from, to);
        }

        return counter.Location != Location.Exterior;
    }

    /// <summary>
    /// The band of a y inside the envelope. Monotone in y (a subtraction and a multiplication by a positive number, each
    /// rounded), so a segment listed in the bands from its lower end's to its upper end's is found from any y it spans.
    /// </summary>
    private int Band(double y) => Math.Min(bandStarts.Length - 2, (int)((y - envelope.MinY) * scale));

    private int RingOf(int segment)
    {
        if (rings.Length == 1)
        {
            return 0;
        }

        var at = Array.BinarySearch(ringStarts, segment);
        return at >= 0 ? at : ~at - 1;
    }

    private void ForEachSegmentBand(Action<int, int> visit)
    {
        for (var r = 0; r < rings.Length; r++)
        {
            var xy = rings[r];
            for (var s = 0; s < (xy.Length / 2) - 1; s++)
            {
                var y0 = xy[(2 * s) + 1];
                var y1 = xy[(2 * s) + 3];
                var last = Band(Math.Max(y0, y1));
                for (var b = Band(Math.Min(y0, y1)); b <= last; b++)
                {
                    visit(ringStarts[r] + s, b);
                }
            }
        }
    }

    /// <summary>x, y, x, y, …: a packed XY sequence's own array, otherwise a copy.</summary>
    private static double[] Ordinates(CoordinateSequence seq)
    {
        if (seq is PackedDoubleCoordinateSequence { Dimension: 2 } packed)
        {
            return packed.GetRawCoordinates();
        }

        var xy = new double[seq.Count * 2];
        for (var i = 0; i < seq.Count; i++)
        {
            xy[2 * i] = seq.GetX(i);
            xy[(2 * i) + 1] = seq.GetY(i);
        }

        return xy;
    }
}
