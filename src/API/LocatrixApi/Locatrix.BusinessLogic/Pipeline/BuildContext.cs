using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Pipeline;

/// <summary>Collects data-quality issues for one build step. Issues are published in build-report.json.</summary>
public sealed class IssueLog
{
    private readonly List<BuildIssue> _issues = [];

    public IReadOnlyList<BuildIssue> Issues => _issues;

    public bool HasErrors => _issues.Any(i => i.Severity == IssueSeverity.Error);

    public bool HasWarnings => _issues.Any(i => i.Severity == IssueSeverity.Warning);

    public void Info(string code, string message, string? context = null) =>
        _issues.Add(new BuildIssue(IssueSeverity.Info, code, message, context));

    public void Warning(string code, string message, string? context = null) =>
        _issues.Add(new BuildIssue(IssueSeverity.Warning, code, message, context));

    public void Error(string code, string message, string? context = null) =>
        _issues.Add(new BuildIssue(IssueSeverity.Error, code, message, context));
}

/// <summary>Everything a dataset builder needs. Builders never write files themselves.</summary>
public sealed class BuildContext(IRawStore raw, GeographyReference geography, IssueLog issues)
{
    public IRawStore Raw { get; } = raw;

    public GeographyReference Geography { get; } = geography;

    public IssueLog Issues { get; } = issues;

    /// <summary>Source rows/cells read, used for the build report.</summary>
    public int RowsRead { get; set; }

    /// <summary>Records a geographic match failure in the issue log.</summary>
    public void ReportUnmatched(GeoMatch match, string context)
    {
        var code = match.Kind == MatchKind.Ambiguous ? Domain.Build.IssueCodes.GeoAmbiguous : Domain.Build.IssueCodes.GeoUnmatched;
        Issues.Warning(code, $"Could not resolve '{match.Input}' to a geographic entity ({match.Kind}).", context);
    }
}

/// <summary>Result of a dataset builder: metadata (without version/paths, filled by the publisher) and observations.</summary>
public sealed record DatasetBuildOutput(DatasetDraft Dataset, IReadOnlyList<Observation> Observations);

/// <summary>Dataset metadata as known to the builder.</summary>
/// <param name="FlagLabels">The source's label for each status flag code its values may carry (ADR-0009 amendment).</param>
/// <param name="Licence">The artifact's own licence when a share-alike source requires one (ADR-0018); null otherwise.</param>
/// <param name="SeriesBreakFlags">The flag codes the source's code list defines as a break in the time series.</param>
/// <param name="CoverageGapFlags">
/// The flag codes that mark "none recorded where the source's coverage is incomplete" rather than a measured value (ADR-0027).
/// </param>
public sealed record DatasetDraft(
    string Id,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<string> SourceIds,
    string TemporalResolution,
    string UpdateFrequency,
    IReadOnlyList<IndicatorDefinition> Indicators,
    IReadOnlyList<string> SourceUrls,
    DateTimeOffset RetrievedAt,
    string? SourceUpdatedAt,
    IReadOnlyList<string> Notes,
    IReadOnlyDictionary<string, string>? FlagLabels = null,
    Licence? Licence = null,
    IReadOnlyCollection<string>? SeriesBreakFlags = null,
    IReadOnlyCollection<string>? CoverageGapFlags = null);

/// <summary>
/// Builds one dataset: discover → fetch → parse → normalize → match → validate (see architecture.md §4).
/// Implementations are registered in DI; adding a dataset means adding one implementation.
/// </summary>
public interface IDatasetBuilder
{
    string DatasetId { get; }

    /// <summary>
    /// Every indicator id the builder can publish, known before it runs. A build may publish fewer (a line no year's
    /// table lists), never another: the pipeline fails the step if the draft names one outside this list. Ratio spec
    /// inputs are checked against it when the pipeline is put together (ADR-0031 amendment).
    /// </summary>
    IReadOnlyCollection<string> IndicatorIds { get; }

    Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct);
}
