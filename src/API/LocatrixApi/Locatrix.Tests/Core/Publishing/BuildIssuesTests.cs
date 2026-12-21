using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// The report's large issue lists in a file per step (<see cref="PublishedBuildIssues"/>): every issue is kept, read back
/// in its order, and a list that cannot be read back is reported on its step, which then runs again.
/// </summary>
public class BuildIssuesTests
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static readonly DateTimeOffset Built = new(2026, 12, 14, 10, 0, 0, TimeSpan.Zero);

    private static BuildIssue Issue(int i, string severity = IssueSeverity.Warning, string code = "geo.unmatched") =>
        new(severity, code, $"Row {i} matches no place", i % 2 == 0 ? $"file.csv:{i}" : null);

    private static BuildStepResult Step(string id, IReadOnlyList<BuildIssue> issues) =>
        new(id, "dataset", DatasetStatus.Partial, Built, 12, 30, 20, issues)
        {
            Inputs = new StepInputs("hash-" + id, Built, [new InputFile("src", "https://example.org/" + id, "sha")]),
        };

    /// <summary>A report with a step of many issues of three severities and codes, one of few, one without any.</summary>
    private static BuildReport Report()
    {
        IReadOnlyList<BuildIssue> many =
        [
            .. Enumerable.Range(1, 12).Select(i => Issue(i)),
            Issue(13, IssueSeverity.Info, "source.edition"),
            Issue(14, IssueSeverity.Error, "value.invalid"),
            Issue(15),
        ];
        return new BuildReport(ContractVersion.Current, Built,
        [
            Step("xx-many", many),
            Step("xx-few", [.. Enumerable.Range(1, PublishedBuildIssues.InlineLimit).Select(i => Issue(i))]),
            Step("xx-none", []),
        ])
        {
            Run = new BuildRun(BuildModes.All, null, []),
        };
    }

    [Fact]
    public void A_step_with_many_issues_keeps_their_counts_in_the_report_and_its_list_in_a_file()
    {
        var (published, files) = PublishedBuildIssues.Split(Report());

        var many = published.Steps[0];
        Assert.Empty(many.Issues);
        Assert.Equal("build-report/xx-many.json", many.IssuesFile);
        Assert.Equal(
            [new IssueCount(IssueSeverity.Error, "value.invalid", 1), new IssueCount(IssueSeverity.Warning, "geo.unmatched", 13), new IssueCount(IssueSeverity.Info, "source.edition", 1)],
            many.IssueCounts!);
        var file = Assert.Single(files);
        Assert.Equal(("xx-many", Built, 15), (file.Id, file.GeneratedAt, file.Issues.Count));
        Assert.Equal(Report().Steps[0].Issues, file.Issues);

        // Up to the limit, the issues stay in the report.
        Assert.Equal(PublishedBuildIssues.InlineLimit, published.Steps[1].Issues.Count);
        Assert.Null(published.Steps[1].IssuesFile);
        Assert.Null(published.Steps[1].IssueCounts);
        Assert.Null(published.Steps[2].IssuesFile);
    }

    [Fact]
    public void Writing_and_reading_the_report_gives_back_every_issue_in_its_order()
    {
        var store = new MemoryArtifactStore();
        var report = Report();
        new BuildReportFiles(store).Write(report);

        var text = Encoding.UTF8.GetString(store.Files[BuildReportFiles.FileName]);
        Assert.DoesNotContain("Row 15 matches", text, StringComparison.Ordinal);
        Assert.Contains("\"issuesFile\": \"build-report/xx-many.json\"", text, StringComparison.Ordinal);
        Assert.Contains("build-report/xx-many.json", store.Files.Keys);

        var read = new BuildReportFiles(store).Read()!;
        Assert.Equal(report.Steps.Count, read.Steps.Count);
        foreach (var (written, back) in report.Steps.Zip(read.Steps))
        {
            Assert.Equal(written.Issues, back.Issues);
            Assert.Null(back.IssuesFile);
            Assert.Null(back.IssueCounts);
            Assert.Equal(written.Inputs!.Hash, back.Inputs!.Hash);
        }

        // Written again, the files are the same bytes.
        var first = store.Files.ToDictionary(f => f.Key, f => f.Value);
        new BuildReportFiles(store).Write(read);
        Assert.All(first, f => Assert.Equal(f.Value, store.Files[f.Key]));
    }

    [Fact]
    public void A_step_whose_issues_now_fit_in_the_report_leaves_no_file_behind()
    {
        var store = new MemoryArtifactStore();
        new BuildReportFiles(store).Write(Report());
        store.Write("build-report/xx-retired.json", [1]);

        var fewer = Report() with { Steps = [.. Report().Steps.Select(s => s with { Issues = [.. s.Issues.Take(3)] })] };
        new BuildReportFiles(store).Write(fewer);

        Assert.Empty(store.List(PublishedBuildIssues.Folder));
        Assert.Equal(3, new BuildReportFiles(store).Read()!.Steps[0].Issues.Count);
    }

    [Fact]
    public void The_dates_of_the_source_checks_are_also_in_a_small_file_with_only_the_steps_that_were_checked()
    {
        var store = new MemoryArtifactStore();
        var later = Built.AddDays(2);
        BuildStepResult Checked(BuildStepResult step, DateTimeOffset at) =>
            step with { Freshness = new StepFreshness(at, FreshnessStates.No, false, "unchanged", []) };
        var report = Report();
        report = report with { Steps = [Checked(report.Steps[0], Built), report.Steps[1], Checked(report.Steps[2], later)] };

        new BuildReportFiles(store).Write(report);

        var file = JsonSerializer.Deserialize<BuildFreshness>(store.Files["build-freshness.json"], Web)!;
        Assert.Equal(ContractVersion.Current, file.SchemaVersion);
        Assert.Equal([("xx-many", Built), ("xx-none", later)], file.CheckedAt.Select(c => (c.Key, c.Value)));

        // The full report keeps what each check found; a build that checks nothing leaves the small file as it is.
        Assert.Equal(later, new BuildReportFiles(store).Read()!.Steps[2].Freshness!.CheckedAt);
        var bytes = store.Files["build-freshness.json"];
        new BuildReportFiles(store).Write(report with { GeneratedAt = later });
        Assert.Equal(bytes, store.Files["build-freshness.json"]);
    }

    [Theory]
    [InlineData("missing")]
    [InlineData("other build")]
    [InlineData("fewer issues")]
    [InlineData("not json")]
    public void A_list_that_cannot_be_read_back_is_reported_and_its_step_runs_again(string damage)
    {
        var store = new MemoryArtifactStore();
        new BuildReportFiles(store).Write(Report());
        const string path = "build-report/xx-many.json";
        var file = JsonSerializer.Deserialize<BuildStepIssues>(store.Files[path], Web)!;
        switch (damage)
        {
            case "missing":
                store.Delete(path);
                break;
            case "other build":
                store.Write(path, PublishedBuildIssues.Serialize(file with { GeneratedAt = Built.AddDays(-1) }));
                break;
            case "fewer issues":
                store.Write(path, PublishedBuildIssues.Serialize(file with { Issues = [.. file.Issues.Skip(1)] }));
                break;
            default:
                store.Write(path, Encoding.UTF8.GetBytes("{"));
                break;
        }

        var step = new BuildReportFiles(store).Read()!.Steps[0];

        var issue = Assert.Single(step.Issues);
        Assert.Equal((IssueSeverity.Warning, PublishedBuildIssues.UnreadableCode, path), (issue.Severity, issue.Code, issue.Context));
        Assert.Contains("15 issues", issue.Message, StringComparison.Ordinal);
        Assert.Null(step.Inputs);
        Assert.Null(step.IssuesFile);
    }

    [Fact]
    public void A_report_without_issue_files_is_read_as_it_is()
    {
        var store = new MemoryArtifactStore();
        store.Write(BuildReportFiles.FileName, JsonSerializer.SerializeToUtf8Bytes(Report(), Web));

        var read = new BuildReportFiles(store).Read()!;

        Assert.Equal(15, read.Steps[0].Issues.Count);
    }

    private sealed class MemoryArtifactStore : Locatrix.BusinessLogic.Core.Abstractions.IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory + "/", StringComparison.Ordinal) && !k[(relativeDirectory.Length + 1)..].Contains('/', StringComparison.Ordinal)).Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
