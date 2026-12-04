using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Pipeline;

/// <summary>The "valid until" issue of a step (flood areas, 2027-02-24): warning within 60 days, error after the date.</summary>
public class ValidityCheckTests
{
    private static readonly DateOnly Today = new(2026, 12, 4);

    private static SourceValidity Until(int days) => new(Today.AddDays(days), "The flood areas");

    [Fact]
    public void Far_from_the_date_there_is_no_issue()
    {
        Assert.Null(ValidityCheck.Evaluate(Until(ValidityCheck.WarnDays + 1), Today));
    }

    [Theory]
    [InlineData(ValidityCheck.WarnDays)]
    [InlineData(1)]
    [InlineData(0)]
    public void Near_or_on_the_date_is_a_warning(int days)
    {
        var issue = ValidityCheck.Evaluate(Until(days), Today)!;

        Assert.Equal((IssueSeverity.Warning, ValidityCheck.Expiring), (issue.Severity, issue.Code));
        Assert.Contains($"in {days} days", issue.Message);
    }

    [Fact]
    public void The_day_after_the_date_is_an_error()
    {
        var issue = ValidityCheck.Evaluate(Until(-1), Today)!;

        Assert.Equal((IssueSeverity.Error, ValidityCheck.Expired), (issue.Severity, issue.Code));
        Assert.Contains("2026-12-03", issue.Message);
    }

    [Fact]
    public void Apply_replaces_the_old_validity_issue_and_keeps_the_others()
    {
        var other = new BuildIssue(IssueSeverity.Info, "overlay.groups", "x");
        var old = new BuildIssue(IssueSeverity.Warning, ValidityCheck.Expiring, "old");
        var step = new BuildStepResult("flood", "overlay", DatasetStatus.Published, DateTimeOffset.UnixEpoch, 1, 1, 1, [other, old]);

        var now = ValidityCheck.Apply(step, Until(-5), Today);

        Assert.Equal([other.Code, ValidityCheck.Expired], now.Issues.Select(i => i.Code));
        Assert.Equal(DatasetStatus.Published, now.Status);
        Assert.Same(now, ValidityCheck.Apply(now, Until(-5), Today));
        Assert.Equal([other], ValidityCheck.Apply(now, Until(400), Today).Issues);
        Assert.Same(step, ValidityCheck.Apply(step, null, Today));
    }
}
