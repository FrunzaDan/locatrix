using Locatrix.BusinessLogic.Products.Twins;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.Twins;

/// <summary>The twins' arithmetic (ADR-0066): percentile ranks with shared ties, nearest places with ties by id, the start period.</summary>
public class TwinFinderTests
{
    [Fact]
    public void Percentile_ranks_run_from_0_to_100_and_tied_values_share_their_mean_rank()
    {
        var ranks = TwinFinder.PercentileRanks([[10, 5], [20, 5], [20, 1], [40, 9]]);

        Assert.Equal([0, 50, 50, 100], ranks.Select(r => r[0]));
        // 1 < 5 = 5 < 9: ranks 1, 2.5, 2.5, 4 of 4.
        Assert.Equal([50, 50, 0, 100], ranks.Select(r => r[1]));
    }

    [Fact]
    public void The_nearest_places_come_nearest_first_with_equal_distances_by_id_and_one_decimal()
    {
        double[][] ranks = [[0, 0], [3, 4], [0, 10], [10, 0], [50, 50]];
        string[] ids = ["a", "b", "c", "d", "e"];

        var twins = TwinFinder.Nearest(ranks, ids, 3, TestContext.Current.CancellationToken);

        Assert.Equal([new TwinMatch("b", 5), new TwinMatch("c", 10), new TwinMatch("d", 10)], twins[0]);
        Assert.Equal(["a", "c", "d"], twins[1].Select(t => t.Id)); // 5, √(9+36)=6.7, √(49+16)=8.1
        Assert.Equal([6.7, 8.1], twins[1].Skip(1).Select(t => t.Distance));
        Assert.DoesNotContain(twins[4], t => t.Id == "e");
        Assert.Equal(3, twins[4].Count);
    }

    [Fact]
    public void A_level_with_fewer_places_than_the_count_gets_every_other_place()
    {
        var twins = TwinFinder.Nearest([[0.0], [100.0]], ["x", "y"], 5, TestContext.Current.CancellationToken);

        Assert.Equal([new TwinMatch("y", 100)], twins[0]);
    }

    [Theory]
    [InlineData(2014, 1, "2014")]
    [InlineData(2016, 1, "2015")]
    [InlineData(2012, 1, "2013")]
    [InlineData(2011, 1, null)]
    [InlineData(2011, 2, "2013")]
    public void The_period_nearest_the_start_year_is_used_within_the_tolerance(int start, int tolerance, string? expected)
    {
        (string, int)[] periods = [("2013", 40), ("2014", 40), ("2015", 40), ("2020", 40)];

        Assert.Equal(expected, TwinBasisReader.NearestPeriod(periods, start, tolerance, 20));
    }

    [Fact]
    public void A_period_with_too_few_places_is_passed_over_and_a_tie_goes_to_the_year_before_the_start()
    {
        (string, int)[] periods = [("2013", 40), ("2014", 5), ("2015", 40), ("2014-Q1", 3)];

        Assert.Equal("2013", TwinBasisReader.NearestPeriod(periods, 2014, 1, 20));
        Assert.Equal("2015", TwinBasisReader.NearestPeriod([("2015", 40), ("2013", 10)], 2014, 1, 20));
    }
}
