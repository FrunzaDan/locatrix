using System.Text.Json;
using Locatrix.BusinessLogic.Products.Standouts;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.Standouts;

/// <summary>
/// The stand-outs' arithmetic (ADR-0087) against the shared fixture (the web app's <c>testing/analytics-fixtures.ts</c>
/// holds the same numbers): percentile ranks with ties averaged, least squares on the controls' ranks, residual SD with
/// n − k − 1, z; then the places' lists: |z| ≥ 2 unrounded, largest first, ties by indicator, at most the cap, rounded.
/// </summary>
public class StandoutFitTests
{
    private const double Tolerance = 1e-9;

    [Fact]
    public void The_fit_reproduces_the_shared_fixture()
    {
        var fixture = Fixture();
        var expected = fixture.GetProperty("expected");

        var fit = Fit(fixture);

        Assert.Equal(expected.GetProperty("n").GetInt32(), fit.N);
        Assert.Equal(expected.GetProperty("rSquared").GetDouble(), fit.RSquared, Tolerance);
        Assert.Equal(expected.GetProperty("residualSd").GetDouble(), fit.ResidualSd, Tolerance);
        Assert.Equal(Doubles(expected.GetProperty("coefficients")), fit.Coefficients, (a, b) => Math.Abs(a - b) < Tolerance);
        var places = expected.GetProperty("places").EnumerateArray().ToList();
        Assert.Equal(fit.N, places.Count);
        for (var p = 0; p < places.Count; p++)
        {
            Assert.Equal(places[p].GetProperty("rank").GetDouble(), fit.Rank[p], Tolerance);
            Assert.Equal(places[p].GetProperty("expectedRank").GetDouble(), fit.Expected[p], Tolerance);
            Assert.Equal(places[p].GetProperty("z").GetDouble(), fit.Z[p], Tolerance);
        }
    }

    [Fact]
    public void A_z_just_under_the_threshold_is_not_listed_though_it_rounds_to_it()
    {
        var fixture = Fixture();
        var fit = Fit(fixture);
        var ids = fixture.GetProperty("ids").EnumerateArray().Select(i => i.GetString()!).ToList();

        // P9: z = 1.9982, which rounds to 2.00.
        Assert.Equal(2.00, StandoutFit.Round(fit.Z[8], 2));
        Assert.Empty(StandoutFit.Places(ids, [([.. Enumerable.Range(0, ids.Count)], fit)], 2, 10));

        var listed = StandoutFit.Places(ids, [([.. Enumerable.Range(0, ids.Count)], fit)], 1.0, 10);
        Assert.Equal(["P10", "P9"], listed.Select(p => p.Id)); // by id, ordinal
        Assert.Equal(new Standout(0, 100.0, 52.9, 2.0), Assert.Single(listed[1].Standouts));
        Assert.Equal(new Standout(0, 55.6, 30.1, 1.08), Assert.Single(listed[0].Standouts));
    }

    [Fact]
    public void An_indicator_whose_most_common_value_is_held_by_more_than_half_the_places_is_mostly_one_value()
    {
        Assert.True(StandoutFit.MostlyOneValue([0, 0, 0, 1, 2])); // 3 of 5
        Assert.False(StandoutFit.MostlyOneValue([0, 0, 1, 2])); // exactly half
        Assert.False(StandoutFit.MostlyOneValue([0, 0, 1, 1, 2])); // two values of 2 of 5 each
        Assert.True(StandoutFit.MostlyOneValue([7.5, 7.5, 7.5, 0, 0])); // any value, not only 0
        Assert.False(StandoutFit.MostlyOneValue([1, 1.0000001, 1.0000002])); // exact equality
    }

    [Fact]
    public void Percentile_ranks_run_from_0_to_100_with_ties_sharing_their_mean()
    {
        Assert.Equal([0, 50, 50, 100], StandoutFit.PercentileRanks([10, 20, 20, 40]));
        Assert.Equal([50], StandoutFit.PercentileRanks([7]));
    }

    [Fact]
    public void A_place_lists_its_largest_z_first_ties_by_indicator_index_and_at_most_the_cap()
    {
        string[] ids = ["b", "a"];
        StandoutFitResult Result(double zB, double zA) => new(2, 0.5, 10, [0, 0], [10, 20], [5, 5], [zB, zA]);
        var fits = new List<(int[] Places, StandoutFitResult Fit)>
        {
            ([0, 1], Result(2.5, 0.1)),
            ([0, 1], Result(-3, -2)),
            ([1], new StandoutFitResult(1, 0.5, 10, [0, 0], [20], [5], [2.0])),
            ([0, 1], Result(2.5, 1.99)),
        };

        var places = StandoutFit.Places(ids, fits, 2, 2);

        Assert.Equal(["a", "b"], places.Select(p => p.Id));
        Assert.Equal([1, 2], places[0].Standouts.Select(s => s.Indicator)); // −2 and 2: equal |z|, by index
        Assert.Equal([1, 0], places[1].Standouts.Select(s => s.Indicator)); // −3, then 2.5 of 0 before 2.5 of 3; capped at 2
        Assert.Equal(-3, places[1].Standouts[0].Z);
    }

    [Fact]
    public void The_fit_is_undefined_without_spread_or_with_too_few_places()
    {
        double[] size = [1, 2, 3, 4, 5, 6];
        double[] wealth = [3, 1, 2, 6, 4, 5];

        Assert.Null(StandoutFit.Fit([5, 5, 5, 5, 5, 5], [size, wealth])); // no spread in the indicator
        Assert.Null(StandoutFit.Fit([1, 3, 2, 5, 4, 6], [size, [9, 9, 9, 9, 9, 9]])); // a control with no spread
        Assert.Null(StandoutFit.Fit([1, 3, 2, 5, 4, 6], [size, size])); // controls that repeat one another
        Assert.Null(StandoutFit.Fit([1, 2, 3], [[1, 2, 3], [3, 2, 1]])); // n < k + 2
        Assert.Null(StandoutFit.Fit([1, 2, 3, 4, 5, 6], [size, wealth])); // an exact fit: no residual spread
    }

    private static StandoutFitResult Fit(JsonElement fixture)
    {
        var controls = fixture.GetProperty("controls");
        return StandoutFit.Fit(Doubles(fixture.GetProperty("y")), [Doubles(controls.GetProperty("size")), Doubles(controls.GetProperty("wealth"))])!;
    }

    private static double[] Doubles(JsonElement array) => [.. array.EnumerateArray().Select(v => v.GetDouble())];

    private static JsonElement Fixture() =>
        JsonDocument.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "analytics", "standouts-fixture.json"))).RootElement;
}
