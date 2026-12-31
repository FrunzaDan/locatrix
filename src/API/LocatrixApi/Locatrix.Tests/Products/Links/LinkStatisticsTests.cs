using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Standouts;
namespace Locatrix.Tests.Products.Links;

/// <summary>The links step's coefficients (ADR-0058) against values computed by hand.</summary>
public class LinkStatisticsTests
{
    [Fact]
    public void Ranks_average_the_positions_of_ties()
    {
        Assert.Equal([1, 2.5, 2.5, 4], LinkStatistics.Ranks([10, 20, 20, 30]));
        Assert.Equal([4, 1, 4, 4, 2], LinkStatistics.Ranks([7, 1, 7, 7, 2]));
    }

    [Fact]
    public void Pearson_matches_the_hand_computed_value()
    {
        // x 1..5, y 2 4 5 4 5: Σdxdy 6, Σdx² 10, Σdy² 6 → 6 / √60.
        Assert.Equal(6 / Math.Sqrt(60), LinkStatistics.Pearson([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]), 12);
        Assert.Equal(-1, LinkStatistics.Pearson([1, 2, 3], [9, 6, 3]), 12);
    }

    [Fact]
    public void Spearman_is_pearson_of_the_ranks_with_ties_averaged()
    {
        // ranks of y: 1 2.5 4.5 2.5 4.5: Σdxdy 7, Σdx² 10, Σdy² 9 → 7 / √90.
        Assert.Equal(7 / Math.Sqrt(90), LinkStatistics.Spearman([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]), 12);
        // Monotone but not linear: ρ is 1, r is not.
        Assert.Equal(1, LinkStatistics.Spearman([1, 2, 3, 4], [1, 10, 100, 1000]), 12);
        Assert.True(LinkStatistics.Pearson([1, 2, 3, 4], [1, 10, 100, 1000]) < 0.9);
    }

    [Fact]
    public void No_spread_or_too_few_values_is_undefined()
    {
        Assert.True(double.IsNaN(LinkStatistics.Pearson([1, 2, 3], [5, 5, 5])));
        Assert.True(double.IsNaN(LinkStatistics.Pearson([1], [2])));
    }

    [Theory]
    [InlineData(0.5, 0.5, 0.5, 1.0 / 3)]
    [InlineData(0.8, 0.6, 0.7, 0.665133)] // (0.8 − 0.42) / √(0.64 × 0.51)
    [InlineData(0.6, 0, 0, 0.6)] // a control unrelated to both changes nothing
    [InlineData(0.42, 0.6, 0.7, 0)] // the control explains the whole link
    public void Partial_is_the_first_order_formula(double rxy, double rxz, double ryz, double expected) =>
        Assert.Equal(expected, LinkStatistics.Partial(rxy, rxz, ryz), 6);

    [Fact]
    public void Partial_is_undefined_when_the_control_is_one_of_the_sides() =>
        Assert.True(double.IsNaN(LinkStatistics.Partial(0.7, 1, 0.7)));

    /// <summary>ADR-0145: the textbook critical values of r for one pair, and those of the published levels for all their pairs.</summary>
    [Theory]
    [InlineData(4, 1, 0.950)]
    [InlineData(10, 1, 0.632)]
    [InlineData(42, 1, 0.304)]
    [InlineData(102, 1, 0.195)]
    [InlineData(42, 53_160, 0.675)]
    [InlineData(31, 53_160, 0.755)]
    [InlineData(53, 13_224, 0.587)]
    [InlineData(3_181, 13_224, 0.082)]
    public void The_chance_bound_is_the_critical_r_shared_among_the_pairs_tested(int n, int pairs, double expected) =>
        Assert.Equal(expected, LinkStatistics.ChanceBound(n, pairs, 0.05), 0.001);

    /// <summary>ADR-0145: one rule with the stand-outs.</summary>
    [Theory]
    [InlineData(true, 0d, 0d, 0d, 1d, 2d)]
    [InlineData(false, 0d, 0d, 1d, 2d)] // exactly half
    [InlineData(false, 0d, 0d, 1d, 1d, 2d)]
    [InlineData(true, 7.5, 7.5, 7.5, 0d, 0d)]
    [InlineData(false, 1d, 1.0000001, 1.0000002)]
    public void Mostly_one_value_is_over_half_as_for_the_stand_outs(bool expected, params double[] values)
    {
        Assert.Equal(expected, LinkStatistics.MostlyOneValue(values));
        Assert.Equal(StandoutFit.MostlyOneValue(values), LinkStatistics.MostlyOneValue(values));
    }
}
