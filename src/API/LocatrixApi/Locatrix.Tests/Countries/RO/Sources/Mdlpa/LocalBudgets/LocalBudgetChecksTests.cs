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
    private static LocalBudgetBuilder Builder(LocalBudgetSource source, LocalBudgetView view, LocalBudgetLevel level = LocalBudgetLevel.Uat) =>
        new(source, new LocalBudgetDatasetSpec("ro-local-budget-uat", level, view, "T", "D", "public-money", ["budget"]), "ro-local-budget-uat");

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

    /// <summary>The breaks the Ministry's tables show without a word on them (Research 18 and 19): on their own lines, and on no other.</summary>
    [Theory]
    [InlineData("2017", LocalBudgetLevel.Uat, LocalBudgetView.Headline, null, "")]
    [InlineData("2018", LocalBudgetLevel.Uat, LocalBudgetView.Headline, "amounts_lower_2018", "local_budget_expenditure local_budget_personnel_expenditure local_budget_revenue")]
    [InlineData("2018", LocalBudgetLevel.Uat, LocalBudgetView.Revenue, "amounts_lower_2018", "revenue vat_local_decentralised")]
    [InlineData("2018", LocalBudgetLevel.Uat, LocalBudgetView.Titles, "amounts_lower_2018", "expenditure personnel")]
    [InlineData("2018", LocalBudgetLevel.Uat, LocalBudgetView.Chapters, "amounts_lower_2018", "education expenditure")]
    [InlineData("2018", LocalBudgetLevel.CountyCouncil, LocalBudgetView.Headline, null, "")]
    [InlineData("2018", LocalBudgetLevel.CountyCouncil, LocalBudgetView.Chapters, "council_education_lower_2018", "education")]
    [InlineData("2019", LocalBudgetLevel.Uat, LocalBudgetView.Headline, "county_fund_not_apart", "local_budget_own_revenue_excl_income_tax")]
    [InlineData("2022", LocalBudgetLevel.Uat, LocalBudgetView.Headline, null, "")]
    [InlineData("2023", LocalBudgetLevel.Uat, LocalBudgetView.Headline, "county_fund_apart", "local_budget_own_revenue_excl_income_tax")]
    [InlineData("2023", LocalBudgetLevel.Uat, LocalBudgetView.Revenue, null, "")]
    [InlineData("2025", LocalBudgetLevel.Uat, LocalBudgetView.Headline, "equalisation_split_2025", "local_budget_own_revenue")]
    [InlineData("2025", LocalBudgetLevel.CountyCouncil, LocalBudgetView.Revenue, "equalisation_split_2025", "own_revenue vat_equalisation")]
    [InlineData("2025", LocalBudgetLevel.Uat, LocalBudgetView.Revenue, "equalisation_split_2025", "own_revenue vat_equalisation")]
    [InlineData("2025", LocalBudgetLevel.Uat, LocalBudgetView.Titles, null, "")]
    public void A_line_whose_series_breaks_is_flagged_in_the_first_year_after(string year, LocalBudgetLevel level, LocalBudgetView view, string? flag, string lines)
    {
        var layout = LocalBudgetLayouts.ForYear(year);
        var values = new double[layout.Columns.Count];
        values[layout.IndexOf("own_revenue")] = values[layout.IndexOf("revenue")] = 300;
        var none = new Dictionary<string, IReadOnlyList<double>>();
        var edition = new LocalBudgetEdition(year, LocalBudgetSource.SiteSource, "f.xlsx", "test://f", DateTimeOffset.UnixEpoch, layout, 1,
            level == LocalBudgetLevel.Uat ? new Dictionary<string, IReadOnlyList<double>> { ["RO_1017"] = values } : none, none,
            level == LocalBudgetLevel.CountyCouncil ? new Dictionary<string, IReadOnlyList<double>> { ["RO121"] = values } : none, null, [], [], []);
        using var source = new LocalBudgetSource();

        var published = Builder(source, view, level).Observations(edition, TestGeography.Create());

        Assert.NotEmpty(published);
        var flagged = published.Where(o => o.Flag is not null).ToList();
        Assert.Equal(lines, string.Join(' ', flagged.Select(o => o.IndicatorId).Order(StringComparer.Ordinal)));
        Assert.All(flagged, o => Assert.Equal(flag, o.Flag));
    }

    [Fact]
    public void Every_break_names_published_lines_and_says_what_it_is()
    {
        LocalBudgetView[] views = [LocalBudgetView.Headline, LocalBudgetView.Revenue, LocalBudgetView.Titles, LocalBudgetView.Chapters];
        using var source = new LocalBudgetSource();
        var ids = views.SelectMany(v => Builder(source, v).IndicatorIds).ToHashSet(StringComparer.Ordinal);

        Assert.All(LocalBudgetBuilder.Breaks.SelectMany(b => b.Lines), line => Assert.Contains(line, ids));
        Assert.All(LocalBudgetBuilder.Breaks, b => Assert.StartsWith("break in series: ", b.Break.Label, StringComparison.Ordinal));
        Assert.Distinct(LocalBudgetBuilder.Breaks.Select(b => b.Break.Code));
    }
}
