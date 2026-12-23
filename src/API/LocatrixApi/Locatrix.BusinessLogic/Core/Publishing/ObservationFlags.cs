using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>The catalog's description of the status flags a dataset's values carry (ADR-0009 amendment, ADR-0027).</summary>
public static class ObservationFlags
{
    /// <summary>
    /// The status flags the published values carry, each with the source's label and a count (ADR-0009 amendment).
    /// A code the source did not describe is published bare and reported, never dropped. Null when no value has a flag.
    /// A code in <paramref name="seriesBreaks"/> (the source's code for a break in the time series) is marked as such,
    /// and so are a code in <paramref name="coverageGaps"/> ("none recorded" where coverage is incomplete, ADR-0027) and one
    /// in <paramref name="smallGroups"/> (too few people or firms to rank, ADR-0103).
    /// </summary>
    public static IReadOnlyList<ObservationFlag>? Describe(
        IReadOnlyList<Observation> observations,
        IReadOnlyDictionary<string, string>? labels,
        IssueLog issues,
        IReadOnlyCollection<string>? seriesBreaks = null,
        IReadOnlyCollection<string>? coverageGaps = null,
        IReadOnlyCollection<string>? smallGroups = null)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(issues);
        var flags = observations
            .Where(o => o.Flag is not null)
            .GroupBy(o => o.Flag!, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => new ObservationFlag(
                g.Key, labels?.GetValueOrDefault(g.Key), g.Count(),
                seriesBreaks?.Contains(g.Key, StringComparer.Ordinal) == true ? true : null,
                coverageGaps?.Contains(g.Key, StringComparer.Ordinal) == true ? true : null,
                smallGroups?.Contains(g.Key, StringComparer.Ordinal) == true ? true : null))
            .ToList();
        foreach (var unknown in flags.Where(f => string.IsNullOrWhiteSpace(f.Label)))
        {
            issues.Warning(IssueCodes.SourceFlagUnknown,
                $"{unknown.Count} values carry the status flag '{unknown.Code}', which the source does not describe; published with the code only.");
        }

        return flags.Count > 0 ? flags : null;
    }
}
