using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Sources.Ckan;

internal static class CountyFixtures
{
    public static BuildContext Context() => new(null!, TestGeography.Create(), new IssueLog());

    public static double? Value(IEnumerable<Observation> observations, string indicator, string geo, string period) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo && o.Period == period)?.Value;

    /// <summary>Rows as the workbook reader returns them, one line per row, cells separated by '|'.</summary>
    public static List<string[]> Rows(string text) =>
        text.Split('\n').Select(l => l.TrimEnd('\r')).Where(l => l.Length > 0).Select(l => l.Split('|')).ToList();
}
