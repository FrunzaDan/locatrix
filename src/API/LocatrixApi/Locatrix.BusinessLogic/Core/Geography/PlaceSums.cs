using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>Amounts measured in the lowest-level places, with their sums in the places above.</summary>
public static class PlaceSums
{
    /// <summary>
    /// An observation for every place in <paramref name="values"/> (a place without one gets none) and the sums of the
    /// rounded values in its parent and the country.
    /// </summary>
    public static IEnumerable<Observation> Observations(
        string indicatorId, string period, IReadOnlyDictionary<string, double> values, GeographyReference geography, int decimals)
    {
        ArgumentNullException.ThrowIfNull(values);
        ArgumentNullException.ThrowIfNull(geography);
        double Round(double v) => Math.Round(v, decimals, MidpointRounding.AwayFromZero);
        var sums = new SortedDictionary<string, double>(StringComparer.Ordinal);
        var result = new List<Observation>();
        foreach (var place in geography.AtLevel(GeoLevels.Lau).Where(p => values.ContainsKey(p.Id)).OrderBy(p => p.Id, StringComparer.Ordinal))
        {
            var value = Round(values[place.Id]);
            result.Add(new Observation(indicatorId, place.Id, period, value));
            foreach (var above in new[] { place.ParentId, geography.CountryCode }.OfType<string>())
            {
                sums[above] = sums.GetValueOrDefault(above) + value;
            }
        }

        return result.Concat(sums.Select(s => new Observation(indicatorId, s.Key, period, Round(s.Value))));
    }
}
