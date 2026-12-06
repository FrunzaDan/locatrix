using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// A failed build never deletes what was published before: the previous catalog entry stays, marked
/// <see cref="DatasetStatus.Stale"/>, and its files stay as they are. Without a previous entry nothing is published.
/// </summary>
public static class StaleEntries
{
    /// <summary>A builder returned no observations (or no overlay features) to publish: an error, so the report says why.</summary>
    public const string BuildEmpty = "build.empty";

    /// <summary>The previous dataset entry marked stale, or null when there was none.</summary>
    public static DatasetInfo? Keep(DatasetInfo? previous) => previous is null ? null : previous with { Status = DatasetStatus.Stale };

    /// <summary>The previous overlay entry marked stale, or null when there was none.</summary>
    public static OverlayInfo? Keep(OverlayInfo? previous) => previous is null ? null : previous with { Status = DatasetStatus.Stale };

    /// <summary>Reports a builder that returned nothing to publish (<paramref name="items"/>: "observations", "features").</summary>
    public static void ReportEmpty(IssueLog issues, string items, bool previousKept)
    {
        ArgumentNullException.ThrowIfNull(issues);
        issues.Error(BuildEmpty, previousKept
            ? $"The builder returned no {items} to publish; the previous version is kept."
            : $"The builder returned no {items} to publish; nothing was published.");
    }
}
