using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The indexes in the manifest of a dataset published in yearly parts (ADR-0009, 2026-12-03 amendment), which let a view
/// load only the years it needs.
/// </summary>
public static class ObservationManifest
{
    /// <summary>
    /// Each indicator's periods with at least one value, per geographic level, so a view can list the periods it may
    /// show and then load only the years it needs.
    /// </summary>
    public static SortedDictionary<string, SortedDictionary<string, List<string>>> Coverage(
        IEnumerable<Observation> observations, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var coverage = new SortedDictionary<string, SortedDictionary<string, List<string>>>(StringComparer.Ordinal);
        foreach (var byIndicator in observations.GroupBy(o => o.IndicatorId, StringComparer.Ordinal))
        {
            var byLevel = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var level in byIndicator.GroupBy(o => geography.Matcher.ById(o.GeoId)?.Level))
            {
                if (level.Key is null)
                {
                    continue;
                }

                byLevel[level.Key] = [.. level.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal)];
            }

            coverage[byIndicator.Key] = byLevel;
        }

        return coverage;
    }

    /// <summary>
    /// Per indicator, the places whose last row is in a year before the indicator's last year, grouped by that year.
    /// Every other place with a row has its last one in the indicator's last year, so a place's profile loads the years
    /// of its latest values in one go.
    /// </summary>
    public static SortedDictionary<string, SortedDictionary<string, List<string>>> Earlier(IEnumerable<Observation> observations)
    {
        var earlier = new SortedDictionary<string, SortedDictionary<string, List<string>>>(StringComparer.Ordinal);
        foreach (var byIndicator in observations.GroupBy(o => o.IndicatorId, StringComparer.Ordinal))
        {
            var lastYearOf = byIndicator
                .GroupBy(o => o.GeoId, StringComparer.Ordinal)
                .ToDictionary(g => g.Key, g => g.Select(o => o.Period[..4]).Max(StringComparer.Ordinal)!, StringComparer.Ordinal);
            var last = lastYearOf.Values.Max(StringComparer.Ordinal)!;
            var byYear = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var (geoId, year) in lastYearOf.Where(p => p.Value != last).OrderBy(p => p.Key, StringComparer.Ordinal))
            {
                if (!byYear.TryGetValue(year, out var places))
                {
                    byYear[year] = places = [];
                }

                places.Add(geoId);
            }

            if (byYear.Count > 0)
            {
                earlier[byIndicator.Key] = byYear;
            }
        }

        return earlier;
    }
}
