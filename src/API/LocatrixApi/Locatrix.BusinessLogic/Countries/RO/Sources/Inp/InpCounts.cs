using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// What the two National Heritage Institute (INP) count datasets share: one value for every UAT, a 0 kept and flagged as
/// "none listed" (the registers say what they list, not what exists; ADR-0027), county and national sums.
/// </summary>
public static class InpCounts
{
    /// <summary>The flag of a UAT the register lists nothing in.</summary>
    public const string NoneListedFlag = "unlisted";

    /// <summary>The catalog label of <see cref="NoneListedFlag"/>.</summary>
    public const string NoneListedLabel = "none listed in the INP register";

    public static readonly IReadOnlyList<string> DerivedLevels = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>The year in a resource name such as "INP-Lacase-2014-02-20.csv" or "inp-muzee-edm-2025-10-18.xml", or null.</summary>
    public static string? YearOf(string? text)
    {
        if (text is null)
        {
            return null;
        }

        // No match timeout (it measures wall time and fires on a CPU-starved machine): no nested quantifiers, so linear.
        var match = System.Text.RegularExpressions.Regex.Match(text, @"(?<!\d)(?<year>(19|20)\d{2})-(?<month>\d{2})-(?<day>\d{2})(?!\d)", System.Text.RegularExpressions.RegexOptions.CultureInvariant);
        return match.Success ? match.Groups["year"].Value : null;
    }

    /// <summary>The date ("2025-10-18") in a resource name, or null; used to pick the latest of several files.</summary>
    public static string? DateOf(string? text)
    {
        if (text is null)
        {
            return null;
        }

        var match = System.Text.RegularExpressions.Regex.Match(text, @"(?<!\d)(?<date>(19|20)\d{2}-\d{2}-\d{2})(?!\d)", System.Text.RegularExpressions.RegexOptions.CultureInvariant);
        return match.Success ? match.Groups["date"].Value : null;
    }

    /// <summary>
    /// A value for every UAT of the geography (0 when the register lists none there, flagged), then the county and national
    /// sums. Counts for ids that are not UATs are ignored.
    /// </summary>
    public static List<Observation> Observations(
        string indicatorId, string period, IReadOnlyDictionary<string, int> perUat, GeographyReference geography, IssueLog issues)
    {
        var values = geography.AtLevel(GeoLevels.Lau)
            .Select(uat =>
            {
                var n = perUat.GetValueOrDefault(uat.Id);
                return new Observation(indicatorId, uat.Id, period, n, n == 0 ? NoneListedFlag : null);
            })
            .ToList();
        values.AddRange(LevelSums.Derive(values, geography, issues, TotalsSource));
        return values;
    }

    /// <summary>How the issue texts of the sums name the national totals' source (Romania's pack: its <c>StatisticsOffice</c>).</summary>
    private const string TotalsSource = "INS";

    public static string Count(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
}
