using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Pipeline.Steps;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>What publishing the catalog reports (the changelog's unknown ids) goes on the catalog's own report step.</summary>
public sealed class CatalogIssuesTests
{
    private static readonly DateTimeOffset At = new(2026, 12, 14, 0, 0, 0, TimeSpan.Zero);

    [Fact]
    public void A_warning_is_added_to_the_catalog_step_which_becomes_partial()
    {
        var info = new BuildIssue(IssueSeverity.Info, "texts", "1 text.");
        List<BuildStepResult> steps =
        [
            new("a", "dataset", DatasetStatus.Published, At, 1, 1, 1, []),
            new(CatalogTextsStep.StepId, "texts", DatasetStatus.Published, At, 1, 5, 5, [info]),
        ];
        var issues = new IssueLog();
        issues.Warning("changelog.id-unknown", "overlay lost");

        PipelineRunner.AddCatalogIssues(steps, issues);

        Assert.Equal(DatasetStatus.Published, steps[0].Status);
        Assert.Equal(DatasetStatus.Partial, steps[1].Status);
        Assert.Equal(["texts", "changelog.id-unknown"], steps[1].Issues.Select(i => i.Code));
    }

    [Fact]
    public void Without_the_catalog_step_the_issues_are_a_step_of_their_own_and_none_changes_nothing()
    {
        List<BuildStepResult> steps = [];
        PipelineRunner.AddCatalogIssues(steps, new IssueLog());
        Assert.Empty(steps);

        var issues = new IssueLog();
        issues.Warning("changelog.id-unknown", "overlay lost");
        PipelineRunner.AddCatalogIssues(steps, issues);

        var step = Assert.Single(steps);
        Assert.Equal((CatalogTextsStep.StepId, DatasetStatus.Partial), (step.Id, step.Status));
    }
}
