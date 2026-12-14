using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The issues of steps that reported many (ADR-0038, 2026-12-14 amendment on the report's size): each such step's list is
/// written to its own file (<c>build-report/&lt;id&gt;.json</c>, <see cref="BuildStepIssues"/>) and the report keeps only
/// their counts by severity and code (<see cref="BuildStepResult.IssueCounts"/>), so the report the Data operations page
/// opens is about a sixth of its size and the page loads a step's list when the step is opened. No issue is dropped:
/// reading the report puts every list back (<see cref="Merge"/>), so kept steps carry their issues as before. A list that
/// cannot be read back (deleted, another build's, counts that differ) is reported on its step, which then runs again.
/// </summary>
public static partial class PublishedBuildIssues
{
    /// <summary>The folder of the steps' issue files, next to the report.</summary>
    public const string Folder = "build-report";

    /// <summary>A step with more issues than this has them written to its own file; fewer stay in the report.</summary>
    public const int InlineLimit = 10;

    /// <summary>Reported on a step whose issue file could not be read back; the step runs at the next build.</summary>
    public const string UnreadableCode = "build.issues-unreadable";

    private static readonly string[] SeverityOrder = [IssueSeverity.Error, IssueSeverity.Warning, IssueSeverity.Info];

    /// <summary>The path of a step's issue file, relative to the data folder.</summary>
    public static string PathOf(string stepId) => $"{Folder}/{stepId}.json";

    /// <summary>
    /// The report to publish (steps with more than <see cref="InlineLimit"/> issues without them, with their counts and
    /// file) and the files of those steps, in the report's order. A step id that is not a safe file name keeps its issues.
    /// </summary>
    public static (BuildReport Report, IReadOnlyList<BuildStepIssues> Files) Split(BuildReport report)
    {
        ArgumentNullException.ThrowIfNull(report);
        var files = new List<BuildStepIssues>();
        var steps = report.Steps.Select(step =>
        {
            if (step.Issues.Count <= InlineLimit || !SafeId().IsMatch(step.Id))
            {
                return step;
            }

            files.Add(new BuildStepIssues(report.SchemaVersion, step.Id, report.GeneratedAt, step.Issues));
            return step with { Issues = [], IssuesFile = PathOf(step.Id), IssueCounts = Counts(step.Issues) };
        }).ToList();
        return (report with { Steps = steps }, files);
    }

    /// <summary>
    /// The report with every step's issues back from its file (<paramref name="read"/> gives a file's bytes, null when it
    /// is missing). A file that is missing, unreadable, of another step or build, or whose issues differ from the report's
    /// counts leaves its step with one warning (<see cref="UnreadableCode"/>) and no fingerprint, so the step runs again
    /// and writes its issues anew; nothing is filled in.
    /// </summary>
    public static BuildReport Merge(BuildReport report, Func<string, byte[]?> read)
    {
        ArgumentNullException.ThrowIfNull(report);
        ArgumentNullException.ThrowIfNull(read);
        if (report.Steps.All(s => s.IssuesFile is null))
        {
            return report;
        }

        var steps = report.Steps.Select(step =>
        {
            if (step.IssuesFile is not { } path)
            {
                return step;
            }

            var problem = Check(step, report.GeneratedAt, path, read, out var issues);
            return problem is null
                ? step with { Issues = [.. step.Issues, .. issues!], IssuesFile = null, IssueCounts = null }
                : step with
                {
                    Issues = [.. step.Issues, new BuildIssue(IssueSeverity.Warning, UnreadableCode,
                        $"The {step.IssueCounts?.Sum(c => c.Count) ?? 0} issues of this step's last build could not be read back from {path} ({problem}); the step runs again to report them.", path)],
                    IssuesFile = null,
                    IssueCounts = null,
                    Inputs = null,
                };
        }).ToList();
        return report with { Steps = steps };
    }

    /// <summary>A step file's bytes as published.</summary>
    public static byte[] Serialize(BuildStepIssues file) => JsonSerializer.SerializeToUtf8Bytes(file, PublishedJson.Indented);

    /// <summary>Counts by severity (errors, warnings, info) and code (ordinal).</summary>
    public static IReadOnlyList<IssueCount> Counts(IReadOnlyList<BuildIssue> issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        return issues
            .GroupBy(i => (i.Severity, i.Code))
            .Select(g => new IssueCount(g.Key.Severity, g.Key.Code, g.Count()))
            .OrderBy(c => Array.IndexOf(SeverityOrder, c.Severity) is var at and >= 0 ? at : SeverityOrder.Length)
            .ThenBy(c => c.Severity, StringComparer.Ordinal)
            .ThenBy(c => c.Code, StringComparer.Ordinal)
            .ToList();
    }

    private static string? Check(BuildStepResult step, DateTimeOffset generatedAt, string path, Func<string, byte[]?> read, out IReadOnlyList<BuildIssue>? issues)
    {
        issues = null;
        if (read(path) is not { } bytes)
        {
            return "missing";
        }

        BuildStepIssues? file;
        try
        {
            file = JsonSerializer.Deserialize<BuildStepIssues>(bytes, PublishedJson.Indented);
        }
        catch (JsonException ex)
        {
            return $"not an issues file: {ex.Message}";
        }

        if (file?.Issues is null || file.Id != step.Id || file.GeneratedAt != generatedAt)
        {
            return "another step's or another build's file";
        }

        if (!Counts(file.Issues).SequenceEqual(step.IssueCounts ?? []))
        {
            return "its issues differ from the report's counts";
        }

        issues = file.Issues;
        return null;
    }

    /// <summary>Step ids as <c>StepIdRules</c> allows them: lowercase letters, digits and hyphens.</summary>
    [GeneratedRegex("^[a-z0-9][a-z0-9-]*$")]
    private static partial Regex SafeId();
}
