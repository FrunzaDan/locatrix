using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>
/// The spread of one period's values over the places, as the web app's Gaps tab computes it
/// (<c>src/UI/src/app/shared/analytics/inequality.ts</c>, <c>summarise</c>): n, the mean, the population standard
/// deviation, Gini of non-negative values, the bottom and top fifths (⌊n/5⌋ places each, ties by id) with their mean and
/// median, and the values below 0. Each place counted once. The measures that need a ratio basis (the coefficient of
/// variation, the ratio of the fifths) are left to the reader. The shared fixture
/// <c>Locatrix.Tests/Fixtures/analytics/gaps-fixture.json</c> pins both sides.
/// </summary>
public static class GapsMeasures
{
    /// <summary>Fewer places than this: no fifths (as the web app's <c>MIN_INEQUALITY_PLACES</c>).</summary>
    public const int MinPlaces = 5;

    /// <summary>One period's measures; <paramref name="values"/> in the order the places are listed (the sums follow it).</summary>
    public static GapsPeriod Summarise(string period, IReadOnlyList<(string Id, double Value)> values)
    {
        ArgumentNullException.ThrowIfNull(period);
        ArgumentNullException.ThrowIfNull(values);
        var n = values.Count;
        if (n == 0)
        {
            return new GapsPeriod(period, 0);
        }

        var sum = 0.0;
        foreach (var (_, v) in values)
        {
            sum += v;
        }

        var mean = sum / n;
        var squares = 0.0;
        foreach (var (_, v) in values)
        {
            squares += (v - mean) * (v - mean);
        }

        var negatives = values.Count(v => v.Value < 0);
        var (bottom, top) = Fifths(values);
        return new GapsPeriod(period, n, mean, Math.Sqrt(squares / n), Gini([.. values.Select(v => v.Value)]), bottom, top,
            negatives > 0 ? negatives : null);
    }

    /// <summary>Gini of non-negative values (0 all equal); null under 2 values, a negative, a non-finite value or a sum of 0.</summary>
    public static double? Gini(IReadOnlyList<double> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var n = values.Count;
        if (n < 2 || values.Any(v => v < 0 || !double.IsFinite(v)))
        {
            return null;
        }

        var sorted = values.Order().ToArray();
        var total = 0.0;
        var weighted = 0.0;
        for (var i = 0; i < n; i++)
        {
            total += sorted[i];
            weighted += (i + 1) * sorted[i];
        }

        return total > 0 ? 2 * weighted / (n * total) - (n + 1.0) / n : null;
    }

    /// <summary>The bottom and top fifths by value, ties by id (ordinal); null under <see cref="MinPlaces"/> places.</summary>
    public static (GapsFifth? Bottom, GapsFifth? Top) Fifths(IReadOnlyList<(string Id, double Value)> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var n = values.Count;
        if (n < MinPlaces)
        {
            return (null, null);
        }

        var sorted = values.OrderBy(v => v.Value).ThenBy(v => v.Id, StringComparer.Ordinal).Select(v => v.Value).ToArray();
        var k = n / 5;
        return (Fifth(sorted[..k]), Fifth(sorted[(n - k)..]));
    }

    private static GapsFifth Fifth(double[] values)
    {
        var sum = 0.0;
        foreach (var v in values)
        {
            sum += v;
        }

        var sorted = values.Order().ToArray();
        var mid = sorted.Length / 2;
        var median = sorted.Length % 2 == 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
        return new GapsFifth(values.Length, sum / values.Length, median);
    }
}
