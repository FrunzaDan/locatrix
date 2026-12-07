using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Twins;

/// <summary>
/// The arithmetic of the twins step (ADR-0066): each basis indicator as a percentile rank among the places compared
/// (robust to skew and units), then each place's nearest places by Euclidean distance over those ranks.
/// </summary>
public static class TwinFinder
{
    /// <summary>
    /// The percentile rank of every value of every column, 0–100: (mid-rank − 1) ÷ (n − 1) × 100, where tied values share
    /// the mean of their ranks (ascending). Indexed [place][column]; every place must have every column.
    /// </summary>
    /// <param name="values">[place][column]: the places' basis values.</param>
    public static double[][] PercentileRanks(IReadOnlyList<IReadOnlyList<double>> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        var n = values.Count;
        var columns = n == 0 ? 0 : values[0].Count;
        var ranks = new double[n][];
        for (var p = 0; p < n; p++)
        {
            ranks[p] = new double[columns];
        }

        var order = new int[n];
        for (var c = 0; c < columns; c++)
        {
            for (var p = 0; p < n; p++)
            {
                order[p] = p;
            }

            var column = c;
            Array.Sort(order, (a, b) => values[a][column].CompareTo(values[b][column]));
            for (var start = 0; start < n;)
            {
                var end = start;
                while (end + 1 < n && values[order[end + 1]][c].Equals(values[order[start]][c]))
                {
                    end++;
                }

                // Ranks start + 1 … end + 1 share their mean; the percentile of the mean rank.
                var percentile = n < 2 ? 50.0 : (((start + end) / 2.0) / (n - 1)) * 100.0;
                for (var i = start; i <= end; i++)
                {
                    ranks[order[i]][c] = percentile;
                }

                start = end + 1;
            }
        }

        return ranks;
    }

    /// <summary>
    /// Each place's <paramref name="count"/> nearest other places by Euclidean distance over <paramref name="ranks"/>,
    /// nearest first; equal distances by id (ordinal). Distances are published with one decimal.
    /// </summary>
    /// <param name="ranks">[place][column] percentile ranks (<see cref="PercentileRanks"/>).</param>
    /// <param name="ids">The places' ids, in the order of <paramref name="ranks"/>.</param>
    public static IReadOnlyList<TwinMatch>[] Nearest(double[][] ranks, IReadOnlyList<string> ids, int count, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(ranks);
        ArgumentNullException.ThrowIfNull(ids);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(count);
        var n = ranks.Length;
        var result = new IReadOnlyList<TwinMatch>[n];
        var best = new (double Squared, int Index)[count];
        for (var p = 0; p < n; p++)
        {
            ct.ThrowIfCancellationRequested();
            var kept = 0;
            for (var q = 0; q < n; q++)
            {
                if (q == p)
                {
                    continue;
                }

                var squared = 0.0;
                for (var c = 0; c < ranks[p].Length; c++)
                {
                    var d = ranks[p][c] - ranks[q][c];
                    squared += d * d;
                }

                if (kept == count && !Before(squared, q, best[count - 1], ids))
                {
                    continue;
                }

                // Insert in order (the list is short: a plain insertion).
                var at = kept < count ? kept++ : count - 1;
                while (at > 0 && Before(squared, q, best[at - 1], ids))
                {
                    best[at] = best[at - 1];
                    at--;
                }

                best[at] = (squared, q);
            }

            result[p] = [.. best.Take(kept).Select(b => new TwinMatch(ids[b.Index], Round(Math.Sqrt(b.Squared))))];
        }

        return result;
    }

    /// <summary>A distance as published: one decimal, half away from zero.</summary>
    public static double Round(double distance) => Math.Round(distance, 1, MidpointRounding.AwayFromZero);

    private static bool Before(double squared, int index, (double Squared, int Index) other, IReadOnlyList<string> ids) =>
        squared < other.Squared || (squared.Equals(other.Squared) && string.CompareOrdinal(ids[index], ids[other.Index]) < 0);
}
