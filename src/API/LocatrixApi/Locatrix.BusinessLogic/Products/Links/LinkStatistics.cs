namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// The coefficients of the links step (ADR-0058): ranks with ties averaged, Pearson's r, Spearman's ρ (Pearson's r of
/// the ranks) and the first-order partial correlation. Pure functions over arrays; NaN when a coefficient is undefined
/// (fewer than two values, or no spread on a side).
/// </summary>
public static class LinkStatistics
{
    /// <summary>
    /// The 1-based ranks of <paramref name="values"/>, equal values sharing the average of their positions
    /// ([10, 20, 20, 30] → [1, 2.5, 2.5, 4]).
    /// </summary>
    public static double[] Ranks(IReadOnlyList<double> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var order = Enumerable.Range(0, values.Count).ToArray();
        Array.Sort(order, (a, b) => values[a].CompareTo(values[b]));
        var ranks = new double[values.Count];
        var start = 0;
        while (start < order.Length)
        {
            var end = start;
            while (end + 1 < order.Length && values[order[end + 1]] == values[order[start]])
            {
                end++;
            }

            var rank = (start + end) / 2.0 + 1;
            for (var k = start; k <= end; k++)
            {
                ranks[order[k]] = rank;
            }

            start = end + 1;
        }

        return ranks;
    }

    /// <summary>Pearson's r of two equally long series; NaN with fewer than two pairs or no spread on a side.</summary>
    public static double Pearson(IReadOnlyList<double> x, IReadOnlyList<double> y)
    {
        ArgumentNullException.ThrowIfNull(x);
        ArgumentNullException.ThrowIfNull(y);
        if (x.Count != y.Count)
        {
            throw new ArgumentException("Both series need the same length.", nameof(y));
        }

        var n = x.Count;
        if (n < 2)
        {
            return double.NaN;
        }

        double meanX = 0, meanY = 0;
        for (var i = 0; i < n; i++)
        {
            meanX += x[i];
            meanY += y[i];
        }

        meanX /= n;
        meanY /= n;
        double sxy = 0, sxx = 0, syy = 0;
        for (var i = 0; i < n; i++)
        {
            var dx = x[i] - meanX;
            var dy = y[i] - meanY;
            sxy += dx * dy;
            sxx += dx * dx;
            syy += dy * dy;
        }

        return sxx <= 0 || syy <= 0 ? double.NaN : Math.Clamp(sxy / Math.Sqrt(sxx * syy), -1, 1);
    }

    /// <summary>Spearman's ρ: Pearson's r of the two series' ranks (ties averaged).</summary>
    public static double Spearman(IReadOnlyList<double> x, IReadOnlyList<double> y) => Pearson(Ranks(x), Ranks(y));

    /// <summary>
    /// The |ρ| a pair must reach so that, were no two of the <paramref name="pairsTested"/> pairs linked at all, one of them would
    /// still reach it with a probability of at most <paramref name="level"/> (ADR-0145): the two-sided critical value for
    /// p = level ÷ pairs tested (Bonferroni). Without a link, r of n places has a density in proportion to (1 − r²)^((n − 4) ÷ 2), Student's t with
    /// n − 2 degrees of freedom written in r; with r = sin θ it is cos(θ)^(n − 3), summed here from θ = 90° down. For 42 places and
    /// 53,160 pairs at 0.05: 0.675. An approximation for ranks, as is usual. 1 with fewer than 4 places.
    /// </summary>
    public static double ChanceBound(int n, int pairsTested, double level)
    {
        if (n < 4 || pairsTested < 1)
        {
            return 1;
        }

        const int Steps = 20_000;
        const double Width = Math.PI / 2 / Steps;
        var tail = new double[Steps + 1];
        var density = 0.0; // at 90 degrees
        for (var i = 1; i <= Steps; i++)
        {
            var next = Math.Pow(Math.Sin(i * Width), n - 3); // cos of (90 degrees - i widths)
            tail[i] = tail[i - 1] + (density + next) / 2;
            density = next;
        }

        var wanted = level / pairsTested * tail[Steps];
        var at = Array.FindIndex(tail, t => t >= wanted);
        var steps = at < 1 ? 0 : at - 1 + (wanted - tail[at - 1]) / (tail[at] - tail[at - 1]);
        return Math.Cos(steps * Width);
    }

    /// <summary>
    /// True when the most common value (exact equality) is held by more than half of <paramref name="values"/>: the
    /// stand-outs' rule (<c>StandoutFit.MostlyOneValue</c>, owner, 2026-12-11), for the links since ADR-0145. Exactly half is not.
    /// </summary>
    public static bool MostlyOneValue(IReadOnlyCollection<double> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        return values.Count > 0 && values.CountBy(v => v).Max(c => c.Value) * 2 > values.Count;
    }

    /// <summary>
    /// The first-order partial correlation of X and Y given Z from the three pairwise coefficients:
    /// (rxy − rxz·ryz) ÷ √((1 − rxz²)(1 − ryz²)). NaN when Z explains X or Y entirely (a denominator of 0) or a
    /// coefficient is NaN.
    /// </summary>
    public static double Partial(double rxy, double rxz, double ryz)
    {
        var denominator = (1 - rxz * rxz) * (1 - ryz * ryz);
        if (double.IsNaN(denominator) || double.IsNaN(rxy) || denominator <= 1e-12)
        {
            return double.NaN;
        }

        return Math.Clamp((rxy - rxz * ryz) / Math.Sqrt(denominator), -1, 1);
    }
}
