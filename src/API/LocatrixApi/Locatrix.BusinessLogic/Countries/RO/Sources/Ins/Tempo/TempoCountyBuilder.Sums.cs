using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>Region and country values added up from the counties.</summary>
public sealed partial class TempoCountyBuilder
{
    /// <summary>
    /// Adds up additive indicators where INS gives no row: each development region from its counties (NUTS codes nest),
    /// and the country from every county (or the region a spec label stands for), only when every one has a value.
    /// Where INS gives a region's row and its counties are complete, the two are compared and a difference reported.
    /// </summary>
    private static (HashSet<string> Regions, HashSet<string> Country) Sums(
        Dictionary<(string Indicator, string Geo, int Year), double> given, IReadOnlySet<string> additive, Dictionary<string, int> decimals,
        GeographyReference geography, List<TempoLocalityBuilder.Problem> problems)
    {
        var counties = geography.AtLevel(GeoLevels.Nuts3).ToList();
        var regions = geography.AtLevel(GeoLevels.Nuts2).Select(r => (Region: r, Counties: counties.Where(c => NutsOf(c).StartsWith(NutsOf(r), StringComparison.Ordinal)).ToList()))
            .Where(r => r.Counties.Count > 0)
            .ToList();
        var regionSummed = new HashSet<string>(StringComparer.Ordinal);
        var countrySummed = new HashSet<string>(StringComparer.Ordinal);
        var incomplete = 0;
        var keys = given.Keys.Where(k => additive.Contains(k.Indicator)).Select(k => (k.Indicator, k.Year)).Distinct().OrderBy(k => k.Indicator, StringComparer.Ordinal).ThenBy(k => k.Year).ToList();
        foreach (var (indicator, year) in keys)
        {
            double? ValueOf(string geo) => given.TryGetValue((indicator, geo, year), out var v) ? v : null;
            var tolerance = SpecChecks.SumTolerance(decimals.GetValueOrDefault(indicator), counties.Count);
            foreach (var (region, members) in regions)
            {
                var values = members.Select(c => ValueOf(c.Id)).ToList();
                var complete = values.All(v => v is not null);
                if (ValueOf(region.Id) is { } own)
                {
                    if (complete && Math.Abs(values.Sum(v => v!.Value) - own) > tolerance)
                    {
                        problems.Add(new(IssueCodes.ValueInvalid,
                            $"{indicator} {year}: INS's value for {region.Id} ({Format(own)}) differs from the sum of its counties ({Format(values.Sum(v => v!.Value))}); INS's value is published."));
                    }

                    continue;
                }

                if (!complete)
                {
                    incomplete++;
                    continue;
                }

                given[(indicator, region.Id, year)] = values.Sum(v => v!.Value);
                regionSummed.Add(indicator);
            }

            if (ValueOf(geography.CountryCode) is null && CountryFromParts(counties, regions, ValueOf) is { } national)
            {
                given[(indicator, geography.CountryCode, year)] = national;
                countrySummed.Add(indicator);
            }
        }

        if (incomplete > 0)
        {
            problems.Add(new("value.region_incomplete",
                $"{incomplete} region-years without INS's row are left without a value: a county of the region has none.", Warning: false));
        }

        return (regionSummed, countrySummed);
    }

    /// <summary>
    /// The national sum: each region's counties when all have a value, else the region's own value (INS's row, or the
    /// place a spec label stands for), never both; a county in no region needs its own value. Null when any is missing.
    /// </summary>
    private static double? CountryFromParts(
        List<GeoEntity> counties, List<(GeoEntity Region, List<GeoEntity> Counties)> regions, Func<string, double?> valueOf)
    {
        if (counties.Count == 0)
        {
            return null;
        }

        var sum = 0.0;
        foreach (var (region, members) in regions)
        {
            var values = members.Select(c => valueOf(c.Id)).ToList();
            if (values.All(v => v is not null))
            {
                sum += values.Sum(v => v!.Value);
            }
            else if (valueOf(region.Id) is { } own)
            {
                sum += own;
            }
            else
            {
                return null;
            }
        }

        var inRegions = regions.SelectMany(r => r.Counties).Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var county in counties.Where(c => !inRegions.Contains(c.Id)))
        {
            if (valueOf(county.Id) is not { } own)
            {
                return null;
            }

            sum += own;
        }

        return sum;
    }
}
