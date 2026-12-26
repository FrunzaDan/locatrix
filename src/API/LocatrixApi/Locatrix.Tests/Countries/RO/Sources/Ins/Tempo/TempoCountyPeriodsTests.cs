using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

/// <summary>Years added up from months (EXP101J), values with no county, and a matrix INS continues in another (FOM106E → FOM106H).</summary>
public class TempoCountyPeriodsTests
{
    private static readonly string[] Months =
        ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"];

    [Fact]
    public void Only_years_with_twelve_months_are_read_and_the_unfinished_one_is_reported()
    {
        var options = Months.Select((m, i) => new TempoOption($"Luna {m} 2025", i, null))
            .Concat(Months.Take(9).Select((m, i) => new TempoOption($"Luna {m} 2026", 100 + i, null))).ToList();
        var issues = new IssueLog();

        var months = TempoCountyBuilder.MonthsOfWholeYears(new TempoDimension(3, "Luni", options), "EXP101J", issues);

        Assert.Equal(Enumerable.Range(0, 12), months.Select(m => m.Id));
        Assert.Contains("2026 has 9 of 12 months", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Months_add_up_per_place_and_an_unreadable_row_is_passed_on()
    {
        var rows = TempoCountyBuilder.YearsOfMonths(
        [
            ["Total", "Alba", "Luna ianuarie 2025", "Mii EURO", "100"], ["Total", "Alba", "Luna februarie 2025", "Mii EURO", "20"],
            ["Total", "Alba", "Luna ianuarie 2024", "Mii EURO", "7"], ["Total", "Brasov", "Luna ianuarie 2025", "Mii EURO", "x"],
        ]);

        Assert.Equal(["Total|Brasov|Luna ianuarie 2025|Mii EURO|x", "Total|Alba|Anul 2025|Mii EURO|120", "Total|Alba|Anul 2024|Mii EURO|7"], rows.Select(r => string.Join('|', r)));
    }

    [Theory]
    [InlineData("106", 0)] // Alba 60 + Bucharest 40 + unspecified 6
    [InlineData("107", 0)] // one apart: rounding of the months
    [InlineData("120", 1)]
    public void Values_of_no_county_are_counted_in_the_total_and_never_published(string total, int warnings)
    {
        var result = TempoCountyBuilder.ReadTable(
            [
                ["Total", "TOTAL", "Anul 2025", "Mii EURO", total], ["Total", "Alba", "Anul 2025", "Mii EURO", "60"],
                ["Total", "Municipiul Bucuresti", "Anul 2025", "Mii EURO", "40"], ["Total", "Nespecificat", "Anul 2025", "Mii EURO", "6"],
            ],
            ["TOTAL", "Alba", "Municipiul Bucuresti", "Nespecificat"], new Dictionary<string, string> { ["Total"] = "exports" }, new HashSet<string> { "exports" }, TestGeography.Create(), [],
            unplaced: "Nespecificat", rounding: 2);

        Assert.Equal(warnings, result.Problems.Count(p => p.Warning && p.Message.Contains("national total", StringComparison.Ordinal)));
        Assert.DoesNotContain(result.Problems, p => p.Code == IssueCodes.GeoUnmatched && p.Message.Contains("Nespecificat", StringComparison.Ordinal));
        Assert.Contains("'Nespecificat' for 1 years", Assert.Single(result.Problems, p => p.Code == "value.unplaced").Message, StringComparison.Ordinal);
        Assert.DoesNotContain(result.Observations, o => o.Value == 6);
    }

    [Fact]
    public void A_continued_matrix_replaces_its_years_and_a_difference_is_a_warning()
    {
        List<Observation> earlier = [new("pay", "RO", "2023", 4500), new("pay", "RO", "2024", 4959), new("other", "RO", "2024", 1)];
        List<Observation> next = [new("pay", "RO", "2024", 4959), new("pay", "RO", "2025", 5266)];
        var issues = new IssueLog();

        var kept = TempoCountyBuilder.Continue(earlier, next, new HashSet<string> { "pay" }, 2024, "FOM106H", issues);

        Assert.Equal([("pay", "2023"), ("other", "2024")], kept.Select(o => (o.IndicatorId, o.Period)));
        Assert.Equal((IssueSeverity.Info, true), (issues.Issues[0].Severity, issues.Issues[0].Message.Contains("1 values are in both, 0 differ", StringComparison.Ordinal)));

        TempoCountyBuilder.Continue(earlier, [new("pay", "RO", "2024", 4960)], new HashSet<string> { "pay" }, 2024, "FOM106H", issues);
        Assert.Equal(IssueSeverity.Warning, issues.Issues[1].Severity);
        Assert.Contains("pay RO 2024 4959 → 4960", issues.Issues[1].Message, StringComparison.Ordinal);
    }
}
