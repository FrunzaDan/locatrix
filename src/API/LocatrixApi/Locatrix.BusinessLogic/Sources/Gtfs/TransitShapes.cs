using System.Globalization;
using System.IO.Compression;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Transit;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>The way a trip takes: a line of the feed's file and where its stops lie on it.</summary>
/// <param name="Shape">Index into <see cref="TransitFeedArtifact.Shapes"/>.</param>
/// <param name="Along">See <see cref="TransitPattern.Along"/>.</param>
public sealed record TransitWay(int Shape, IReadOnlyList<int> Along);

/// <summary>A trip as its way is looked for: its <c>shape_id</c> (empty when it has none) and its placed calls.</summary>
/// <param name="Travelled">Each call's <c>shape_dist_traveled</c>; null when one is missing.</param>
internal sealed record ShapedTrip(
    string Id, string ShapeId, IReadOnlyList<string> StopIds, IReadOnlyList<TransitStop> Stops, IReadOnlyList<int> Times, IReadOnlyList<double>? Travelled);

/// <summary>
/// The streets and rails of a feed's trips (ADR-0111), from its <c>shapes.txt</c>. A stop's place on its trip's line is
/// where both files' <c>shape_dist_traveled</c> put it when they are complete and agree with the stops' positions; else
/// where the line passes nearest to the stops, taken in their order, so a loop and a street driven both ways are read
/// right. Where two passes are as near, the one that spreads the way most evenly over the scheduled times. Nothing is
/// bent to fit: a line that is too far from a stop, does not pass the stops in their order or is far too long for the
/// timetable is refused and reported, and its trips keep straight lines between their stops.
/// </summary>
internal static class TransitShapes
{
    /// <summary>
    /// The farthest a line may pass from a stop, in metres. In the feeds read on 2026-12-23 half of the stops are within
    /// about 2 m and 99% within 34 m of their line; a line 100 m away is on another street.
    /// </summary>
    public const double MaxStopMetres = 100;

    /// <summary>How far the published line may stray from the feed's, in metres: less than the width of a street.</summary>
    public const double SimplifyMetres = 3;

    /// <summary>How far a place may move along the line when the line loses points, in metres.</summary>
    public const double ShiftMetres = 10;

    /// <summary>The shortest time a run between two stops is checked against: feeds give times to the minute.</summary>
    private const int MinRunSeconds = 60;

    /// <summary>
    /// How much a run at the trip's average speed counts against a stop's distance from the line, in square metres: it
    /// decides between passes about as near, never against one clearly nearer.
    /// </summary>
    private const double EvennessWeight = 10;

    private enum Refusal
    {
        Missing,
        Unusable,
        Far,
        Order,
        TooLong,
    }

    private sealed record Shape(TransitLine Line, IReadOnlyList<double>? Travelled);

    /// <summary>The way of each trip (null: straight lines), the lines they use and what was refused, for the build report.</summary>
    public static (IReadOnlyList<TransitWay?> Ways, IReadOnlyList<int[]> Shapes, IReadOnlyList<GtfsTransitDefect> Defects) Fit(
        ZipArchive archive, IReadOnlyList<ShapedTrip> trips)
    {
        var used = trips.Select(t => t.ShapeId).Where(id => id.Length > 0).ToHashSet(StringComparer.Ordinal);
        if (used.Count == 0 || !archive.Entries.Any(e => string.Equals(e.Name, "shapes.txt", StringComparison.OrdinalIgnoreCase)))
        {
            return (new TransitWay?[trips.Count], [], []);
        }

        var defects = new List<GtfsTransitDefect>();
        if (ReadShapes(archive, used, defects) is not { } shapes)
        {
            return (new TransitWay?[trips.Count], [], defects);
        }

        var refused = new Dictionary<Refusal, List<string>>();
        var published = new Dictionary<string, (int Index, TransitLine Line, List<int> Kept)>(StringComparer.Ordinal);
        var lines = new List<int[]>();
        var lineIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        var ways = new TransitWay?[trips.Count];
        var withoutShape = new List<string>();
        int groups = 0, placed = 0;
        foreach (var group in trips.Select((trip, index) => (Trip: trip, Index: index))
                     .GroupBy(t => (t.Trip.ShapeId, Stops: string.Join('\n', t.Trip.StopIds)))
                     .OrderBy(g => g.Key.ShapeId, StringComparer.Ordinal).ThenBy(g => g.Key.Stops, StringComparer.Ordinal))
        {
            groups++;
            var first = group.First().Trip;
            if (first.ShapeId.Length == 0)
            {
                withoutShape.AddRange(group.Select(t => t.Trip.Id));
                continue;
            }

            if (Place(shapes, first, Longest(group.Select(t => t.Trip.Times)), out var at) is { } why)
            {
                if (!refused.TryGetValue(why, out var list))
                {
                    refused[why] = list = [];
                }

                list.Add($"{first.ShapeId} ({first.Stops[0].Name} to {first.Stops[^1].Name}, {first.Stops.Count} stops)");
                continue;
            }

            var full = shapes[first.ShapeId]!.Line;
            if (!published.TryGetValue(first.ShapeId, out var line))
            {
                var kept = full.Simplify(SimplifyMetres, ShiftMetres);
                var packed = Pack(kept.Select(i => full.Points[i]));
                var key = string.Join(',', packed);
                if (!lineIndex.TryGetValue(key, out var index))
                {
                    lineIndex[key] = index = lines.Count;
                    lines.Add(packed);
                }

                published[first.ShapeId] = line = (index, new TransitLine(Unpack(packed)), kept);
            }

            placed++;
            var way = new TransitWay(line.Index, Steps(at, full, line.Line, line.Kept));
            foreach (var (_, index) in group)
            {
                ways[index] = way;
            }
        }

        defects.AddRange(refused.OrderBy(r => r.Key).Select(r => new GtfsTransitDefect(
            Code(r.Key), true, What(r.Key), r.Value.Count, [.. r.Value.Take(GtfsTransit.ExampleCount)])));
        if (withoutShape.Count > 0)
        {
            defects.Add(new GtfsTransitDefect("transit.shape-none", false, "trips name no line of shapes.txt; drawn straight from stop to stop",
                withoutShape.Count, [.. withoutShape.Take(GtfsTransit.ExampleCount)]));
        }

        defects.Add(new GtfsTransitDefect("transit.shapes", false, string.Create(CultureInfo.InvariantCulture,
            $"of {groups} sequences of stops are drawn along the feed's own line (shapes.txt): {ways.Count(w => w is not null)} of {trips.Count} trips, {lines.Count} lines of {lines.Sum(l => l.Length / 2)} points, simplified by up to {SimplifyMetres} m"),
            placed, []));
        return (ways, lines, defects);
    }

    /// <summary>A line as its file writes it: hundred-thousandths of a degree, the first point, then the steps to each next one.</summary>
    public static int[] Pack(IEnumerable<(double Lon, double Lat)> points)
    {
        var packed = new List<int>();
        int lastLon = 0, lastLat = 0;
        foreach (var (lon, lat) in points)
        {
            var (x, y) = ((int)Math.Round(lon * 1e5), (int)Math.Round(lat * 1e5));
            packed.Add(x - lastLon);
            packed.Add(y - lastLat);
            (lastLon, lastLat) = (x, y);
        }

        return [.. packed];
    }

    /// <summary>The points of a line of the file.</summary>
    public static IEnumerable<(double Lon, double Lat)> Unpack(int[] line)
    {
        int lon = 0, lat = 0;
        for (var i = 0; i + 1 < line.Length; i += 2)
        {
            (lon, lat) = (lon + line[i], lat + line[i + 1]);
            yield return (lon / 1e5, lat / 1e5);
        }
    }

    /// <summary>The metres of each stop along the feed's line, or why it cannot be used.</summary>
    private static Refusal? Place(Dictionary<string, Shape?> shapes, ShapedTrip trip, int[] seconds, out double[] at)
    {
        at = [];
        if (!shapes.TryGetValue(trip.ShapeId, out var shape))
        {
            return Refusal.Missing;
        }

        if (shape is null)
        {
            return Refusal.Unusable;
        }

        if (Given(shape, trip) is { } given)
        {
            at = given;
        }
        else if (Nearest(shape.Line, trip.Stops, seconds, out var why) is { } nearest)
        {
            at = nearest;
        }
        else
        {
            return why;
        }

        for (var i = 1; i < at.Length; i++)
        {
            var straight = TransitLine.Distance((trip.Stops[i - 1].Longitude, trip.Stops[i - 1].Latitude), trip.Stops[i]);
            var time = Math.Max(seconds[i - 1], MinRunSeconds);
            if (Kmh(at[i] - at[i - 1], time) > GtfsTransit.MaxSpeedKmh && Kmh(straight, time) <= GtfsTransit.MaxSpeedKmh)
            {
                return Refusal.TooLong;
            }
        }

        return null;
    }

    /// <summary>Where the feed says each stop is (<c>shape_dist_traveled</c>); null when it does not, or its own positions disagree.</summary>
    private static double[]? Given(Shape shape, ShapedTrip trip)
    {
        if (shape.Travelled is not { } line || trip.Travelled is not { } stops)
        {
            return null;
        }

        var at = new double[stops.Count];
        var point = 1;
        for (var i = 0; i < stops.Count; i++)
        {
            while (point < line.Count - 1 && line[point] < stops[i])
            {
                point++;
            }

            var stretch = line[point] - line[point - 1];
            var share = stretch > 0 ? Math.Clamp((stops[i] - line[point - 1]) / stretch, 0, 1) : 0;
            at[i] = shape.Line.Metres[point - 1] + (share * (shape.Line.Metres[point] - shape.Line.Metres[point - 1]));
            if ((i > 0 && stops[i] < stops[i - 1]) || TransitLine.Distance(shape.Line.PointAt(at[i]), trip.Stops[i]) > MaxStopMetres)
            {
                return null;
            }
        }

        return at;
    }

    /// <summary>
    /// The passes of the line by the stops, never going back, with the least squared distances (and, between passes about
    /// as near, the most even way over the times). A stop just behind the one before shares its place when the line is
    /// near enough to it there.
    /// </summary>
    private static double[]? Nearest(TransitLine line, IReadOnlyList<TransitStop> stops, int[] seconds, out Refusal why)
    {
        why = Refusal.Far;
        var passes = new List<List<(double At, double Off)>>(stops.Count);
        for (var i = 0; i < stops.Count; i++)
        {
            var own = line.Passes(stops[i], MaxStopMetres);
            if (own.Count == 0)
            {
                return null;
            }

            if (i > 0)
            {
                own.AddRange(passes[i - 1].Select(p => (p.At, Off: TransitLine.Distance(line.PointAt(p.At), stops[i]))).Where(p => p.Off <= MaxStopMetres));
            }

            passes.Add([.. own.Distinct().OrderBy(p => p.At)]);
        }

        // The whole line's metres per scheduled second: the measure of an even way.
        var pace = Math.Max(line.Length, 1) / seconds.Sum(s => (double)Math.Max(s, MinRunSeconds));
        var cost = passes[0].Select(p => p.Off * p.Off).ToArray();
        var from = new int[stops.Count][];
        for (var i = 1; i < stops.Count; i++)
        {
            var expected = pace * Math.Max(seconds[i - 1], MinRunSeconds);
            var next = new double[passes[i].Count];
            from[i] = new int[next.Length];
            for (var j = 0; j < next.Length; j++)
            {
                var (best, bestFrom) = (double.PositiveInfinity, 0);
                for (var k = 0; k < cost.Length && passes[i - 1][k].At <= passes[i][j].At; k++)
                {
                    var run = (passes[i][j].At - passes[i - 1][k].At) / expected;
                    var total = cost[k] + (EvennessWeight * run * run);
                    if (total < best)
                    {
                        (best, bestFrom) = (total, k);
                    }
                }

                next[j] = best + (passes[i][j].Off * passes[i][j].Off);
                from[i][j] = bestFrom;
            }

            cost = next;
        }

        var least = cost.Min();
        if (double.IsPositiveInfinity(least))
        {
            why = Refusal.Order;
            return null;
        }

        var at = new double[stops.Count];
        var chosen = Array.IndexOf(cost, least);
        for (var i = stops.Count - 1; i >= 0; i--)
        {
            at[i] = passes[i][chosen].At;
            chosen = i > 0 ? from[i][chosen] : chosen;
        }

        return at;
    }

    /// <summary>
    /// Places on the feed's line as whole metres on the published one, which has fewer points (<paramref name="kept"/>)
    /// and is a little shorter: the first stop's, then the steps to each next one.
    /// </summary>
    private static int[] Steps(double[] at, TransitLine full, TransitLine published, List<int> kept)
    {
        // Kept points that round to the same place are one point of the published line.
        var metres = new double[kept.Count];
        var next = 0;
        for (var i = 0; i < kept.Count; i++)
        {
            var (lon, lat) = full.Points[kept[i]];
            var rounded = (Math.Round(lon * 1e5) / 1e5, Math.Round(lat * 1e5) / 1e5);
            if (next + 1 < published.Points.Count && published.Points[next] != rounded)
            {
                next++;
            }

            metres[i] = published.Metres[next];
        }

        var steps = new int[at.Length];
        int point = 1, last = 0;
        for (var i = 0; i < at.Length; i++)
        {
            while (point < kept.Count - 1 && full.Metres[kept[point]] < at[i])
            {
                point++;
            }

            var (a, b) = (full.Metres[kept[point - 1]], full.Metres[kept[point]]);
            var share = b > a ? Math.Clamp((at[i] - a) / (b - a), 0, 1) : 0;
            var here = Math.Max(last, (int)Math.Round(metres[point - 1] + (share * (metres[point] - metres[point - 1]))));
            steps[i] = here - last;
            last = here;
        }

        return steps;
    }

    /// <summary>The most seconds any of the trips takes from each stop to the next.</summary>
    private static int[] Longest(IEnumerable<IReadOnlyList<int>> times)
    {
        int[]? longest = null;
        foreach (var trip in times)
        {
            longest ??= new int[trip.Count - 1];
            for (var i = 0; i < longest.Length; i++)
            {
                longest[i] = Math.Max(longest[i], trip[i + 1] - trip[i]);
            }
        }

        return longest ?? [];
    }

    /// <summary>
    /// The used lines of <c>shapes.txt</c>, null for one that cannot be used; null (reported) when the file itself cannot
    /// be read: lines are an extra, so the feed's trips are still published.
    /// </summary>
    private static Dictionary<string, Shape?>? ReadShapes(ZipArchive archive, HashSet<string> used, List<GtfsTransitDefect> defects)
    {
        var rows = new Dictionary<string, List<(int Sequence, double Lon, double Lat, double? Travelled)>?>(StringComparer.Ordinal);
        try
        {
            foreach (var row in GtfsFeed.Rows(archive, "shapes.txt", isRequired: false, "shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"))
            {
                var id = row["shape_id"].Trim();
                if (!used.Contains(id))
                {
                    continue;
                }

                if (!rows.TryGetValue(id, out var points))
                {
                    rows[id] = points = [];
                }

                if (Numbers.TryParseFinite(row["shape_pt_lat"], out var lat) && Numbers.TryParseFinite(row["shape_pt_lon"], out var lon)
                    && lat is >= -90 and <= 90 && lon is >= -180 and <= 180
                    && int.TryParse(row["shape_pt_sequence"].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out var sequence))
                {
                    points?.Add((sequence, lon, lat, Travelled(row.Optional("shape_dist_traveled"))));
                }
                else
                {
                    rows[id] = null;
                }
            }
        }
        catch (Exception ex) when (ex is InvalidDataException or FormatException)
        {
            defects.Add(new GtfsTransitDefect("transit.shapes-unreadable", true, "file (shapes.txt) cannot be read; every trip is drawn straight from stop to stop", 1, [ex.Message]));
            return null;
        }

        return rows.ToDictionary(r => r.Key, r => r.Value is null ? null : ToShape(r.Value), StringComparer.Ordinal);
    }

    private static Shape? ToShape(List<(int Sequence, double Lon, double Lat, double? Travelled)> rows)
    {
        // Rows in a line at the same place are one point.
        var points = new List<(int Sequence, double Lon, double Lat, double? Travelled)>();
        foreach (var row in rows.OrderBy(r => r.Sequence))
        {
            if (points.Count == 0 || (points[^1].Lon, points[^1].Lat) != (row.Lon, row.Lat))
            {
                points.Add(row);
            }
        }

        if (points.Count < 2)
        {
            return null;
        }

        var complete = points.All(p => p.Travelled is not null) && points.Zip(points.Skip(1)).All(p => p.First.Travelled <= p.Second.Travelled);
        return new Shape(new TransitLine(points.Select(p => (p.Lon, p.Lat))), complete ? [.. points.Select(p => p.Travelled!.Value)] : null);
    }

    /// <summary>A <c>shape_dist_traveled</c>; null when absent or unreadable.</summary>
    public static double? Travelled(string? text) => Numbers.TryParseFinite(text ?? "", out var value) && value >= 0 ? value : null;

    private static double Kmh(double metres, int seconds) => metres / seconds * 3.6;

    private static string Code(Refusal refusal) => refusal switch
    {
        Refusal.Missing => "transit.shape-missing",
        Refusal.Unusable => "transit.shape-unusable",
        Refusal.Far => "transit.shape-far",
        Refusal.Order => "transit.shape-order",
        _ => "transit.shape-too-long",
    };

    private static string What(Refusal refusal)
    {
        var why = refusal switch
        {
            Refusal.Missing => "name a shape_id that shapes.txt does not define",
            Refusal.Unusable => "have a line without two different points or with an unreadable one",
            Refusal.Far => string.Create(CultureInfo.InvariantCulture, $"have a line that stays over {MaxStopMetres} m away from one of their stops"),
            Refusal.Order => "have a line that does not pass their stops in the order of stop_times.txt (or runs the other way)",
            _ => string.Create(CultureInfo.InvariantCulture, $"have a line that would take over {GtfsTransit.MaxSpeedKmh} km/h between two stops, which the straight way does not"),
        };
        return $"sequences of stops {why}; drawn straight from stop to stop";
    }
}
