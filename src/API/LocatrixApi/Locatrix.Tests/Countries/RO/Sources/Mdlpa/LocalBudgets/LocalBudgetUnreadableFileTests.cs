using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>A year's budget workbook the reader cannot read is reported and left out; the other years are still built.</summary>
public class LocalBudgetUnreadableFileTests
{
    [Theory]
    [MemberData(nameof(BrokenWorkbooks.Names), MemberType = typeof(BrokenWorkbooks))]
    public async Task A_broken_year_is_reported_and_left_out(string broken)
    {
        using var raw = new LoggingRawStore();
        raw.Bodies["centra2019"] = BrokenWorkbooks.Get(broken);
        raw.Bodies["centra2020"] = BrokenWorkbooks.Xlsx();
        var issues = new IssueLog();
        var brokenResource = new CkanResource("Anul 2019", null, "http://www.dpfbl.mdrap.ro/centra2019.xlsx", null);
        var goodResource = new CkanResource("Anul 2020", null, "http://www.dpfbl.mdrap.ro/centra2020.xlsx", null);
        var ct = TestContext.Current.CancellationToken;

        var skipped = LocalBudgetSource.ReadSheets(await raw.GetAsync(LocalBudgetSource.SiteRawSource, brokenResource.Url, ct), "2019", brokenResource, issues);
        var read = LocalBudgetSource.ReadSheets(await raw.GetAsync(LocalBudgetSource.SiteRawSource, goodResource.Url, ct), "2020", goodResource, issues);

        Assert.Null(skipped);
        Assert.NotNull(read);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal(IssueCodes.SourceMissingResource, issue.Code);
        Assert.Equal(brokenResource.Url, issue.Context);
        Assert.StartsWith("2019 (\"Anul 2019\") cannot be read and is left out", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_bug_in_the_code_is_not_taken_for_a_broken_file()
    {
        Assert.False(LocalBudgetSource.IsUnreadable(new KeyNotFoundException()));
        Assert.False(LocalBudgetSource.IsUnreadable(new ArgumentOutOfRangeException()));
    }
}
