using Locatrix.Domain.Transit;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>
/// A line of a feed's <c>shapes.txt</c>, measured: its points and the metres from the first one to each. Lengths are
/// measured as the web app measures them (<c>features/gods-eye/timetable/along-line.ts</c>: on a plane that touches the
/// Earth midway between two neighbouring points), so a distance along it means the same place there.
/// </summary>
internal sealed class TransitLine
{
    /// <summary>Metres in a degree of latitude (a mean Earth radius of 6,371,008.8 m).</summary>
    private const double DegreeMetres = 111_195.08;

    private readonly (double Lon, double Lat)[] _points;

    /// <param name="points">The points in order; one equal to the point before it is dropped.</param>
    public TransitLine(IEnumerable<(double Lon, double Lat)> points)
    {
        var kept = new List<(double Lon, double Lat)>();
        foreach (var point in points)
        {
            if (kept.Count == 0 || kept[^1] != point)
            {
                kept.Add(point);
            }
        }

        _points = [.. kept];
        Metres = new double[_points.Length];
        for (var i = 1; i < _points.Length; i++)
        {
            Metres[i] = Metres[i - 1] + Distance(_points[i - 1], _points[i]);
        }
    }

    public IReadOnlyList<(double Lon, double Lat)> Points => _points;

    /// <summary>The metres from the first point to each.</summary>
    public double[] Metres { get; }

    public double Length => Metres.Length == 0 ? 0 : Metres[^1];

    public static double Distance((double Lon, double Lat) a, (double Lon, double Lat) b)
    {
        var x = (b.Lon - a.Lon) * Math.Cos((a.Lat + b.Lat) / 2 * Math.PI / 180);
        var y = b.Lat - a.Lat;
        return Math.Sqrt((x * x) + (y * y)) * DegreeMetres;
    }

    public static double Distance((double Lon, double Lat) a, TransitStop stop) => Distance(a, (stop.Longitude, stop.Latitude));

    /// <summary>The point <paramref name="metres"/> along the line; an end of it when that is off the line.</summary>
    public (double Lon, double Lat) PointAt(double metres)
    {
        var after = Array.BinarySearch(Metres, metres);
        if (after >= 0)
        {
            return _points[after];
        }

        after = Math.Clamp(~after, 1, _points.Length - 1);
        var share = Math.Clamp((metres - Metres[after - 1]) / (Metres[after] - Metres[after - 1]), 0, 1);
        var (a, b) = (_points[after - 1], _points[after]);
        return (a.Lon + ((b.Lon - a.Lon) * share), a.Lat + ((b.Lat - a.Lat) * share));
    }

    /// <summary>
    /// Where the line passes a stop: every place on it that is nearer to the stop than the line just before and just after
    /// (a street driven both ways gives two), at most <paramref name="limit"/> metres away; its metres along the line and
    /// its distance.
    /// </summary>
    public List<(double At, double Off)> Passes(TransitStop stop, double limit)
    {
        var passes = new List<(double At, double Off)>();
        var cameNearer = true; // whether the stretch before came nearer up to its very end
        for (var i = 0; i < _points.Length - 1; i++)
        {
            var (share, off) = Nearest(_points[i], _points[i + 1], (stop.Longitude, stop.Latitude));
            var isNearest = share is > 0 and < 1 || (share == 0 && cameNearer) || (share == 1 && i == _points.Length - 2);
            if (isNearest && off <= limit)
            {
                passes.Add((Metres[i] + (share * (Metres[i + 1] - Metres[i])), off));
            }

            cameNearer = share == 1;
        }

        return passes;
    }

    /// <summary>
    /// The points needed (Douglas–Peucker), as indexes into <see cref="Points"/>, the first and the last always among them:
    /// the line through them stays within <paramref name="aside"/> metres of this one, and a place at the same share of the
    /// way between two kept points lies within <paramref name="ahead"/> metres of where it was, so a piece of street driven
    /// there and back is not lost in a straight line.
    /// </summary>
    public List<int> Simplify(double aside, double ahead)
    {
        var keep = new bool[_points.Length];
        keep[0] = keep[^1] = true;
        var spans = new Stack<(int First, int Last)>([(0, _points.Length - 1)]);
        while (spans.TryPop(out var span))
        {
            var (first, last) = (_points[span.First], _points[span.Last]);
            var length = Metres[span.Last] - Metres[span.First];
            var (farthest, worst) = (-1, 1.0);
            for (var i = span.First + 1; i < span.Last; i++)
            {
                var share = (Metres[i] - Metres[span.First]) / length;
                var there = (first.Lon + ((last.Lon - first.Lon) * share), first.Lat + ((last.Lat - first.Lat) * share));
                var off = Math.Max(Nearest(first, last, _points[i]).Off / aside, Distance(there, _points[i]) / ahead);
                if (off > worst)
                {
                    (farthest, worst) = (i, off);
                }
            }

            if (farthest >= 0)
            {
                keep[farthest] = true;
                spans.Push((span.First, farthest));
                spans.Push((farthest, span.Last));
            }
        }

        return [.. Enumerable.Range(0, keep.Length).Where(i => keep[i])];
    }

    /// <summary>The share of the way from a to b nearest to a point, and its distance in metres.</summary>
    private static (double Share, double Off) Nearest((double Lon, double Lat) a, (double Lon, double Lat) b, (double Lon, double Lat) point)
    {
        var scale = Math.Cos(point.Lat * Math.PI / 180);
        double dx = (b.Lon - a.Lon) * scale, dy = b.Lat - a.Lat, px = (point.Lon - a.Lon) * scale, py = point.Lat - a.Lat;
        var length = (dx * dx) + (dy * dy);
        var share = length == 0 ? 0 : Math.Clamp(((px * dx) + (py * dy)) / length, 0, 1);
        double x = px - (share * dx), y = py - (share * dy);
        return (share, Math.Sqrt((x * x) + (y * y)) * DegreeMetres);
    }
}
