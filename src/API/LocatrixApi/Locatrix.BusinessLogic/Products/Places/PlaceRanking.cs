using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The peers' values of one indicator in one period, ranked the way the web app ranks them (<c>shared/analytics/insights.ts</c>
/// <c>rankAt</c>; ADR-0015, ADR-0027, ADR-0037): best first when the indicator has a direction (lowest first for
/// lower-is-better), otherwise highest first. Only measured values go in: coverage gaps are left out by the caller.
/// Tied values share the better rank; the percentile counts only the peers strictly worse (2026-12-15, owner), so a value
/// most peers share is never "better than 100 %".
/// </summary>
public sealed class RankTable
{
    // Sort keys, ascending = best first: the value for lower-is-better, its negation otherwise.
    private readonly double[] _keys;
    private readonly bool _lowerIsBetter;

    public RankTable(IEnumerable<double> measured, string? direction)
    {
        ArgumentNullException.ThrowIfNull(measured);
        _lowerIsBetter = direction == IndicatorDirection.LowerIsBetter;
        _keys = [.. measured.Select(Key)];
        Array.Sort(_keys);
        // The web app's mean: the sum of the ranked values over their number (shared/colour/color-scale.ts mean).
        Mean = _keys.Length == 0 ? null : _keys.Sum(k => _lowerIsBetter ? k : -k) / _keys.Length;
    }

    /// <summary>Number of measured values (the rank's "of").</summary>
    public int Count => _keys.Length;

    /// <summary>Mean of the measured values; null when there are none.</summary>
    public double? Mean { get; }

    /// <summary>1 + the number of values strictly better than <paramref name="value"/>.</summary>
    public int RankOf(double value) => LowerBound(Key(value)) + 1;

    /// <summary>The number of other measured values equal to <paramref name="value"/> (0 when none or when it is not one of them).</summary>
    public int TiedWith(double value)
    {
        var key = Key(value);
        return Math.Max(0, UpperBound(key) - LowerBound(key) - 1);
    }

    // The first index whose key is not less than (LowerBound) / greater than (UpperBound) the key.
    private int LowerBound(double key) => Bound(key, strict: false);

    private int UpperBound(double key) => Bound(key, strict: true);

    private int Bound(double key, bool strict)
    {
        int lo = 0, hi = _keys.Length;
        while (lo < hi)
        {
            var mid = (lo + hi) >>> 1;
            if (_keys[mid] < key || (strict && _keys[mid] == key))
            {
                lo = mid + 1;
            }
            else
            {
                hi = mid;
            }
        }

        return lo;
    }

    private double Key(double value) => _lowerIsBetter ? value : -value;

    /// <summary>
    /// Share of the other peers strictly worse (or lower) than a place, 0–100, one decimal: (of − rank − tied) ÷ (of − 1) ×
    /// 100, rounded half up like the web app's <c>percentileOf</c> (<c>shared/analytics/distribution.ts</c>): the
    /// numerator × 1000 is exact, so only one division rounds; null when there is no rank or fewer than two peers. Peers
    /// tied with the place count as neither above nor below it.
    /// </summary>
    public static double? Percentile(int? rank, int of, int tied = 0) =>
        rank is { } r && of >= 2 ? Math.Floor((double)((of - r - tied) * 1000) / (of - 1) + 0.5) / 10 : null;
}

/// <summary>
/// Which indicators place files rank (ADR-0048): a sensitive indicator (identity, civic, justice) or a categorical one
/// (its values are codes, the mayor's party) gets no rank, percentile or band rank, so no page can order places by it
/// or call a place "first" or a "stand-out". Modelled indicators are ranked within their own scenario (ADR-0041).
/// </summary>
public static class PlaceRankPolicy
{
    /// <summary>True when places may be ranked by the indicator (the web app's <c>isRanked</c>, <c>shared/indicators/indicator-traits.ts</c>).</summary>
    public static bool IsRanked(IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return indicator.Sensitivity is null && !IsCategorical(indicator);
    }

    /// <summary>
    /// True when places may be ranked by the indicator within its dataset: as <see cref="IsRanked(IndicatorDefinition)"/>,
    /// and not the low or high edge of another indicator's band (ADR-0041 amendment: only the central value is ranked).
    /// </summary>
    public static bool IsRanked(IndicatorDefinition indicator, IEnumerable<IndicatorDefinition> datasetIndicators) =>
        IsRanked(indicator) && !IsBandBound(indicator, datasetIndicators);

    /// <summary>True when the indicator is the low or high edge of a band of another indicator of the dataset.</summary>
    public static bool IsBandBound(IndicatorDefinition indicator, IEnumerable<IndicatorDefinition> datasetIndicators)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        ArgumentNullException.ThrowIfNull(datasetIndicators);
        return datasetIndicators.Any(i => i.Band is { } b
            && (string.Equals(b.Low, indicator.Id, StringComparison.Ordinal) || string.Equals(b.High, indicator.Id, StringComparison.Ordinal)));
    }

    /// <summary>True when the indicator's values are category codes: their mean means nothing either.</summary>
    public static bool IsCategorical(IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return indicator.Categories is { Count: > 0 };
    }
}

/// <summary>
/// Population bands (ADR-0037): the places of a level cut into five groups of equal size (quintiles) by their latest
/// published population, so a small place can be ranked among places of a similar size.
/// </summary>
public static class PopulationBands
{
    /// <summary>Number of bands.</summary>
    public const int Of = 5;

    /// <summary>Bands are cut only for levels with at least this many places; fewer make a band of a handful.</summary>
    public const int MinimumPlaces = 50;

    /// <summary>
    /// The band of each place (1 = the smallest places): places sorted by population (then id), the i-th of n in band
    /// ⌊i × 5 ÷ n⌋ + 1, a place tied with the one before it in that one's band, so equal populations never straddle a
    /// bound. Each band's bounds are populations of its own places.
    /// </summary>
    public static IReadOnlyDictionary<string, BandOf> Cut(IReadOnlyList<(string Id, double Population)> places)
    {
        ArgumentNullException.ThrowIfNull(places);
        var sorted = places.OrderBy(p => p.Population).ThenBy(p => p.Id, StringComparer.Ordinal).ToList();
        var index = new int[sorted.Count];
        for (var i = 0; i < sorted.Count; i++)
        {
            index[i] = i > 0 && sorted[i].Population == sorted[i - 1].Population ? index[i - 1] : (int)((long)i * Of / sorted.Count) + 1;
        }

        var bands = new Dictionary<int, (double From, double To, int Count)>();
        for (var i = 0; i < sorted.Count; i++)
        {
            var population = sorted[i].Population;
            bands[index[i]] = bands.TryGetValue(index[i], out var b)
                ? (Math.Min(b.From, population), Math.Max(b.To, population), b.Count + 1)
                : (population, population, 1);
        }

        var result = new Dictionary<string, BandOf>(StringComparer.Ordinal);
        for (var i = 0; i < sorted.Count; i++)
        {
            var b = bands[index[i]];
            result[sorted[i].Id] = new BandOf(index[i], b.From, b.To, b.Count);
        }

        return result;
    }

    /// <param name="Index">1 (smallest places) to <see cref="Of"/>.</param>
    public sealed record BandOf(int Index, double From, double To, int Count);
}
