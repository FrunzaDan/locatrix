namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The way a train goes between two consecutive passenger stops, as the timetable gives it: the timing points it passes
/// and the metres of railway from each to the next. The same in both directions, so it is written from the stop whose code
/// sorts first.
/// </summary>
/// <param name="Codes">The station codes in order, the two stops included.</param>
/// <param name="Metres">The metres from the point before (0 for the first), one per code.</param>
public sealed record RailWay(IReadOnlyList<string> Codes, IReadOnlyList<int> Metres)
{
    public string From => Codes[0];

    public string To => Codes[^1];

    public int Length { get; } = Metres.Sum();

    /// <summary>The points it passes, which tell two ways between the same stops apart.</summary>
    public string Key { get; } = string.Join('>', Codes);

    /// <summary>
    /// The way through a train's points from one stop to the next; null when both are the same station. A point listed twice
    /// in a row (a train that waits at a station's second post) counts once.
    /// </summary>
    public static RailWay? Of(IReadOnlyList<RailPoint> points)
    {
        ArgumentNullException.ThrowIfNull(points);
        var forward = string.CompareOrdinal(points[0].Code, points[^1].Code) < 0;
        List<string> codes = [];
        List<int> metres = [];
        for (var i = 0; i < points.Count; i++)
        {
            var at = forward ? i : points.Count - 1 - i;
            var before = i == 0 ? 0 : points[forward ? at : at + 1].Metres;
            if (codes.Count > 0 && codes[^1] == points[at].Code)
            {
                metres[^1] += before;
                continue;
            }

            codes.Add(points[at].Code);
            metres.Add(before);
        }

        return codes[0] == codes[^1] ? null : new RailWay(codes, metres);
    }
}

/// <summary>A train with its ways, one per pair of consecutive stops in order.</summary>
/// <param name="Id"><c>operator|number</c>.</param>
/// <param name="Points">Every timing point of the train in order.</param>
/// <param name="Weight">What the train counts for in a sum over trains.</param>
public sealed record RailRun(string Id, IReadOnlyList<RailPoint> Points, double Weight = 1)
{
    public IReadOnlyList<RailWay> Ways { get; } = [.. WaysOf(Points)];

    private static IEnumerable<RailWay> WaysOf(IReadOnlyList<RailPoint> points)
    {
        var last = 0;
        for (var i = 1; i < points.Count; i++)
        {
            if (!points[i].Stops)
            {
                continue;
            }

            if (RailWay.Of([.. points.Skip(last).Take(i - last + 1)]) is { } way)
            {
                yield return way;
            }

            last = i;
        }
    }
}
