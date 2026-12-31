using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.Links;

/// <summary>
/// The pair scan of the links step (ADR-0058): exact ρ over each pair's common places, the rules that leave pairs out,
/// the threshold, order and cap, the partial ρ given a control and the sign check inside parent places.
/// </summary>
public class LinkFinderTests
{
    private const int Places = 40;

    /// <summary>Five parents of eight places each.</summary>
    private static readonly int[] GroupOf = [.. Enumerable.Range(0, Places).Select(p => p / 8)];

    private static double[] Series(Func<int, double> value) => [.. Enumerable.Range(0, Places).Select(value)];

    private static double Noise(int seed, int p) => ((p * 7919 + seed * 104729) % 97) / 97.0;

    /// <summary>A candidate in a category of its own (its dataset id) unless one is given; its indicator id is prefixed with the dataset's.</summary>
    private static LinkCandidate Candidate(string dataset, string indicator, double[] values, string? sensitivity = null, string? category = null) =>
        new(new LinkSide(dataset, $"{dataset}_{indicator}", "2025"), category ?? dataset, sensitivity, RatioInputs.None, values);

    /// <summary>Tests not about the near-identical bound keep pairs with |ρ| of 1.</summary>
    private static readonly LinkScanOptions KeepIdentical = new(MaxRho: 1.1);

    private static LinkScanResult Scan(IReadOnlyList<LinkCandidate> candidates, LinkScanOptions? options = null, IReadOnlyList<LinkControlValues>? controls = null) =>
        LinkFinder.Scan("XF", "lau", Places, candidates, controls ?? [], "nuts3", GroupOf, options ?? KeepIdentical, TestContext.Current.CancellationToken);

    [Fact]
    public void Rho_and_r_are_exact_over_the_places_both_sides_have()
    {
        // b lacks every eighth place and has ties; c lacks the first three: ranks are re-taken over each pair's common places.
        var a = Candidate("a", "x", Series(p => p + Noise(1, p) * 10));
        var b = Candidate("b", "x", Series(p => p % 8 == 0 ? double.NaN : Math.Round(p / 4.0)));
        var c = Candidate("c", "x", Series(p => p < 3 ? double.NaN : Math.Floor(Noise(3, p) * 4) + Math.Floor(p / 3.0)));

        var level = Scan([a, b, c], KeepIdentical with { MinRho = 0 }).Level;

        Assert.Equal(3, level.Links.Count);
        foreach (var link in level.Links)
        {
            var x = new[] { a, b, c }.Single(k => k.Side == link.X).Values;
            var y = new[] { a, b, c }.Single(k => k.Side == link.Y).Values;
            var both = Enumerable.Range(0, Places).Where(p => !double.IsNaN(x[p]) && !double.IsNaN(y[p])).ToList();
            double[] xs = [.. both.Select(p => x[p])], ys = [.. both.Select(p => y[p])];
            Assert.Equal(both.Count, link.N);
            Assert.Equal(Math.Round(LinkStatistics.Spearman(xs, ys), 4), link.SpearmanRho);
            Assert.Equal(Math.Round(LinkStatistics.Pearson(xs, ys), 4), link.PearsonR);
        }
    }

    [Fact]
    public void One_dataset_forbidden_pairs_and_too_few_places_are_not_tested()
    {
        var crimes = Candidate("crimes", "rate", Series(p => p), "justice");
        var votes = Candidate("votes", "turnout", Series(p => p * 2), "civic");
        var faith = Candidate("census", "religion_share", Series(p => p * 3), "identity");
        var crimesToo = Candidate("crimes", "victims", Series(p => p * 4));
        var sparse = Candidate("sparse", "x", Series(p => p < 29 ? p : double.NaN));
        var plain = Candidate("plain", "x", Series(p => -p));

        var result = Scan([crimes, votes, faith, crimesToo, sparse, plain]);

        Assert.Equal(2, result.Forbidden); // crimes × votes, crimes × religion
        Assert.Equal(1, result.SameDataset);
        Assert.Equal(5, result.TooFewPlaces); // every pair with sparse
        Assert.Equal(15 - 2 - 1 - 5, result.Level.PairsTested);
        Assert.DoesNotContain(result.Level.Links, l => (l.X, l.Y) == (faith.Side, crimes.Side) || (l.X, l.Y) == (crimes.Side, votes.Side));
        Assert.Contains(result.Level.Links, l => (l.X, l.Y) == (crimesToo.Side, votes.Side)); // the same dataset's indicator that is not justice
        Assert.Contains(result.Level.Links, l => (l.X.DatasetId, l.Y.DatasetId) == ("census", "votes"));
    }

    [Fact]
    public void Links_are_strongest_first_ties_by_places_then_ids_and_capped()
    {
        var a = Candidate("a", "x", Series(p => p));
        var b = Candidate("b", "x", Series(p => p * 2)); // ρ 1 with a and c
        var c = Candidate("c", "x", Series(p => p < 35 ? -p : double.NaN)); // ρ −1 with a and b, on 35 places
        var d = Candidate("d", "x", Series(p => p + Noise(4, p) * 30)); // weaker
        var e = Candidate("e", "x", Series(p => Noise(5, p))); // no link

        var all = Scan([e, d, c, b, a]).Level;
        var capped = Scan([e, d, c, b, a], KeepIdentical with { Cap = 2 }).Level;

        Assert.Equal(
            [("a", "b"), ("a", "c"), ("b", "c")],
            all.Links.Take(3).Select(l => (l.X.DatasetId, l.Y.DatasetId)));
        Assert.Equal([40, 35, 35], all.Links.Take(3).Select(l => l.N));
        Assert.True(all.Links.Zip(all.Links.Skip(1)).All(p => Math.Abs(p.First.SpearmanRho) >= Math.Abs(p.Second.SpearmanRho)));
        Assert.All(all.Links, l => Assert.True(Math.Abs(l.SpearmanRho) >= 0.5));
        Assert.DoesNotContain(all.Links, l => l.X.DatasetId == "e" || l.Y.DatasetId == "e");
        Assert.Equal(all.PairsStrong, capped.PairsStrong);
        Assert.Equal(all.Links.Take(2).Select(l => (l.X, l.Y, l.N, l.SpearmanRho)), capped.Links.Select(l => (l.X, l.Y, l.N, l.SpearmanRho)));
    }

    [Fact]
    public void Partial_rho_given_a_control_is_the_formula_over_the_three_rankings()
    {
        // Both sides follow the control closely: the link mostly goes away given it.
        var size = Series(p => p * p);
        var x = Candidate("x", "x", Series(p => size[p] + Noise(6, p) * 400));
        var y = Candidate("y", "y", Series(p => p == 3 ? double.NaN : size[p] + Noise(7, p) * 400));
        var control = new LinkControlValues("size", Candidate("density", "density", Series(p => p == 5 ? double.NaN : size[p])));

        var link = Assert.Single(Scan([x, y], controls: [control]).Level.Links);

        var places = Enumerable.Range(0, Places).Where(p => p is not 3 and not 5).ToList();
        double[] rx = LinkStatistics.Ranks([.. places.Select(p => x.Values[p])]),
            ry = LinkStatistics.Ranks([.. places.Select(p => y.Values[p])]),
            rz = LinkStatistics.Ranks([.. places.Select(p => control.Indicator.Values[p])]);
        var expected = LinkStatistics.Partial(LinkStatistics.Pearson(rx, ry), LinkStatistics.Pearson(rx, rz), LinkStatistics.Pearson(ry, rz));
        var result = Assert.Single(link.Controls);
        Assert.Equal(("size", 38, Math.Round(expected, 4)), (result.ControlId, result.N, result.PartialRho));
        Assert.True(Math.Abs(result.PartialRho) < Math.Abs(link.SpearmanRho));
    }

    [Fact]
    public void A_control_that_is_one_side_or_has_too_few_places_is_left_out()
    {
        var x = Candidate("x", "x", Series(p => p));
        var y = Candidate("y", "y", Series(p => p + Noise(8, p) * 5));
        var self = new LinkControlValues("size", x);
        var sparse = new LinkControlValues("wealth", Candidate("w", "w", Series(p => p < 20 ? p : double.NaN)));

        var link = Assert.Single(Scan([x, y], controls: [self, sparse]).Level.Links);

        Assert.Empty(link.Controls);
    }

    [Fact]
    public void Three_controls_give_one_partial_each_and_a_side_that_is_a_control_keeps_the_others()
    {
        // Relations wave: age is a third control. Each partial uses only its own control; the link whose side is the age
        // control is kept, with the size and wealth partials only.
        var age = Candidate("ageing", "ageing_index", Series(p => 100 + p + Noise(9, p) * 30));
        var x = Candidate("x", "x", Series(p => p + Noise(6, p) * 10));
        var y = Candidate("y", "y", Series(p => p + Noise(7, p) * 10));
        LinkControlValues[] controls =
        [
            new("size", Candidate("density", "density", Series(p => p * p + Noise(4, p) * 300))),
            new("wealth", Candidate("wealth", "wealth", Series(p => Noise(5, p)))),
            new("age", age),
        ];

        var links = Scan([x, y, age], controls: controls).Level.Links;

        var xy = Assert.Single(links, l => l.X.DatasetId == "x" && l.Y.DatasetId == "y");
        Assert.Equal(["size", "wealth", "age"], xy.Controls.Select(c => c.ControlId));
        var alone = Assert.Single(Scan([x, y], controls: [controls[2]]).Level.Links);
        Assert.Equal(alone.Controls.Single(), xy.Controls.Single(c => c.ControlId == "age"));
        var withAge = Assert.Single(links, l => l.X.DatasetId == "ageing" && l.Y.DatasetId == "x");
        Assert.Equal(["size", "wealth"], withAge.Controls.Select(c => c.ControlId));
    }

    [Fact]
    public void The_sign_check_counts_parents_whose_own_r_agrees_or_not()
    {
        // Across parents x and y rise together (each parent is 100 higher on both); inside each parent y falls as x rises
        // (Simpson's paradox), except the last parent, where it rises.
        var x = Candidate("x", "x", Series(p => p / 8 * 100 + p % 8));
        var y = Candidate("y", "y", Series(p => p / 8 * 100 + (p / 8 == 4 ? p % 8 : -(p % 8))));
        // A sixth parent with too few places: places 0–3 moved to it.
        int[] groupOf = [.. GroupOf.Select((g, p) => p < 4 ? 5 : g)];

        var link = Assert.Single(LinkFinder.Scan("XF", "lau", Places, [x, y], [], "nuts3", groupOf, KeepIdentical,
            TestContext.Current.CancellationToken).Level.Links);

        Assert.True(link.PearsonR > 0.9);
        Assert.Equal(new LinkWithin("nuts3", 4, 1, 3), link.Within);
    }

    [Fact]
    public void Without_a_parent_level_there_is_no_sign_check()
    {
        var link = Assert.Single(LinkFinder.Scan("XF", "nuts3", Places,
            [Candidate("x", "x", Series(p => p)), Candidate("y", "y", Series(p => p * 3))], [], null, null, KeepIdentical,
            TestContext.Current.CancellationToken).Level.Links);

        Assert.Null(link.Within);
    }

    [Fact]
    public void One_measure_twice_is_left_out_and_each_category_pair_keeps_at_most_its_share()
    {
        // Five health indicators, two economy ones, one money one, and a copy of the first health one in another category.
        var health = Enumerable.Range(0, 5).Select(k => Candidate($"h{k}", "x", Series(p => p + Noise(10 + k, p) * (40 + k)), category: "health")).ToList();
        var economy = Enumerable.Range(0, 2).Select(k => Candidate($"e{k}", "y", Series(p => p + Noise(20 + k, p) * (41 + k)), category: "economy")).ToList();
        var money = Candidate("m", "z", Series(p => p + Noise(30, p) * 42), category: "money");
        var twin = Candidate("twin", "w", Series(p => health[0].Values[p] * 2), category: "places"); // ρ 1 with h0
        LinkCandidate[] all = [.. health, .. economy, money, twin];
        var category = all.ToDictionary(c => c.Side.DatasetId, c => c.Category);

        var result = Scan(all, new LinkScanOptions(PerCategoryPair: 1));
        var uncapped = Scan(all, new LinkScanOptions(PerCategoryPair: 1000));

        Assert.Equal(10 + 1, result.SameCategory);
        Assert.Equal(1, result.NearIdentical);
        Assert.DoesNotContain(result.Level.Links, l => Math.Abs(l.SpearmanRho) >= 0.95);
        Assert.Equal(uncapped.Level.PairsStrong, result.Level.PairsStrong);
        Assert.True(result.CategoryPairCapped > 0);
        Assert.Equal(result.Level.PairsStrong - result.Level.Links.Count, result.CategoryPairCapped + result.IndicatorCapped);
        var byPair = result.Level.Links.GroupBy(l => LinkFinder.CategoryPair(category[l.X.DatasetId], category[l.Y.DatasetId])).ToList();
        Assert.All(byPair, g => Assert.True(g.Count() <= 1));
        // The kept health × economy link is the strongest of that pair.
        var key = LinkFinder.CategoryPair("health", "economy");
        Assert.Equal(
            uncapped.Level.Links.Where(l => LinkFinder.CategoryPair(category[l.X.DatasetId], category[l.Y.DatasetId]) == key).Take(1).Select(l => (l.X, l.Y)),
            result.Level.Links.Where(l => LinkFinder.CategoryPair(category[l.X.DatasetId], category[l.Y.DatasetId]) == key).Select(l => (l.X, l.Y)));
    }

    [Fact]
    public void The_middle_fifth_of_each_side_is_over_the_places_both_sides_have()
    {
        // b lacks the first ten places: a's middle is over the others, 10 to Places − 1.
        var a = Candidate("a", "x", Series(p => p));
        var b = Candidate("b", "x", Series(p => p < 10 ? double.NaN : 1000 - p));

        var link = Assert.Single(Scan([a, b]).Level.Links);

        var last = Places - 11;
        Assert.Equal(new LinkMiddle(Math.Round(10 + 0.4 * last, 6), Math.Round(10 + 0.6 * last, 6)), link.MiddleX);
        Assert.Equal(new LinkMiddle(Math.Round(1000 - 10 - 0.6 * last, 6), Math.Round(1000 - 10 - 0.4 * last, 6)), link.MiddleY);
    }

    [Fact]
    public void A_dataset_appears_in_at_most_its_share_of_links_strongest_first()
    {
        // One dataset of three indicators against four others.
        var many = Enumerable.Range(0, 3).Select(k => Candidate("many", $"x{k}", Series(p => p + Noise(60 + k, p) * 12))).ToList();
        var others = Enumerable.Range(0, 4).Select(k => Candidate($"o{k}", "x", Series(p => p + Noise(70 + k, p) * (10 + 5 * k)))).ToList();
        LinkCandidate[] all = [.. many, .. others];
        static bool OfMany(IndicatorLink l) => l.X.DatasetId == "many" || l.Y.DatasetId == "many";

        var options = KeepIdentical with { PerIndicator = 1000 };
        var capped = Scan(all, options with { PerDataset = 5 });
        var uncapped = Scan(all, options with { PerDataset = 1000 });

        Assert.Equal(12, uncapped.Level.Links.Count(OfMany));
        Assert.Equal(uncapped.Level.Links.Where(OfMany).Take(5).Select(l => (l.X, l.Y)), capped.Level.Links.Where(OfMany).Select(l => (l.X, l.Y)));
        Assert.Equal(capped.Level.PairsStrong - capped.Level.Links.Count, capped.DatasetCapped);
        Assert.True(capped.DatasetCapped > 0);
    }

    [Fact]
    public void An_indicator_appears_in_at_most_its_share_of_links_strongest_first()
    {
        // A hub linked to six indicators in six categories (and those to each other).
        var hub = Candidate("hub", "x", Series(p => p));
        var spokes = Enumerable.Range(0, 6).Select(k => Candidate($"s{k}", "x", Series(p => p + Noise(40 + k, p) * (10 + 4 * k)))).ToList();
        LinkCandidate[] all = [hub, .. spokes];

        var result = Scan(all, KeepIdentical with { PerIndicator = 4 });
        var uncapped = Scan(all, KeepIdentical with { PerIndicator = 1000 });

        var appearances = result.Level.Links.SelectMany(l => new[] { l.X, l.Y }).GroupBy(s => s).ToList();
        Assert.All(appearances, g => Assert.True(g.Count() <= 4));
        Assert.True(result.IndicatorCapped > 0);
        Assert.Equal(result.Level.PairsStrong - result.Level.Links.Count, result.IndicatorCapped);
        Assert.Equal(uncapped.Level.PairsStrong, result.Level.PairsStrong);
        // The hub keeps its four strongest links.
        Assert.Equal(
            uncapped.Level.Links.Where(l => l.X == hub.Side || l.Y == hub.Side).Take(4).Select(l => (l.X, l.Y)),
            result.Level.Links.Where(l => l.X == hub.Side || l.Y == hub.Side).Select(l => (l.X, l.Y)));
    }

    /// <summary>ADR-0144: of the links between two groups of near-copies only the strongest is kept, and the others are counted.</summary>
    [Fact]
    public void One_link_is_kept_between_two_groups_of_near_copies()
    {
        var men = Candidate("pay", "men", Series(p => p + Noise(1, p) * 4)) with { NearCopyOf = "earnings" };
        var women = Candidate("wages", "women", Series(p => p + Noise(2, p) * 12)) with { NearCopyOf = "earnings", Category = "pay" };
        var resident = Candidate("cars", "resident", Series(p => p + Noise(3, p) * 4)) with { NearCopyOf = "cars" };
        var domicile = Candidate("fleet", "domicile", Series(p => p + Noise(4, p) * 12)) with { NearCopyOf = "cars", Category = "cars" };
        var schools = Candidate("schools", "marks", Series(p => p + Noise(5, p) * 6));

        var result = Scan([men, women, resident, domicile, schools], KeepIdentical);

        Assert.Equal(["cars-pay", "cars-schools", "pay-schools"],
            result.Level.Links.Select(l => string.Join("-", new[] { l.X, l.Y }.Select(s => s.DatasetId switch { "wages" => "pay", "fleet" => "cars", var d => d }).Order(StringComparer.Ordinal))).Order(StringComparer.Ordinal));
        // The kept one is the strongest of its four.
        var apart = Scan([men with { NearCopyOf = null }, women with { NearCopyOf = null }, resident with { NearCopyOf = null }, domicile with { NearCopyOf = null }]).Level.Links;
        Assert.Equal(4, apart.Count);
        Assert.Contains(result.Level.Links, l => (l.X, l.Y) == (apart[0].X, apart[0].Y));
        Assert.Equal(5, result.NearCopies);
    }

    /// <summary>
    /// ADR-0144: a link is left out when one control takes away more than half of ρ, and leaves its place to the next; a control of a side's own family explains nothing.
    /// </summary>
    [Fact]
    public void A_link_one_control_explains_is_left_out_unless_the_control_is_of_a_sides_family()
    {
        var a = Candidate("a", "x", Series(p => p + Noise(1, p) * 12));
        var b = Candidate("b", "x", Series(p => p + Noise(2, p) * 12));
        IReadOnlySet<string> age = new HashSet<string> { "age" };
        LinkControlValues[] Size(IReadOnlySet<string>? families) =>
            [new("size", new LinkCandidate(new LinkSide("size", "people", "2025"), "", null, RatioInputs.None, Series(p => p), families))];

        var kept = Scan([a, b], KeepIdentical, Size(null));
        var left = Scan([a, b], KeepIdentical with { MaxControlLoss = 0.5 }, Size(null));
        var related = Scan([a with { Families = age }, b], KeepIdentical with { MaxControlLoss = 0.5 }, Size(age));

        var link = Assert.Single(kept.Level.Links);
        Assert.True(Math.Abs(Assert.Single(link.Controls).PartialRho) < link.SpearmanRho / 2);
        Assert.Empty(left.Level.Links);
        Assert.Equal((1, 1), (left.Explained, left.Level.PairsStrong));
        Assert.Single(related.Level.Links);
        Assert.Equal(0, related.Explained);
    }

    /// <summary>ADR-0144: an indicator with topics is tested only against datasets of those categories.</summary>
    [Fact]
    public void An_indicator_with_topics_meets_only_their_categories()
    {
        var faith = Candidate("census", "faith", Series(p => p + Noise(1, p))) with { Topics = ["education"] };
        var marks = Candidate("marks", "mean", Series(p => p + Noise(2, p)), category: "education");
        var rents = Candidate("rents", "mean", Series(p => p + Noise(3, p)), category: "housing");

        var result = Scan([faith, marks, rents]);

        Assert.Equal(PairVerdict.NotPartners, IndicatorPairs.Verdict(rents, faith));
        Assert.Equal(["census-marks", "marks-rents"], result.Level.Links.Select(l => $"{l.X.DatasetId}-{l.Y.DatasetId}").Order(StringComparer.Ordinal));
        Assert.Equal(1, result.NotPartners);
    }

    /// <summary>ADR-0145: a link chance could make among the pairs tested is left out before it uses a quota; one of a pairing is kept.</summary>
    [Fact]
    public void A_link_no_stronger_than_chance_is_left_out_except_in_a_pairing()
    {
        var a = Candidate("a", "x", Series(p => p + Noise(1, p) * 30));
        var b = Candidate("b", "x", Series(p => p + Noise(2, p) * 30));
        var pairing = new LinkPairing("vote", [new("a", "*")], [new("b", "*")]);
        var weak = KeepIdentical with { MinRho = 0.1 };

        var rho = Assert.Single(Scan([a, b], weak).Level.Links).SpearmanRho;
        // A level that puts the bound over the link's own strength.
        var strict = weak with { ChanceLevel = 1e-12 };
        var left = Scan([a, b], strict);
        var paired = Scan([a with { OnlyWith = [pairing] }, b with { PartnerIn = [pairing] }], strict);

        Assert.True(Math.Abs(rho) < LinkStatistics.ChanceBound(Places, 1, 1e-12));
        Assert.Empty(left.Level.Links);
        Assert.Equal((1, 1), (left.WithinChance, left.Level.PairsStrong));
        Assert.Equal(LinkStatistics.ChanceBound(Places, 1, 1e-12), left.ChanceBounds!.Value.Least);
        Assert.Single(paired.Level.Links);
        Assert.Equal(0, paired.WithinChance);
        Assert.Single(Scan([a, b], weak with { ChanceLevel = 0.05 }).Level.Links);
    }

    /// <summary>ADR-0145: a side where over half the places have one value leaves the link out; one of a pairing is kept.</summary>
    [Fact]
    public void A_side_with_mostly_one_value_is_left_out_except_in_a_pairing()
    {
        var zeros = Candidate("a", "beds", Series(p => p < 22 ? 0 : p));
        var half = Candidate("c", "beds", Series(p => p < 20 ? 0 : p));
        var b = Candidate("b", "x", Series(p => p + Noise(2, p)));
        var pairing = new LinkPairing("vote", [new("a", "*")], [new("b", "*")]);
        var rule = KeepIdentical with { LeaveOutMostlyOneValue = true };

        Assert.Single(Scan([zeros, b]).Level.Links);
        Assert.Empty(Scan([zeros, b], rule).Level.Links);
        Assert.Equal(1, Scan([zeros, b], rule).MostlyOneValue);
        Assert.Single(Scan([half, b], rule).Level.Links);
        Assert.Single(Scan([zeros with { OnlyWith = [pairing] }, b with { PartnerIn = [pairing] }], rule).Level.Links);
    }
}
