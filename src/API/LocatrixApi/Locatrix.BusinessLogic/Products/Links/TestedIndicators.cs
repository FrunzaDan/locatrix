using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// What the links step and the steps over its indicators (relations, ADR-0090) read of each dataset: the indicators the
/// links step tests (<see cref="IndicatorPairs.NotTested"/> null) and any extra indicator asked for (the controls, a
/// population), for <see cref="LatestValues.Read"/>. One rule, so Links found and the relations files list the same set.
/// </summary>
public static class TestedIndicators
{
    /// <summary>
    /// Each dataset with values at a scanned level and something to read: its tested indicators and the extra ones it
    /// holds, in the order given.
    /// </summary>
    /// <param name="published">The country's datasets that did not fail.</param>
    /// <param name="levels">The scanned levels.</param>
    /// <param name="extra">Indicators read even when not tested (controls, populations).</param>
    public static List<(DatasetInfo Dataset, HashSet<string> Indicators)> Wanted(
        IEnumerable<DatasetInfo> published, IReadOnlySet<string> levels, IEnumerable<IndicatorRef> extra)
    {
        ArgumentNullException.ThrowIfNull(published);
        ArgumentNullException.ThrowIfNull(levels);
        ArgumentNullException.ThrowIfNull(extra);
        var extras = extra.ToList();
        var wanted = new List<(DatasetInfo, HashSet<string>)>();
        foreach (var dataset in published.Where(d => d.GeoLevels.Any(levels.Contains)))
        {
            var ids = dataset.Indicators.Where(i => IndicatorPairs.NotTested(i, dataset.Indicators) is null).Select(i => i.Id)
                .Concat(extras.Where(e => e.DatasetId == dataset.Id).Select(e => e.IndicatorId))
                .ToHashSet(StringComparer.Ordinal);
            if (ids.Count > 0)
            {
                wanted.Add((dataset, ids));
            }
        }

        return wanted;
    }
}
