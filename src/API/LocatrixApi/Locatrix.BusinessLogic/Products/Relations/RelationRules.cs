using System.Globalization;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Relations;

/// <summary>What the relations step says of a ratio indicator (ADR-0090): its published inputs and whether it is per inhabitant.</summary>
/// <param name="Inputs">The input indicators, <c>datasetId/indicatorId</c>, sorted; a population or area denominator left out.</param>
/// <param name="PerInhabitant">The denominator is one population indicator (catalog concept <c>population.*</c>, ADR-0057).</param>
public sealed record RatioFacts(IReadOnlyList<string> Inputs, bool PerInhabitant);

/// <summary>
/// The pure rules of the relations files (ADR-0090): the inputs and the per-inhabitant flag of a ratio, rounding, the
/// earlier period, the register ratio.
/// </summary>
public static class RelationRules
{
    /// <summary>The fewest years an earlier period lies before the latest.</summary>
    public const int MinEarlier = 3;

    /// <summary>The most years an earlier period lies before the latest.</summary>
    public const int MaxEarlier = 10;

    /// <summary>The span an earlier period is chosen closest to.</summary>
    public const int TargetEarlier = 5;

    /// <summary>Decimals of the register ratio.</summary>
    public const int RegisterDecimals = 3;

    /// <summary>
    /// (dataset id, indicator id) → its <see cref="RatioFacts"/>, for every ratio of the spec files (ADR-0012). Inputs:
    /// every indicator of the numerator's terms, and of the denominator's unless it is one population or area indicator
    /// (the links step's rule, <see cref="RatioInputMap"/>, at indicator level). Per inhabitant: the denominator is one
    /// term, added, of one indicator whose catalog concept is a population (<c>population.resident</c>,
    /// <c>population.domicile</c>). An observed rate a source publishes per inhabitant is not marked: the population it
    /// divides by is not published with it.
    /// </summary>
    public static IReadOnlyDictionary<(string DatasetId, string IndicatorId), RatioFacts> RatioFactsOf(
        IEnumerable<RatioDatasetSpec> ratios, IReadOnlyList<DatasetInfo> catalog)
    {
        ArgumentNullException.ThrowIfNull(ratios);
        ArgumentNullException.ThrowIfNull(catalog);
        var concepts = catalog
            .SelectMany(d => d.Indicators.Where(i => i.Concept is not null).Select(i => (Key: (d.Id, i.Id), i.Concept)))
            .DistinctBy(x => x.Key)
            .ToDictionary(x => x.Key, x => x.Concept!);
        var map = new Dictionary<(string, string), RatioFacts>();
        foreach (var spec in ratios)
        {
            foreach (var ratio in spec.Ratios)
            {
                var concept = ratio.Denominator.Terms is [{ Sign: 1, Input: { Plus: null or { Count: 0 } } input }]
                    ? concepts.GetValueOrDefault((input.DatasetId, input.IndicatorId))
                    : null;
                var inputs = Parts(ratio.Numerator).ToHashSet(StringComparer.Ordinal);
                if (concept is null || !RatioInputMap.IsSizeConcept(concept))
                {
                    inputs.UnionWith(Parts(ratio.Denominator));
                }

                map[(spec.Id, ratio.Indicator.Id)] = new RatioFacts(
                    [.. inputs.Order(StringComparer.Ordinal)], concept?.StartsWith("population.", StringComparison.Ordinal) == true);
            }
        }

        return map;
    }

    private static IEnumerable<string> Parts(RatioOperand operand) =>
        operand.Terms.SelectMany(t => t.Input.Parts.Select(p => $"{t.Input.DatasetId}/{p}"));

    /// <summary>A value rounded to <paramref name="decimals"/> (half away from zero); null for NaN.</summary>
    public static double? Rounded(double value, int decimals) =>
        double.IsFinite(value) ? Math.Round(value, Math.Clamp(decimals, 0, 15), MidpointRounding.AwayFromZero) : null;

    /// <summary>Every value rounded, in place order.</summary>
    public static IReadOnlyList<double?> Rounded(IReadOnlyList<double> values, int decimals)
    {
        ArgumentNullException.ThrowIfNull(values);
        return [.. values.Select(v => Rounded(v, decimals))];
    }

    /// <summary>
    /// The years an earlier period may be (<see cref="MinEarlier"/>–<see cref="MaxEarlier"/> years before
    /// <paramref name="period"/>), in order of preference: closest to <see cref="TargetEarlier"/> years first, the more
    /// recent of two equally close (4 before 6). None when <paramref name="period"/> is not a plain year.
    /// </summary>
    public static IReadOnlyList<string> EarlierCandidates(string period)
    {
        ArgumentNullException.ThrowIfNull(period);
        if (!LinkChanges.IsYear(period))
        {
            return [];
        }

        var year = int.Parse(period, NumberStyles.None, CultureInfo.InvariantCulture);
        return [.. Enumerable.Range(MinEarlier, MaxEarlier - MinEarlier + 1)
            .OrderBy(s => Math.Abs(s - TargetEarlier)).ThenBy(s => s)
            .Select(s => (year - s).ToString(CultureInfo.InvariantCulture))];
    }

    /// <summary>
    /// The earlier period: the first of <see cref="EarlierCandidates"/> whose values (by place index, NaN where none;
    /// null when the period is not published) hold at least <paramref name="minPlaces"/> places; null when none does.
    /// </summary>
    public static (string Period, double[] Values)? Earlier(string period, Func<string, double[]?> valuesAt, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(valuesAt);
        foreach (var candidate in EarlierCandidates(period))
        {
            if (valuesAt(candidate) is { } values && values.Count(double.IsFinite) >= minPlaces)
            {
                return (candidate, values);
            }
        }

        return null;
    }

    /// <summary>
    /// Register ÷ census by place, rounded to <see cref="RegisterDecimals"/>; null where either is missing or the census
    /// is not above 0. Null for the whole level when no place has both.
    /// </summary>
    public static IReadOnlyList<double?>? RegisterRatio(double[]? register, double[]? census)
    {
        if (register is null || census is null || register.Length != census.Length)
        {
            return null;
        }

        var ratios = register.Zip(census, (r, c) => double.IsFinite(r) && double.IsFinite(c) && c > 0 ? Rounded(r / c, RegisterDecimals) : null).ToList();
        return ratios.Any(r => r is not null) ? ratios : null;
    }
}
