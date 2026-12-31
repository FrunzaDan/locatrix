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

    private static readonly BudgetLayout Layout = LocalBudgetLayouts.ForYear("2018");

    /// <summary>A budget of 2018 whose totals add up: revenue 300, expenditure 300 by title and by chapter, then <paramref name="change"/>d.</summary>
    private static double[] Budget(params (string Line, double Value)[] change)
    {
        var v = new double[Layout.Columns.Count];
        foreach (var (line, value) in new[] { ("revenue", 300d), ("own_revenue", 300), ("expenditure", 300), ("personnel", 200), ("capital", 100), ("health", 300) }.Concat(change))
        {
            v[Layout.IndexOf(line)] = value;
        }

        return v;
    }

    [Fact]
    public void A_total_is_impossible_only_when_clearly_below_all_its_sums()
    {
        Assert.Empty(LocalBudgetChecks.ImpossibleTotals(Layout, Budget()));
        // Total revenue printed 0 (Tălmaciu 2016); total expenditure holding the next column's amount (Buzău's communes 2018).
        Assert.Equal(["revenue"], LocalBudgetChecks.ImpossibleTotals(Layout, Budget(("revenue", 0))));
        Assert.Equal(["expenditure"], LocalBudgetChecks.ImpossibleTotals(Layout, Budget(("expenditure", 200))));
        // Within 1 %: rounding or a small slip, which the row check reports.
        Assert.Empty(LocalBudgetChecks.ImpossibleTotals(Layout, Budget(("revenue", 298), ("expenditure", 298))));
        // One sum above the total does not condemn it: that sum may be the wrong one. Nor does a line without a value.
        Assert.Empty(LocalBudgetChecks.ImpossibleTotals(Layout, Budget(("personnel", 900))));
        Assert.Empty(LocalBudgetChecks.ImpossibleTotals(Layout, Budget(("health", double.NaN))));
    }

    [Theory]
    [InlineData(LocalBudgetView.Headline, "local_budget_revenue", "local_budget_expenditure")]
    [InlineData(LocalBudgetView.Revenue, "revenue", null)]
    [InlineData(LocalBudgetView.Titles, null, "expenditure")]
    [InlineData(LocalBudgetView.Chapters, null, "expenditure")]
    public void An_impossible_total_is_not_published_and_is_reported_while_its_lines_stay(LocalBudgetView view, string? revenue, string? expenditure)
    {
        var edition = new LocalBudgetEdition("2018", LocalBudgetSource.SiteSource, "f.xlsx", "test://f", DateTimeOffset.UnixEpoch, Layout, 1,
            new Dictionary<string, IReadOnlyList<double>> { ["RO_1017"] = Budget(("revenue", 0), ("expenditure", 200)), ["RO_1213"] = Budget() },
            new Dictionary<string, IReadOnlyList<double>>(), new Dictionary<string, IReadOnlyList<double>>(), null, [], [], []);
        using var source = new LocalBudgetSource();
        var issues = new IssueLog();

        var published = Builder(source, view).Observations(edition, TestGeography.Create(), issues);

        var totals = new[] { revenue, expenditure }.OfType<string>().ToList();
        foreach (var total in totals)
        {
            Assert.Equal(["RO_1213"], published.Where(o => o.IndicatorId == total).Select(o => o.GeoId));
            Assert.Contains(issues.Issues, i => i.Code == "value.total_withheld" && i.Message.Contains($"{total} is printed smaller", StringComparison.Ordinal) && i.Message.Contains("RO_1017", StringComparison.Ordinal));
        }

        Assert.Equal(totals.Count, issues.Issues.Count);
        Assert.Contains(published, o => o.GeoId == "RO_1017");
    }

    /// <summary>The county council's fund leaves own revenue only from 2023: 2019 and 2023 start another series of that one line (Research 18).</summary>
    [Theory]
    [InlineData("2018", LocalBudgetView.Headline, null)]
    [InlineData("2019", LocalBudgetView.Headline, "county_fund_not_apart")]
    [InlineData("2022", LocalBudgetView.Headline, null)]
    [InlineData("2023", LocalBudgetView.Headline, "county_fund_apart")]
    [InlineData("2023", LocalBudgetView.Revenue, null)]
    public void Own_revenue_without_income_tax_breaks_when_the_county_fund_moves(string year, LocalBudgetView view, string? flag)
    {
        var layout = LocalBudgetLayouts.ForYear(year);
        var values = new double[layout.Columns.Count];
        values[layout.IndexOf("own_revenue")] = values[layout.IndexOf("revenue")] = 300;
        var edition = new LocalBudgetEdition(year, LocalBudgetSource.SiteSource, "f.xlsx", "test://f", DateTimeOffset.UnixEpoch, layout, 1,
            new Dictionary<string, IReadOnlyList<double>> { ["RO_1017"] = values },
            new Dictionary<string, IReadOnlyList<double>>(), new Dictionary<string, IReadOnlyList<double>>(), null, [], [], []);
        using var source = new LocalBudgetSource();

        var published = Builder(source, view).Observations(edition, TestGeography.Create());

        Assert.NotEmpty(published);
        Assert.All(published, o => Assert.Equal(o.IndicatorId == "local_budget_own_revenue_excl_income_tax" ? flag : null, o.Flag));
    }
}
