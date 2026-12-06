using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>The input datasets of every ratio indicator of the spec files (ADR-0012), for the links step's pair rule.</summary>
public static class RatioInputMap
{
    /// <summary>
    /// (dataset id, indicator id) → its <see cref="RatioInputs"/>; a denominator of one term whose catalog indicator is a
    /// population or an area (<c>concept</c> <c>population.*</c> or <c>area.*</c>) is left out of
    /// <see cref="RatioInputs.Shared"/>.
    /// </summary>
    public static IReadOnlyDictionary<(string DatasetId, string IndicatorId), RatioInputs> From(
        IEnumerable<RatioDatasetSpec> ratios, IReadOnlyList<DatasetInfo> catalog)
    {
        ArgumentNullException.ThrowIfNull(ratios);
        ArgumentNullException.ThrowIfNull(catalog);
        var concepts = catalog
            .SelectMany(d => d.Indicators.Where(i => i.Concept is not null).Select(i => (Key: (d.Id, i.Id), i.Concept)))
            .ToDictionary(x => x.Key, x => x.Concept!);
        var map = new Dictionary<(string, string), RatioInputs>();
        foreach (var spec in ratios)
        {
            foreach (var ratio in spec.Ratios)
            {
                var every = ratio.Numerator.DatasetIds.Concat(ratio.Denominator.DatasetIds).ToHashSet(StringComparer.Ordinal);
                var shared = ratio.Numerator.DatasetIds.ToHashSet(StringComparer.Ordinal);
                if (!(ratio.Denominator.Terms is [{ Sign: 1, Input: { Plus: null or { Count: 0 } } input }]
                      && concepts.TryGetValue((input.DatasetId, input.IndicatorId), out var concept) && IsSizeConcept(concept)))
                {
                    shared.UnionWith(ratio.Denominator.DatasetIds);
                }

                map[(spec.Id, ratio.Indicator.Id)] = new RatioInputs(shared, every);
            }
        }

        return map;
    }

    /// <summary>A population or an area (ADR-0057): the denominators that only make places comparable.</summary>
    public static bool IsSizeConcept(string concept) =>
        concept.StartsWith("population.", StringComparison.Ordinal) || concept.StartsWith("area.", StringComparison.Ordinal);
}
