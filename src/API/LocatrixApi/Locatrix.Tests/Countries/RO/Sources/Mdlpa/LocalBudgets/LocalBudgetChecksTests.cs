using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>The headline dataset of local budgets names totals below zero (research 2026-12-17, money.md §5).</summary>
public class LocalBudgetChecksTests
{
    private static LocalBudgetBuilder Builder(LocalBudgetSource source, LocalBudgetView view) =>
        new(source, new LocalBudgetDatasetSpec("ro-local-budget-uat", LocalBudgetLevel.Uat, view, "T", "D", "public-money", ["budget"]), "ro-local-budget-uat");

    [Fact]
    public void The_headline_dataset_names_negative_totals_and_the_detail_views_declare_nothing()
    {
        using var source = new LocalBudgetSource();
        Assert.Null(Builder(source, LocalBudgetView.Revenue).Checks);
        var checks = Builder(source, LocalBudgetView.Headline).Checks!;
        var range = Assert.Single(checks.Ranges);
        Assert.Equal(["local_budget_revenue", "local_budget_own_revenue", "local_budget_expenditure"], range.Indicators);

        // Moldovița's total revenue in 2018 (−7,768,132 lei, the Ministry's table), placed on a UAT of the test geography.
        var issues = new IssueLog();
        SpecChecks.Run(checks,
            [new Observation("local_budget_revenue", "RO_1017", "2018", -7768132), new Observation("local_budget_expenditure", "RO_1017", "2018", 5), new Observation("local_budget_capital_expenditure", "RO_1017", "2018", -1)],
            TestGeography.Create(), issues);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((SpecChecks.RangeCode, IssueSeverity.Warning), (issue.Code, issue.Severity));
        Assert.Contains("1 values outside 0–… (published as the source gives them)", issue.Message, StringComparison.Ordinal);
        Assert.Contains("2018 (-7768132)", issue.Message, StringComparison.Ordinal);
    }
}
