using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Checks;

/// <summary>The arithmetic of a two-source check (ADR-0042): side values, periods, tests, summary and words.</summary>
public class TwoSourceCheckTests
{
    private static readonly CheckSideDeclaration A = new("a", "units", []);
    private static readonly CheckSideDeclaration B = new("b", "schools", ["kindergartens"]);

    private static CheckDeclaration Check(params string[] tests) =>
        new("Countries/XF/checks.json", "XF", "xf-schools", "Schools", "The two sources differ here.", GeoLevels.Lau,
            CheckPeriodRules.Latest, A, B, tests.Length == 0 ? [CheckTests.BAboveA, CheckTests.AOnly, CheckTests.BOnly] : tests, []);

    private static string? Level(string id) => id.StartsWith("XF_", StringComparison.Ordinal) ? GeoLevels.Lau : id == "XF1" ? GeoLevels.Nuts3 : null;

    [Fact]
    public void A_side_sums_its_indicators_per_place_and_needs_every_one()
    {
        Observation[] rows =
        [
            new("schools", "XF_1", "2026", 2), new("kindergartens", "XF_1", "2026", 1),
            new("schools", "XF_2", "2026", 4), // no kindergartens row: no value
            new("schools", "XF1", "2026", 9), new("kindergartens", "XF1", "2026", 9), // another level
            new("schools", "ZZ", "2026", 9), new("kindergartens", "ZZ", "2026", 9), // unknown place
            new("other", "XF_1", "2026", 100),
            new("schools", "XF_1", "2025", 1), new("kindergartens", "XF_1", "2025", 0),
        ];

        var values = TwoSourceCheck.SideValues(B, rows, GeoLevels.Lau, Level);

        Assert.Equal(["2025", "2026"], values.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(new Dictionary<string, double> { ["XF_1"] = 3 }, values["2026"]);
        Assert.Equal(new Dictionary<string, double> { ["XF_1"] = 1 }, values["2025"]);
    }

    [Fact]
    public void Periods_are_each_sides_latest_or_the_latest_both_have()
    {
        Assert.Equal(("2025-2026", "2026"), TwoSourceCheck.Periods(CheckPeriodRules.Latest, ["2024-2025", "2025-2026"], ["2026"]));
        Assert.Equal(("2024", "2024"), TwoSourceCheck.Periods(CheckPeriodRules.LatestShared, ["2023", "2024", "2025"], ["2021", "2024"]));
        Assert.Null(TwoSourceCheck.Periods(CheckPeriodRules.LatestShared, ["2025"], ["2024"]));
        Assert.Null(TwoSourceCheck.Periods(CheckPeriodRules.Latest, [], ["2024"]));
    }

    [Fact]
    public void The_tests_look_at_places_with_both_values_in_the_declared_order()
    {
        var a = new Dictionary<string, double> { ["XF_1"] = 3, ["XF_2"] = 2, ["XF_3"] = 0, ["XF_4"] = 5, ["XF_5"] = 1, ["XF_6"] = 4 };
        var b = new Dictionary<string, double> { ["XF_1"] = 3, ["XF_2"] = 0, ["XF_3"] = 2, ["XF_4"] = 7, ["XF_5"] = 0, ["XF_7"] = 9 };

        var finding = TwoSourceCheck.Run(Check(CheckTests.AOnly, CheckTests.BAboveA, CheckTests.BOnly), "2025-2026", a, "2026", b);

        Assert.Equal([CheckTests.AOnly, CheckTests.BAboveA, CheckTests.BOnly], finding.Tests.Select(t => t.Test));
        Assert.Equal([new CheckPlace("XF_2", 2, 0), new CheckPlace("XF_5", 1, 0)], finding.Tests[0].Places);
        Assert.Equal(["XF_3", "XF_4"], finding.Tests[1].Places.Select(p => p.GeoId)); // XF_7 has no value on side a
        Assert.Equal([new CheckPlace("XF_3", 0, 2)], finding.Tests[2].Places);
        Assert.Equal([2, 2, 1], finding.Tests.Select(t => t.Count));

        Assert.Equal(new CheckSide("a", "units", "2025-2026"), finding.A);
        Assert.Equal(("b", "schools", "2026"), (finding.B.DatasetId, finding.B.IndicatorId, finding.B.Period));
        Assert.Equal(["kindergartens"], finding.B.Plus!);
        Assert.Equal((15d, 21d, 5, 1), (finding.Summary.TotalA, finding.Summary.TotalB, finding.Summary.PlacesWithBoth, finding.Summary.PlacesAgreeing));
        Assert.NotNull(finding.Summary.PearsonR);
        Assert.Equal(("xf-schools", "XF", "Schools", GeoLevels.Lau), (finding.Id, finding.CountryCode, finding.Title, finding.Level));
    }

    [Fact]
    public void Pearson_r_is_for_information_and_needs_three_varying_places()
    {
        Assert.Equal(1.0, TwoSourceCheck.Pearson([(1, 2), (2, 4), (3, 6)]));
        Assert.Equal(-1.0, TwoSourceCheck.Pearson([(1, 3), (2, 2), (3, 1)]));
        Assert.Null(TwoSourceCheck.Pearson([(1, 2), (2, 4)]));
        Assert.Null(TwoSourceCheck.Pearson([(1, 2), (1, 4), (1, 6)]));
        Assert.Equal(0.947, TwoSourceCheck.Pearson([(1, 1), (2, 2), (3, 4), (4, 4)]));
    }

    [Fact]
    public void The_words_name_both_sides_their_periods_and_every_count_without_saying_error()
    {
        var a = new Dictionary<string, double> { ["XF_1"] = 1200, ["XF_2"] = 2, ["XF_3"] = 0 };
        var b = new Dictionary<string, double> { ["XF_1"] = 1300, ["XF_2"] = 0, ["XF_3"] = 1 };

        var words = TwoSourceCheck.Words(TwoSourceCheck.Run(Check(), "2025-2026", a, "2026", b));

        Assert.Equal(
            "Schools: A a/units (2025-2026) and B b/schools + kindergartens (2026), per lau. 3 places with both values, 0 the same on both; " +
            "B counts more than A in 2 places; A has some and B none in 1 place; B has some and A none in 1 place. " +
            "Totals: A 1,202, B 1,301; r 1.000 (for information only). " +
            "The two sources differ in these places; the reasons are in the check's description (Data operations).",
            words);
        Assert.DoesNotContain("error", words, StringComparison.OrdinalIgnoreCase);
    }
}
