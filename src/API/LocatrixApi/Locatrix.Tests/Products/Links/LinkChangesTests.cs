using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.Links;

/// <summary>
/// The change test of a link (ADR-0088): the longest span of 3–10 years published on both sides with enough places and
/// every earlier value above 0, % change on each side as the Correlation tab computes it, Spearman's ρ of the changes.
/// The values are shaped like county rates (unemployment %, revenue per inhabitant in lei).
/// </summary>
public class LinkChangesTests
{
    private const int Places = 42;

    [Fact]
    public void Only_plain_years_are_tested_and_their_reads_are_the_year_and_the_3_to_10_before()
    {
        Assert.True(LinkChanges.IsYear("2024"));
        Assert.False(LinkChanges.IsYear("2024-Q2"));
        Assert.False(LinkChanges.IsYear("2025-2026"));
        Assert.Equal(["2024", "2021", "2020", "2019", "2018", "2017", "2016", "2015", "2014"], LinkChanges.PeriodsToRead("2024"));
        Assert.Empty(LinkChanges.PeriodsToRead("2026-Q2"));

        var (change, outcome) = LinkChanges.Test("2026-Q2", "2025", Years(2015, 2026, Rate), Years(2015, 2025, Revenue), 30);
        Assert.Equal((null, LinkChangeOutcome.Periods), (change, outcome));
    }

    [Fact]
    public void The_longest_span_published_on_both_sides_is_chosen_from_each_sides_own_year()
    {
        // X up to 2025 from 2015, Y up to 2024 from 2012: 10 years back is 2015 for X and 2014 for Y.
        var (change, outcome) = LinkChanges.Test("2025", "2024", Years(2015, 2025, Rate), Years(2012, 2024, Revenue), 30);

        Assert.Equal(LinkChangeOutcome.Tested, outcome);
        Assert.Equal(("2015", "2014", LinkChanges.Percent, Places), (change!.FromX, change.FromY, change.Kind, change.N));

        // Y only from 2017: 7 years is the longest span with both.
        (change, _) = LinkChanges.Test("2024", "2024", Years(2010, 2024, Rate), Years(2017, 2024, Revenue), 30);
        Assert.Equal(("2017", "2017"), (change!.FromX, change.FromY));
    }

    [Fact]
    public void A_span_with_too_few_places_gives_way_to_a_shorter_one_and_none_gives_no_change()
    {
        // 2014 has values for 20 places only: 2015 (9 years) is the longest span with 30.
        double[]? Sparse(string period) => Years(2014, 2024, Rate)(period) is { } v && period == "2014"
            ? [.. v.Select((x, i) => i < 20 ? x : double.NaN)]
            : Years(2014, 2024, Rate)(period);
        var (change, _) = LinkChanges.Test("2024", "2024", Sparse, Years(2014, 2024, Revenue), 30);
        Assert.Equal(("2015", Places), (change!.FromX, change.N));

        // Every year with fewer than 30 places having all four values: no change.
        var (none, outcome) = LinkChanges.Test("2024", "2024", Years(2014, 2024, Rate), Years(2014, 2024, Revenue), Places + 1);
        Assert.Equal((null, LinkChangeOutcome.Places), (none, outcome));

        // No earlier year 3–10 years back on both sides.
        (none, outcome) = LinkChanges.Test("2024", "2024", Years(2022, 2024, Rate), Years(2014, 2024, Revenue), 30);
        Assert.Equal((null, LinkChangeOutcome.Periods), (none, outcome));
    }

    [Fact]
    public void Percent_change_needs_every_earlier_value_above_0()
    {
        // A county at 0 in 2014 rules out the 10-year span; 2015 has no 0.
        double[]? WithZero(string period) => Years(2014, 2024, Rate)(period) is { } v && period == "2014"
            ? [0, .. v.Skip(1)]
            : Years(2014, 2024, Rate)(period);
        var (change, _) = LinkChanges.Test("2024", "2024", WithZero, Years(2014, 2024, Revenue), 30);
        Assert.Equal("2015", change!.FromX);

        // A side below 0 in every earlier year (a balance): no change, said so.
        double[]? Balance(string period) => Years(2014, 2024, Rate)(period) is { } v ? [-1, .. v.Skip(1)] : null;
        var (none, outcome) = LinkChanges.Test("2024", "2024", Balance, Years(2014, 2024, Revenue), 30);
        Assert.Equal((null, LinkChangeOutcome.NotPositive), (none, outcome));
    }

    [Fact]
    public void A_span_with_a_break_in_a_sides_series_gives_way_to_a_shorter_one()
    {
        // X counts something else from 2018: 2014–2024 crosses it, 2018–2024 does not (the flag sits on the first new value).
        var (change, outcome) = LinkChanges.Test("2024", "2024", Years(2014, 2024, Rate), Years(2014, 2024, Revenue), 30, p => p == "2018");
        Assert.Equal((LinkChangeOutcome.Tested, "2018", "2018"), (outcome, change!.FromX, change.FromY));

        // Y broke in 2023, a year no span starts in, or in the last year: no span is left.
        foreach (var year in new[] { "2023", "2024" })
        {
            var (none, why) = LinkChanges.Test("2024", "2024", Years(2014, 2024, Rate), Years(2014, 2024, Revenue), 30, null, p => p == year);
            Assert.Equal((null, LinkChangeOutcome.Break), (none, why));
        }

        // A dataset with breaks is read for the years between too.
        Assert.Equal(["2024", "2023", "2022", "2021"], LinkChanges.PeriodsToRead("2024", hasBreaks: true).Take(4));
    }

    [Fact]
    public void Rho_of_the_changes_matches_the_hand_computed_value_and_keeps_its_sign()
    {
        // X 10 20 40 50 → 11 30 40 40: +10 +50 0 −20 %; Y 100 ×4 → 90 120 105 80: −10 +20 +5 −20 %.
        // Ranks 3 4 2 1 and 2 4 3 1: Σd² = 2, ρ = 1 − 6·2 / (4·15) = 0.8.
        var x = Series(("2021", [10, 20, 40, 50]), ("2024", [11, 30, 40, 40]));
        var y = Series(("2021", [100, 100, 100, 100]), ("2024", [90, 120, 105, 80]));
        var (change, _) = LinkChanges.Test("2024", "2024", x, y, 4);
        Assert.Equal(new LinkChange("2021", "2021", LinkChanges.Percent, 4, 0.8), change);

        // Y's changes reversed: the same strength, the other sign.
        var reversed = Series(("2021", [100, 100, 100, 100]), ("2024", [110, 80, 95, 120]));
        (change, _) = LinkChanges.Test("2024", "2024", x, reversed, 4);
        Assert.Equal(-0.8, change!.SpearmanRho);

        Assert.Equal(-20, LinkChanges.PercentChange(50, 40), 12);
    }

    /// <summary>Unemployment-like rates (%): 2.5–8.6, falling by a place-specific step each year.</summary>
    private static double Rate(int place, int year) => Math.Round(2.5 + (place * 37 % 43) / 7.0 - (year - 2010) * (0.05 + place % 5 * 0.02), 1);

    /// <summary>Revenue per inhabitant (lei), rising faster where unemployment fell faster.</summary>
    private static double Revenue(int place, int year) => 900.0 + (place * 53 % 41) * 25 + (year - 2010) * (60 + place % 5 * 30 + place % 3 * 7);

    /// <summary>Values by year for every place from <paramref name="first"/> to <paramref name="last"/>; null outside.</summary>
    private static Func<string, double[]?> Years(int first, int last, Func<int, int, double> value) => period =>
        int.TryParse(period, out var year) && year >= first && year <= last
            ? [.. Enumerable.Range(0, Places).Select(p => value(p, year))]
            : null;

    private static Func<string, double[]?> Series(params (string Period, double[] Values)[] series) =>
        period => series.FirstOrDefault(s => s.Period == period).Values;
}
