using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// <c>build-report.json</c>, its sidecar <c>build-inputs.json</c> (<see cref="PublishedBuildInputs"/>, ADR-0038,
/// 2026-12-04 amendment), <c>build-freshness.json</c> (when each step's sources were last checked) and the issue files of steps with many issues (<see cref="PublishedBuildIssues"/>, 2026-12-14
/// amendment): the report without the steps' source file lists and long issue lists, and those next to it.
/// </summary>
public sealed class BuildReportFiles(IArtifactStore store)
{
    /// <summary>The report's file name.</summary>
    public const string FileName = "build-report.json";

    /// <summary>The file with the dates of the report's freshness checks (<see cref="BuildFreshness"/>).</summary>
    public const string FreshnessFileName = "build-freshness.json";

    /// <summary>
    /// The previous build report with each step's source files put back from the sidecar and its issues from its issue
    /// file; null when there is none. A report without a version (the contract before ADR-0063) is read as one of the
    /// current version.
    /// </summary>
    /// <exception cref="InvalidDataException">The report has a version this build does not read.</exception>
    public BuildReport? Read()
    {
        if (store.Read(FileName) is not { } bytes || JsonSerializer.Deserialize<BuildReport>(bytes, PublishedJson.Indented) is not { } report)
        {
            return null;
        }

        ContractVersion.Check(report.SchemaVersion, FileName);
        var merged = PublishedBuildInputs.Merge(report with { SchemaVersion = ContractVersion.Current },
            PublishedBuildInputs.Parse(store.Read(PublishedBuildInputs.FileName)));
        return PublishedBuildIssues.Merge(merged, store.Read);
    }

    /// <summary>
    /// Writes the sidecar and the issue files first, so a report never names fingerprints or issue files not written
    /// yet; then the report, then deletes the issue files it no longer names (a step that now has few issues, or is gone).
    /// </summary>
    public void Write(BuildReport report)
    {
        var (withoutFiles, inputs) = PublishedBuildInputs.Split(report);
        var (published, issueFiles) = PublishedBuildIssues.Split(withoutFiles);
        store.Write(PublishedBuildInputs.FileName, PublishedBuildInputs.Serialize(inputs));
        foreach (var file in issueFiles)
        {
            store.Write(PublishedBuildIssues.PathOf(file.Id), PublishedBuildIssues.Serialize(file));
        }

        store.Write(FileName, JsonSerializer.SerializeToUtf8Bytes(published, PublishedJson.Indented));
        var checkedAt = new Dictionary<string, DateTimeOffset>(StringComparer.Ordinal);
        foreach (var step in published.Steps)
        {
            if (step.Freshness is { } freshness)
            {
                checkedAt[step.Id] = freshness.CheckedAt;
            }
        }

        store.Write(FreshnessFileName, JsonSerializer.SerializeToUtf8Bytes(
            new BuildFreshness(ContractVersion.Current, checkedAt), PublishedJson.Compact));
        var named = published.Steps.Select(s => s.IssuesFile).OfType<string>().ToHashSet(StringComparer.Ordinal);
        foreach (var stale in store.List(PublishedBuildIssues.Folder).Where(p => !named.Contains(p)))
        {
            store.Delete(stale);
        }
    }
}
