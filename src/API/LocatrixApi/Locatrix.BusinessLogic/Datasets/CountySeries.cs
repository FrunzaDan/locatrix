using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>Shared steps of the county-level builders that read one data.gov.ro package (vehicles, hospitals, doctors).</summary>
public static class CountySeries
{
    /// <summary>Fails the step when the package's CKAN licence is no longer the one the source was verified under.</summary>
    public static void RequireLicence(CkanPackage package, string ckanLicenceId)
    {
        if (!string.Equals(package.LicenseId, ckanLicenceId, StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException(
                $"The licence of {package.Name} is now '{package.LicenseId ?? "none"}', not {ckanLicenceId}; check it before publishing.");
        }
    }

    /// <summary>
    /// The county id for a name as the source writes it, or null (reported as a warning). Alias and wildcard matches are
    /// reported as information, so every irregular spelling is visible in the build report.
    /// </summary>
    public static string? MatchCounty(BuildContext context, string name, string period)
    {
        var match = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, name);
        if (!match.IsMatch)
        {
            context.ReportUnmatched(match, period);
            return null;
        }

        if (match.Kind is MatchKind.Alias or MatchKind.Wildcard)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{name.Trim()}' matched to {match.Entity!.Name} ({match.Kind}).", period);
        }

        return match.Entity!.Id;
    }

    /// <summary>
    /// Compares the source's national total with the sum of its county values and warns when they differ: the national
    /// value is published as the source gives it, the difference is reported.
    /// </summary>
    public static void CheckNationalTotal(IReadOnlyList<Observation> observations, string indicatorId, string countryId, string period, IssueLog issues, double expectedGap = 0)
    {
        var national = observations.Where(o => o.IndicatorId == indicatorId && o.GeoId == countryId && o.Period == period).Select(o => (double?)o.Value).FirstOrDefault();
        if (national is null)
        {
            return;
        }

        var countySum = observations.Where(o => o.IndicatorId == indicatorId && o.GeoId != countryId && o.Period == period).Sum(o => o.Value);
        if (Math.Abs(countySum + expectedGap - national.Value) > 0.5)
        {
            issues.Warning(IssueCodes.ValueOutOfRange,
                $"{indicatorId}: the national total ({national.Value:N0}) is not the sum of the county values ({countySum:N0}){(expectedGap == 0 ? "" : $" plus {expectedGap:N0} outside any county")}.", period);
        }
    }
}
