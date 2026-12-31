using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>What keeps a strong pair out of the list: a mirror of a kept link, near-copies already joined, a control that explains it (ADR-0096, ADR-0144), chance among so many pairs, mostly one value (ADR-0145).</summary>
public static partial class LinkFinder
{
    /// <summary>
    /// True when two pairs share one side, their other sides are of one dataset and period, and both coefficients are
    /// equal with the sign turned: two shares that add up to 100 (a run-off's two candidates) say one thing twice.
    /// </summary>
    private static bool IsMirror(Strong a, Strong b)
    {
        const double Tolerance = 0.0005;
        if (a.N != b.N || Math.Abs(a.Rho + b.Rho) > Tolerance || Math.Abs(a.R + b.R) > Tolerance)
        {
            return false;
        }

        var (ax, ay, bx, by) = (a.A.Candidate.Side, a.B.Candidate.Side, b.A.Candidate.Side, b.B.Candidate.Side);
        return (ax == bx && Siblings(ay, by)) || (ay == by && Siblings(ax, bx)) || (ax == by && Siblings(ay, bx)) || (ay == bx && Siblings(ax, by));

        static bool Siblings(LinkSide x, LinkSide y) => x != y && x.DatasetId == y.DatasetId && x.Period == y.Period;
    }

    /// <summary>The least |ρ| of a pair with values for <paramref name="n"/> places (<see cref="LinkStatistics.ChanceBound"/>), computed once per n.</summary>
    private static double BoundOf(int n, int pairsTested, double level, Dictionary<int, double> bounds)
    {
        if (!bounds.TryGetValue(n, out var bound))
        {
            bounds[n] = bound = LinkStatistics.ChanceBound(n, pairsTested, level);
        }

        return bound;
    }

    /// <summary>True when over half the places the two sides share have one value on either side (motorways: 0 almost everywhere).</summary>
    private static bool HasMostlyOneValue(Strong s, int words)
    {
        var both = new ulong[words];
        And(s.A.Mask, s.B.Mask, both);
        var places = Places(both).ToList();
        return LinkStatistics.MostlyOneValue([.. places.Select(p => s.A.Candidate.Values[p])])
            || LinkStatistics.MostlyOneValue([.. places.Select(p => s.B.Candidate.Values[p])]);
    }

    /// <summary>
    /// The two groups a pair joins, the smaller first: a side's group of near-copies, or the indicator itself. A pairing's
    /// links are told apart by it, and those of an indicator tested at every period (an election) by that period.
    /// </summary>
    private static Joined JoinedBy(string? pairing, Strong s)
    {
        var (x, y) = CategoryPair(GroupOf(s.A.Candidate), GroupOf(s.B.Candidate));
        return new Joined(pairing, x, y);

        static string GroupOf(LinkCandidate c) => c.NearCopyOf is { } group ? $"group {group}"
            : c.OnlyWith is null ? $"{c.Side.DatasetId}/{c.Side.IndicatorId}" : $"{c.Side.DatasetId}/{c.Side.IndicatorId} {c.Side.Period}";
    }

    /// <summary>
    /// The partial ρ given each control, over the places with all three values. A control that is one of the sides is left
    /// out; one of a side's own family (the ageing index beside a share of older voters) is given but marked as related: it
    /// takes the side itself away, so it can't explain the link.
    /// </summary>
    private static List<(LinkControlResult Result, bool Related)> Controls(
        Strong s, IReadOnlyList<(string Id, Prepared[] Periods)> controls, int minPlaces, int words, Scratch scratch)
    {
        var (a, b) = (s.A, s.B);
        var newest = Math.Max(a.Year, b.Year);
        var results = new List<(LinkControlResult, bool)>();
        foreach (var (id, periods) in controls)
        {
            // The control's year closest to the pair's (its newer side), the newer of two equally close.
            var control = periods.MinBy(p => Math.Abs(p.Year - newest))!;
            if (IsSide(control, a) || IsSide(control, b))
            {
                continue;
            }

            var common = new ulong[words];
            And(a.Mask, b.Mask, common);
            var n = And(common, control.Mask, common);
            if (n < minPlaces)
            {
                continue;
            }

            var partial = PartialRho(a, b, control, common, n, scratch);
            if (!double.IsNaN(partial))
            {
                results.Add((new LinkControlResult(id, n, Round(partial), control == periods[0] ? null : control.Candidate.Side.Period),
                    OfOneFamily(control, a) || OfOneFamily(control, b)));
            }
        }

        return results;

        static bool IsSide(Prepared control, Prepared side) =>
            control.Candidate.Side.DatasetId == side.Candidate.Side.DatasetId && control.Candidate.Side.IndicatorId == side.Candidate.Side.IndicatorId;

        static bool OfOneFamily(Prepared control, Prepared side) =>
            control.Candidate.Families is { } of && side.Candidate.Families is { } families && of.Overlaps(families);
    }

    /// <summary>The share of ρ a control takes away: 0 when it leaves as much or more, over 1 when it turns the sign.</summary>
    private static double TakesAway(double rho, double partial) => 1 - partial / rho;

    /// <summary>Spearman's ρ of X and Y with Z's ranks partialled out, all three ranked over the places in <paramref name="mask"/>.</summary>
    private static double PartialRho(Prepared x, Prepared y, Prepared z, ulong[] mask, int n, Scratch scratch)
    {
        var rx = new double[scratch.RanksA.Length];
        var ry = new double[scratch.RanksA.Length];
        var rz = new double[scratch.RanksA.Length];
        RanksOver(x, mask, n, rx, scratch.Order);
        RanksOver(y, mask, n, ry, scratch.Order);
        RanksOver(z, mask, n, rz, scratch.Order);
        return LinkStatistics.Partial(Pearson(rx, ry, mask), Pearson(rx, rz, mask), Pearson(ry, rz, mask));
    }

    /// <summary>The two groups of near-copies (or indicators) a kept link joins, inside its pairing.</summary>
    private readonly record struct Joined(string? Pairing, string X, string Y);
}
