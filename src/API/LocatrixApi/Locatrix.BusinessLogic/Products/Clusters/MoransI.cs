namespace Locatrix.BusinessLogic.Products.Clusters;

/// <summary>Global Moran's I of one indicator (ADR-0086), unrounded.</summary>
/// <param name="N">Places with a value and at least one neighbour with a value.</param>
/// <param name="I">Moran's I with row-standardised weights over those places.</param>
/// <param name="ExpectedI">E[I] = −1/(N−1).</param>
/// <param name="Variance">Var[I] under the normality assumption (Cliff and Ord).</param>
/// <param name="Z">(I − E[I]) / √Var[I].</param>
/// <param name="P">Two-sided p-value of <paramref name="Z"/> under the standard normal.</param>
public sealed record MoransResult(int N, double I, double ExpectedI, double Variance, double Z, double P);

/// <summary>
/// Global Moran's I over a contiguity graph (ADR-0086). Places with a value and at least one neighbour with a value are
/// counted; each counted place's weights are shared equally over its neighbours with a value (row-standardised), so
/// S0 = N. I = (N/S0) Σ w_ij z_i z_j / Σ z_i²; E[I] = −1/(N−1);
/// Var[I] = (N² S1 − N S2 + 3 S0²) / ((N²−1) S0²) − E[I]², with S1 = ½ Σ (w_ij + w_ji)², S2 = Σ_i (Σ_j w_ij + Σ_j w_ji)²
/// (Cliff and Ord); z = (I − E[I]) / √Var[I]; p = two-sided normal.
/// </summary>
public static class MoransI
{
    /// <param name="values">By place index; NaN (or infinity) where a place has none.</param>
    /// <param name="neighbours">By place index: the neighbours' indexes (symmetric: if j is in i's list, i is in j's).</param>
    /// <returns>Null when fewer than 3 places are counted or the values do not vary.</returns>
    public static MoransResult? Compute(IReadOnlyList<double> values, IReadOnlyList<IReadOnlyList<int>> neighbours)
    {
        ArgumentNullException.ThrowIfNull(values);
        ArgumentNullException.ThrowIfNull(neighbours);
        var count = values.Count;
        var valued = new int[count];
        for (var i = 0; i < count; i++)
        {
            foreach (var j in neighbours[i])
            {
                if (double.IsFinite(values[j]))
                {
                    valued[i]++;
                }
            }
        }

        var counted = new List<int>();
        for (var i = 0; i < count; i++)
        {
            if (double.IsFinite(values[i]) && valued[i] > 0)
            {
                counted.Add(i);
            }
        }

        var n = counted.Count;
        if (n < 3)
        {
            return null;
        }

        var mean = counted.Sum(i => values[i]) / n;
        var z = new double[count];
        double sumSquares = 0;
        foreach (var i in counted)
        {
            z[i] = values[i] - mean;
            sumSquares += z[i] * z[i];
        }

        if (sumSquares <= 0)
        {
            return null;
        }

        double cross = 0;
        double s1 = 0;
        double s2 = 0;
        foreach (var i in counted)
        {
            double colSum = 0;
            foreach (var j in neighbours[i])
            {
                if (!double.IsFinite(values[j]))
                {
                    continue;
                }

                var wij = 1.0 / valued[i];
                var wji = 1.0 / valued[j];
                cross += wij * z[i] * z[j];
                s1 += (wij + wji) * (wij + wji);
                colSum += wji;
            }

            s2 += (1 + colSum) * (1 + colSum);
        }

        s1 /= 2;
        double s0 = n;
        var moran = n / s0 * cross / sumSquares;
        var expected = -1.0 / (n - 1);
        var variance = (((double)n * n * s1) - (n * s2) + (3 * s0 * s0)) / (((double)n * n - 1) * s0 * s0) - (expected * expected);
        if (!(variance > 0))
        {
            return null;
        }

        var score = (moran - expected) / Math.Sqrt(variance);
        return new MoransResult(n, moran, expected, variance, score, TwoSidedP(score));
    }

    /// <summary>Two-sided p-value of a standard normal score: erfc(|z|/√2).</summary>
    public static double TwoSidedP(double z) => Erfc(Math.Abs(z) / Math.Sqrt(2));

    /// <summary>
    /// The complementary error function, accurate to about 1e-15 absolute: the non-alternating series
    /// erf(x) = 2/√π · e^(−x²) Σ 2ⁿ x^(2n+1) / (1·3·…·(2n+1)) up to x = 6, the leading asymptotic terms beyond.
    /// </summary>
    public static double Erfc(double x)
    {
        if (x <= 0)
        {
            return 1;
        }

        if (x > 6)
        {
            var inverse = 1 / (2 * x * x);
            return Math.Exp(-x * x) / (x * Math.Sqrt(Math.PI)) * (1 - inverse + (3 * inverse * inverse));
        }

        double term = x;
        var sum = x;
        for (var n = 1; n < 400; n++)
        {
            term *= 2 * x * x / ((2 * n) + 1);
            sum += term;
            if (term < 1e-17 * sum)
            {
                break;
            }
        }

        return 1 - (2 / Math.Sqrt(Math.PI) * Math.Exp(-x * x) * sum);
    }
}
