using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Checks every indicator's related list (ADR-0084) against the whole catalog: the named dataset must be in it and list
/// records for the named indicator. A link that does not hold is dropped (the indicator keeps its listing, so the web
/// app still says its source gives only totals) and reported, never left pointing at nothing.
/// </summary>
public static class RelatedItemsCheck
{
    /// <summary>The datasets with every related link that does not hold removed, each one reported.</summary>
    public static IReadOnlyList<DatasetInfo> Apply(IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(issues);
        var listed = datasets
            .Where(d => d.Items is not null)
            .ToDictionary(d => d.Id, d => d.Items!.Indicators.ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal);
        return datasets.Select(d => Checked(d, listed, issues)).ToList();
    }

    private static DatasetInfo Checked(DatasetInfo dataset, Dictionary<string, HashSet<string>> listed, IssueLog issues)
    {
        if (!dataset.Indicators.Any(i => i.Listing?.Related is not null))
        {
            return dataset;
        }

        var indicators = dataset.Indicators.Select(indicator =>
        {
            if (indicator.Listing?.Related is not { } related
                || (listed.TryGetValue(related.Dataset, out var ids) && ids.Contains(related.Indicator)))
            {
                return indicator;
            }

            issues.Warning(IssueCodes.ItemsRelatedMissing,
                $"{dataset.Id}/{indicator.Id} names the list of {related.Dataset}/{related.Indicator}, which publishes no records; the link is left out.",
                dataset.Id);
            return indicator with { Listing = indicator.Listing with { Related = null } };
        }).ToList();
        return dataset with { Indicators = indicators };
    }
}
