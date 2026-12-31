using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The observations a dataset publishes: only finite values, one per indicator, place and period, sorted; and the columns
/// of their rows, with <c>flag</c> only when a value has a flag (ADR-0009, 2026-12-02 amendment). The files held these rows
/// until contract 5 (<see cref="ObservationLayout"/> since); the dataset's version is still their hash
/// (<see cref="ArtifactVersion.ContentHash"/>), so a new file layout is no new version.
/// </summary>
public static class ObservationRows
{
    /// <summary>Values that are not finite numbers (NaN, ±Infinity) were dropped before publishing: an error.</summary>
    public const string ObservationNonFinite = "observation.non-finite";

    /// <summary>How many dropped values an <see cref="ObservationNonFinite"/> issue names.</summary>
    private const int NonFiniteExamples = 5;

    /// <summary>The columns of a file without flags.</summary>
    private static readonly string[] Columns = ["indicator", "geo", "period", "value"];

    /// <summary>The columns of a file in which a value has a flag.</summary>
    private static readonly string[] FlaggedColumns = [.. Columns, "flag"];

    /// <summary>
    /// The observations with a finite value; the others are dropped with one error that counts them and names a few
    /// (JSON has no NaN or ±Infinity: such a value is never published, and never silently).
    /// </summary>
    public static IReadOnlyList<Observation> Finite(IReadOnlyList<Observation> observations, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(issues);
        var dropped = observations.Where(o => !double.IsFinite(o.Value)).ToList();
        if (dropped.Count == 0)
        {
            return observations;
        }

        var examples = dropped.Take(NonFiniteExamples)
            .Select(o => $"{o.IndicatorId}/{o.GeoId}/{o.Period} = {o.Value.ToString(CultureInfo.InvariantCulture)}");
        issues.Error(ObservationNonFinite,
            $"{dropped.Count} value(s) are not finite numbers (NaN or ±Infinity) and were not published, e.g. {string.Join(", ", examples)}.");
        return [.. observations.Where(o => double.IsFinite(o.Value))];
    }

    /// <summary>The observations sorted by indicator, place and period; a repeated one is dropped with a warning (first kept).</summary>
    public static List<Observation> Deduplicate(IReadOnlyList<Observation> observations, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(issues);
        var result = new List<Observation>(observations.Count);
        foreach (var o in observations
                     .OrderBy(o => o.IndicatorId, StringComparer.Ordinal)
                     .ThenBy(o => o.GeoId, StringComparer.Ordinal)
                     .ThenBy(o => o.Period, StringComparer.Ordinal))
        {
            // Sorted, so a repeated one follows the one kept; the sort is stable, so that is the first given.
            if (result.Count > 0 && result[^1] is var kept && kept.Period == o.Period && kept.GeoId == o.GeoId && kept.IndicatorId == o.IndicatorId)
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate observation {o.IndicatorId}/{o.GeoId}/{o.Period}; first kept.");
                continue;
            }

            result.Add(o);
        }

        return result;
    }

    /// <summary>The columns of the observations' rows: four, or five with the <c>flag</c> column when a value has a flag.</summary>
    public static IReadOnlyList<string> ColumnsOf(IReadOnlyList<Observation> observations) => HasFlags(observations) ? FlaggedColumns : Columns;

    /// <summary>Whether a value has a flag.</summary>
    internal static bool HasFlags(IReadOnlyList<Observation> observations)
    {
        ArgumentNullException.ThrowIfNull(observations);
        return observations.Any(o => o.Flag is not null);
    }
}
