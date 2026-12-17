using System.Text.RegularExpressions;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>A population indicator (ADR-0057) with its dataset.</summary>
public sealed record GapsPopulationCandidate(DatasetInfo Dataset, IndicatorDefinition Indicator);

/// <summary>The population a period is weighted by, and the population's period.</summary>
public sealed record GapsWeightSource(GapsPopulationCandidate Population, string Period);

/// <summary>
/// The Gaps tab's "Weight by population" (ADR-0070) computed ahead, so a weighted view loads only the periods it shows: which
/// indicators are weighted (rates: <c>ratioBasis</c> of <c>shared/analytics/inequality.ts</c>), which population each period
/// is weighted by (<c>weightSources</c> and <c>populationsAt</c> of the web app), and the weighted measures
/// (<c>periodWeighting</c> of <c>features/analytics/gaps/gaps-weights.ts</c>). The file names the population of every
/// period; the web app uses these numbers only when it would pick the same, so a rule that drifts costs a download, never
/// a wrong number.
/// </summary>
public static partial class GapsWeights
{
    /// <summary>The population concepts, preferred first (the web app's <c>POPULATION_CONCEPTS</c>).</summary>
    public static readonly IReadOnlyList<string> PopulationConcepts = ["population.resident", "population.domicile"];

    /// <summary>Whether the tab weights the indicator: a rate (not a sum, not itself a population or an area, a unit "per", "%" or "percent").</summary>
    public static bool IsRate(IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return indicator.Aggregation != Aggregation.Sum && indicator.Concept is null && RateUnit().IsMatch(indicator.Unit);
    }

    /// <summary>
    /// The populations published for the country at the level, best first for a value of <paramref name="period"/>: the one
    /// holding that year (else the latest earlier year) first, one with nothing in or before it last; then resident before
    /// domicile; then a published dataset before any other status; then catalog order.
    /// </summary>
    public static IReadOnlyList<GapsPopulationCandidate> PopulationsAt(IReadOnlyList<DatasetInfo> datasets, string countryCode, string level, string? period)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        var year = period is null ? null : YearOf(period);
        var candidates = datasets
            .Where(d => d.CountryCode == countryCode && d.GeoLevels.Contains(level))
            .SelectMany(d => d.Indicators.Where(i => i.Concept is { } c && PopulationConcepts.Contains(c)).Select(i => new GapsPopulationCandidate(d, i)))
            .ToList();
        return [.. candidates
            .Select((c, order) => (c, order,
                Held: year is null ? "" : c.Dataset.Periods.Select(YearOf).Where(y => string.CompareOrdinal(y, year) <= 0).Order(StringComparer.Ordinal).LastOrDefault() ?? "",
                Concept: PopulationConcepts.ToList().IndexOf(c.Indicator.Concept!),
                Clean: c.Dataset.Status == DatasetStatus.Published ? 0 : 1))
            .OrderByDescending(r => r.Held, StringComparer.Ordinal)
            .ThenBy(r => r.Concept)
            .ThenBy(r => r.Clean)
            .ThenBy(r => r.order)
            .Select(r => r.c)];
    }

    /// <summary>
    /// The population of each period's year at the level: the population holding the most of the periods' years first
    /// (then <see cref="PopulationsAt"/>'s order, for the latest period); a period whose year none holds is left out. The
    /// population's period is the one equal to the period, else the latest of the same year.
    /// </summary>
    public static IReadOnlyDictionary<string, GapsWeightSource> Sources(IReadOnlyList<DatasetInfo> datasets, string countryCode, string level, IReadOnlyList<string> periods)
    {
        ArgumentNullException.ThrowIfNull(periods);
        var sources = new Dictionary<string, GapsWeightSource>(StringComparer.Ordinal);
        if (periods.Count == 0)
        {
            return sources;
        }

        var years = periods.Select(YearOf).ToHashSet(StringComparer.Ordinal);
        var ranked = PopulationsAt(datasets, countryCode, level, periods[^1])
            .Select(c => (c, Years: c.Dataset.Periods.Select(YearOf).ToHashSet(StringComparer.Ordinal)))
            .Select(r => (r.c, r.Years, Cover: years.Count(r.Years.Contains)))
            .Where(r => r.Cover > 0)
            .OrderByDescending(r => r.Cover)
            .ToList();
        foreach (var period in periods)
        {
            var year = YearOf(period);
            if (ranked.FirstOrDefault(r => r.Years.Contains(year)) is not { c: not null } best)
            {
                continue;
            }

            var same = best.c.Dataset.Periods.Where(p => YearOf(p) == year).ToList();
            sources[period] = new GapsWeightSource(best.c, same.Contains(period) ? period : same[^1]);
        }

        return sources;
    }

    /// <summary>
    /// One period's weighted measures: the places with a value (in the order given) and a population above 0 are counted,
    /// the others left out and counted; the coefficient of variation and Gini only when no counted value is below 0.
    /// </summary>
    /// <param name="values">(place index, value) of the places with a measured value.</param>
    /// <param name="weights">The population by place index; NaN where a place has none.</param>
    /// <param name="withoutWeight">Gets the indexes of the places left out.</param>
    public static GapsWeighted Measures(
        int population, string populationPeriod, IReadOnlyList<(int Index, double Value)> values, IReadOnlyList<double> weights, ISet<int> withoutWeight)
    {
        ArgumentNullException.ThrowIfNull(values);
        ArgumentNullException.ThrowIfNull(weights);
        ArgumentNullException.ThrowIfNull(withoutWeight);
        var pairs = new List<(double Value, double Weight)>();
        var left = 0;
        foreach (var (index, value) in values)
        {
            var weight = weights[index];
            if (double.IsFinite(weight) && weight > 0)
            {
                pairs.Add((value, weight));
            }
            else
            {
                left++;
                withoutWeight.Add(index);
            }
        }

        var mean = Mean(pairs);
        var ratio = pairs.All(p => p.Value >= 0);
        return new GapsWeighted(population, populationPeriod, pairs.Count, left, mean, ratio ? Cv(pairs, mean) : null, ratio ? Gini(pairs) : null);
    }

    /// <summary>Σ wx ÷ Σ w; null with no pair.</summary>
    public static double? Mean(IReadOnlyList<(double Value, double Weight)> pairs)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        if (pairs.Count == 0)
        {
            return null;
        }

        var total = 0.0;
        var weights = 0.0;
        foreach (var (value, weight) in pairs)
        {
            total += weight * value;
            weights += weight;
        }

        return total / weights;
    }

    /// <summary>√(Σ w(x − μ)² ÷ Σ w) ÷ μ; null under 2 pairs or μ ≤ 0.</summary>
    public static double? Cv(IReadOnlyList<(double Value, double Weight)> pairs, double? mean)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        if (pairs.Count < 2 || mean is not { } m || !(m > 0))
        {
            return null;
        }

        var squares = 0.0;
        var weights = 0.0;
        foreach (var (value, weight) in pairs)
        {
            squares += weight * (value - m) * (value - m);
            weights += weight;
        }

        return Math.Sqrt(squares / weights) / m;
    }

    /// <summary>
    /// 1 − Σₖ (Pₖ − Pₖ₋₁)(Lₖ + Lₖ₋₁), places sorted by value (stable), P the share of the weight, L the share of Σ wx;
    /// null under 2 pairs, a value below 0 or Σ wx of 0.
    /// </summary>
    public static double? Gini(IReadOnlyList<(double Value, double Weight)> pairs)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        if (pairs.Count < 2 || pairs.Any(p => p.Value < 0))
        {
            return null;
        }

        var sorted = pairs.OrderBy(p => p.Value).ToList();
        var weights = 0.0;
        var total = 0.0;
        foreach (var (value, weight) in sorted)
        {
            weights += weight;
            total += weight * value;
        }

        if (!(total > 0))
        {
            return null;
        }

        var area = 0.0;
        double w = 0, t = 0, previousW = 0, previousT = 0;
        foreach (var (value, weight) in sorted)
        {
            w += weight;
            t += weight * value;
            area += ((w / weights) - previousW) * ((t / total) + previousT);
            previousW = w / weights;
            previousT = t / total;
        }

        return 1 - area;
    }

    /// <summary>A period's year: its first four characters (the web app's <c>yearOf</c>).</summary>
    public static string YearOf(string period)
    {
        ArgumentNullException.ThrowIfNull(period);
        return period.Length <= 4 ? period : period[..4];
    }

    [GeneratedRegex(@"%|\bpercent\b|\bper\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript)]
    private static partial Regex RateUnit();
}
