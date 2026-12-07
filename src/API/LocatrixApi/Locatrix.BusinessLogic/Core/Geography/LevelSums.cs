using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// County and national values summed from lowest-level (UAT) values, published only where every place of the parent has
/// one; used by every builder that counts per municipality.
/// </summary>
public static class LevelSums
{
    /// <summary>
    /// Sums lowest-level (UAT) values into county and national totals when coverage is complete. <paramref name="sourceTotals"/>
    /// (the source's own county and national totals, by geo id and period; for example Romania's INS TEMPO TOTAL rows) are
    /// checked against the sums and published where the sum is incomplete. The issue texts still name INS, the only source
    /// that gives totals so far (a ratchet line in CountryNeutralityTests until they name the source given by the caller).
    /// </summary>
    public static IEnumerable<Observation> Derive(
        IReadOnlyList<Observation> uatObservations, GeographyReference geography, IssueLog issues,
        IReadOnlyDictionary<(string GeoId, string Period), double>? sourceTotals = null)
    {
        sourceTotals ??= new Dictionary<(string, string), double>();
        var uatsByCounty = geography.AtLevel(GeoLevels.Lau)
            .GroupBy(e => e.ParentId ?? "")
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);

        var countySums = uatObservations
            .Select(o => (Obs: o, Entity: geography.Matcher.ById(o.GeoId)))
            .Where(x => x.Entity?.ParentId is not null)
            .GroupBy(x => (County: x.Entity!.ParentId!, x.Obs.Period, x.Obs.IndicatorId))
            .ToList();

        var derived = new List<Observation>();
        var incomplete = new List<string>(); // "RO121 1992 (76/78)": county-years published from INS's total
        var fromIns = new HashSet<(string, string)>();
        foreach (var g in countySums)
        {
            var expected = uatsByCounty.GetValueOrDefault(g.Key.County);
            var hasIns = sourceTotals.TryGetValue((g.Key.County, g.Key.Period), out var ins);
            if (g.Count() != expected)
            {
                if (hasIns)
                {
                    derived.Add(new Observation(g.Key.IndicatorId, g.Key.County, g.Key.Period, ins));
                    incomplete.Add($"{g.Key.County} {g.Key.Period} ({g.Count()}/{expected})");
                    fromIns.Add((g.Key.County, g.Key.Period));
                }
                else
                {
                    issues.Warning(IssueCodes.SourceMissingPeriod,
                        $"County {g.Key.County} {g.Key.Period}: {g.Count()} of {expected} UATs have values and INS gives no county total; county total not published.");
                }

                continue;
            }

            var sum = g.Sum(x => x.Obs.Value);
            CheckAgainstIns(g.Key.County, g.Key.Period, sum);
            derived.Add(new Observation(g.Key.IndicatorId, g.Key.County, g.Key.Period, sum));
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        foreach (var g in derived.GroupBy(o => (o.Period, o.IndicatorId)).ToList())
        {
            var complete = g.Count() == counties && g.All(o => !fromIns.Contains((o.GeoId, o.Period)));
            if (complete)
            {
                var sum = g.Sum(o => o.Value);
                CheckAgainstIns(geography.CountryCode, g.Key.Period, sum);
                derived.Add(new Observation(g.Key.IndicatorId, geography.CountryCode, g.Key.Period, sum));
            }
            else if (sourceTotals.TryGetValue((geography.CountryCode, g.Key.Period), out var national))
            {
                derived.Add(new Observation(g.Key.IndicatorId, geography.CountryCode, g.Key.Period, national));
            }
        }

        if (incomplete.Count > 0)
        {
            issues.Info("value.ins_total_used",
                $"{incomplete.Count} county-years have UATs without a value (UATs created later); INS's county total is published for them, and INS's national total for those years: {string.Join(", ", incomplete.Take(15))}{(incomplete.Count > 15 ? ", …" : "")}");
        }

        return derived;

        void CheckAgainstIns(string geoId, string period, double sum)
        {
            if (sourceTotals.TryGetValue((geoId, period), out var total) && Math.Abs(total - sum) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid,
                    $"{geoId} {period}: the sum of the UATs ({sum.ToString(CultureInfo.InvariantCulture)}) differs from INS's total ({total.ToString(CultureInfo.InvariantCulture)}); the sum is published.");
            }
        }
    }
}
