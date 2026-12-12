using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Standouts;

/// <summary>
/// The stand-outs' arithmetic (ADR-0087), one method for the pipeline and the browser: every column becomes a
/// percentile rank (0–100, ties averaged); the indicator's ranks are fitted on the controls' ranks by least squares with
/// an intercept; the residual standard deviation has n − k − 1 degrees of freedom; z = residual / SD. Pure functions;
/// the fixture <c>Locatrix.Tests/Fixtures/analytics/standouts-fixture.json</c> pins the numbers.
/// </summary>
public static class StandoutFit
{
    /// <summary>
    /// Percentile ranks: (rank − 1) / (n − 1) × 100 with ties sharing their mean rank (<see cref="LinkStatistics.Ranks"/>);
    /// 50 for every value when there is a single one.
    /// </summary>
    public static double[] PercentileRanks(IReadOnlyList<double> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var ranks = LinkStatistics.Ranks(values);
        var n = values.Count;
        for (var i = 0; i < n; i++)
        {
            ranks[i] = n < 2 ? 50.0 : (ranks[i] - 1) / (n - 1) * 100.0;
        }

        return ranks;
    }

    /// <summary>
    /// True when the most common value (exact equality, before ranking) is held by more than half of
    /// <paramref name="values"/> (owner, 2026-12-11): ranks of mostly tied values (shares that are 0 almost everywhere)
    /// make every other place look far from its fit, so such an indicator is not fitted. Exactly half is fitted.
    /// </summary>
    public static bool MostlyOneValue(IReadOnlyList<double> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var counts = new Dictionary<double, int>();
        var most = 0;
        foreach (var value in values)
        {
            var count = counts[value] = counts.GetValueOrDefault(value) + 1;
            most = Math.Max(most, count);
        }

        return most * 2 > values.Count;
    }

    /// <summary>
    /// Fits the indicator's ranks on the controls' ranks over places that have every value (the caller passes only
    /// those). Null when the fit is undefined: fewer than k + 2 places, no spread in the indicator, a control with no
    /// spread or controls that repeat one another (a singular system), or no residual spread.
    /// </summary>
    /// <param name="y">The indicator's values, one per place.</param>
    /// <param name="controls">Each control's values, in the order of <paramref name="y"/>.</param>
    public static StandoutFitResult? Fit(IReadOnlyList<double> y, IReadOnlyList<IReadOnlyList<double>> controls)
    {
        ArgumentNullException.ThrowIfNull(y);
        ArgumentNullException.ThrowIfNull(controls);
        var n = y.Count;
        var k = controls.Count;
        if (controls.Any(c => c.Count != n))
        {
            throw new ArgumentException("Every control needs one value per place.", nameof(controls));
        }

        if (n < k + 2)
        {
            return null;
        }

        var rank = PercentileRanks(y);
        var columns = controls.Select(PercentileRanks).ToArray();

        // Normal equations (XᵀX) b = Xᵀy with X = [1, ranks of the controls].
        var size = k + 1;
        var xtx = new double[size, size];
        var xty = new double[size];
        var row = new double[size];
        for (var p = 0; p < n; p++)
        {
            row[0] = 1;
            for (var c = 0; c < k; c++)
            {
                row[c + 1] = columns[c][p];
            }

            for (var a = 0; a < size; a++)
            {
                xty[a] += row[a] * rank[p];
                for (var b = 0; b < size; b++)
                {
                    xtx[a, b] += row[a] * row[b];
                }
            }
        }

        if (Solve(xtx, xty) is not { } coefficients)
        {
            return null;
        }

        var mean = rank.Average();
        var expected = new double[n];
        double sse = 0, sst = 0;
        for (var p = 0; p < n; p++)
        {
            var fitted = coefficients[0];
            for (var c = 0; c < k; c++)
            {
                fitted += coefficients[c + 1] * columns[c][p];
            }

            expected[p] = fitted;
            sse += (rank[p] - fitted) * (rank[p] - fitted);
            sst += (rank[p] - mean) * (rank[p] - mean);
        }

        // No spread in the indicator, or a fit with no residual spread (z undefined).
        const double Tiny = 1e-9;
        if (sst <= Tiny || sse <= Tiny * sst)
        {
            return null;
        }

        var sd = Math.Sqrt(sse / (n - k - 1));
        var z = new double[n];
        for (var p = 0; p < n; p++)
        {
            z[p] = (rank[p] - expected[p]) / sd;
        }

        return new StandoutFitResult(n, 1 - sse / sst, sd, coefficients, rank, expected, z);
    }

    /// <summary>
    /// The places' stand-outs, from each fitted indicator's z: those with |z| ≥ <paramref name="minAbsZ"/> (unrounded),
    /// largest |z| first, ties by indicator index, at most <paramref name="max"/> per place; rank and expected rank to one
    /// decimal, z to two. Places with none are left out; the rest come by id (ordinal).
    /// </summary>
    /// <param name="ids">The level's place ids.</param>
    /// <param name="fits">Per indicator (its index in the artifact), the place indexes fitted and the fit.</param>
    public static IReadOnlyList<StandoutPlace> Places(
        IReadOnlyList<string> ids, IReadOnlyList<(int[] Places, StandoutFitResult Fit)> fits, double minAbsZ, int max)
    {
        ArgumentNullException.ThrowIfNull(ids);
        ArgumentNullException.ThrowIfNull(fits);
        var found = new List<(int Indicator, int Row, double Z, StandoutFitResult Fit)>?[ids.Count];
        for (var indicator = 0; indicator < fits.Count; indicator++)
        {
            var (places, fit) = fits[indicator];
            for (var row = 0; row < places.Length; row++)
            {
                if (Math.Abs(fit.Z[row]) >= minAbsZ)
                {
                    (found[places[row]] ??= []).Add((indicator, row, fit.Z[row], fit));
                }
            }
        }

        var result = new List<StandoutPlace>();
        foreach (var p in Enumerable.Range(0, ids.Count).Where(p => found[p] is not null).OrderBy(p => ids[p], StringComparer.Ordinal))
        {
            result.Add(new StandoutPlace(ids[p], [.. found[p]!
                .OrderByDescending(s => Math.Abs(s.Z)).ThenBy(s => s.Indicator)
                .Take(max)
                .Select(s => new Standout(s.Indicator, Round(s.Fit.Rank[s.Row], 1), Round(s.Fit.Expected[s.Row], 1), Round(s.Z, 2)))]));
        }

        return result;
    }

    /// <summary>Rounds half away from zero (as the other products do).</summary>
    public static double Round(double value, int digits) => Math.Round(value, digits, MidpointRounding.AwayFromZero) + 0.0; // + 0.0 turns -0 into 0

    /// <summary>Gaussian elimination with partial pivoting; null when the system is singular.</summary>
    private static double[]? Solve(double[,] a, double[] b)
    {
        var size = b.Length;
        var m = (double[,])a.Clone();
        var v = (double[])b.Clone();
        var scale = 0.0;
        for (var i = 0; i < size; i++)
        {
            scale = Math.Max(scale, Math.Abs(m[i, i]));
        }

        for (var col = 0; col < size; col++)
        {
            var pivot = col;
            for (var r = col + 1; r < size; r++)
            {
                if (Math.Abs(m[r, col]) > Math.Abs(m[pivot, col]))
                {
                    pivot = r;
                }
            }

            if (Math.Abs(m[pivot, col]) <= scale * 1e-12)
            {
                return null;
            }

            if (pivot != col)
            {
                for (var c = 0; c < size; c++)
                {
                    (m[col, c], m[pivot, c]) = (m[pivot, c], m[col, c]);
                }

                (v[col], v[pivot]) = (v[pivot], v[col]);
            }

            for (var r = col + 1; r < size; r++)
            {
                var factor = m[r, col] / m[col, col];
                for (var c = col; c < size; c++)
                {
                    m[r, c] -= factor * m[col, c];
                }

                v[r] -= factor * v[col];
            }
        }

        var x = new double[size];
        for (var r = size - 1; r >= 0; r--)
        {
            var sum = v[r];
            for (var c = r + 1; c < size; c++)
            {
                sum -= m[r, c] * x[c];
            }

            x[r] = sum / m[r, r];
        }

        return x;
    }
}

/// <summary>One indicator fitted on the controls (unrounded).</summary>
/// <param name="N">Places fitted.</param>
/// <param name="RSquared">1 − SSE / SST of the indicator's ranks.</param>
/// <param name="ResidualSd">√(SSE / (n − k − 1)), in rank points.</param>
/// <param name="Coefficients">Intercept, then one per control.</param>
/// <param name="Rank">Each place's percentile rank on the indicator.</param>
/// <param name="Expected">Each place's fitted rank.</param>
/// <param name="Z">Each place's (rank − expected) / residual SD.</param>
public sealed record StandoutFitResult(
    int N, double RSquared, double ResidualSd, IReadOnlyList<double> Coefficients, IReadOnlyList<double> Rank, IReadOnlyList<double> Expected, IReadOnlyList<double> Z);
