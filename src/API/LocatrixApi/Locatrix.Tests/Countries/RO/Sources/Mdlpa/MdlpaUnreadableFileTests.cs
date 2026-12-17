using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

/// <summary>A programme workbook the readers cannot read is reported and skipped; the other files are still read.</summary>
public class MdlpaUnreadableFileTests
{
    [Theory]
    [MemberData(nameof(BrokenWorkbooks.Names), MemberType = typeof(BrokenWorkbooks))]
    public async Task A_broken_workbook_is_reported_and_skipped(string broken)
    {
        using var raw = new LoggingRawStore();
        raw.Bodies["broken.xlsx"] = BrokenWorkbooks.Get(broken);
        raw.Bodies["good.xlsx"] = BrokenWorkbooks.Xlsx();
        var issues = new IssueLog();
        var context = new BuildContext(raw, TestGeography.Create(), issues);
        var source = SourceRegistry.MdlpaProgrammes;

        var skipped = await MdlpaSources.ReadAsync(context, source, new CkanResource("Plati PNDL", "XLSX", "https://data.gov.ro/broken.xlsx", null), TestContext.Current.CancellationToken);
        var read = await MdlpaSources.ReadAsync(context, source, new CkanResource("Plati PNRR", "XLSX", "https://data.gov.ro/good.xlsx", null), TestContext.Current.CancellationToken);

        Assert.Null(skipped);
        Assert.NotNull(read);
        Assert.NotEmpty(read.Value.Sheets);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal(IssueCodes.SourceMissingResource, issue.Code);
        Assert.StartsWith("'https://data.gov.ro/broken.xlsx' could not be fetched or read", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_bug_in_the_code_is_not_taken_for_a_broken_file()
    {
        Assert.False(MdlpaSources.IsUnreadable(new KeyNotFoundException()));
        Assert.False(MdlpaSources.IsUnreadable(new InvalidOperationException()));
    }
}
