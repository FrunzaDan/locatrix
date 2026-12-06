using Locatrix.BusinessLogic.Products.Links;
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
}
