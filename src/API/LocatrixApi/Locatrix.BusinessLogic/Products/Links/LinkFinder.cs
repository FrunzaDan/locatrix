using System.Diagnostics;
using System.Numerics;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// Tests every allowed pair of a level's indicators (ADR-0058) at the closest years its two sides have, the newest such
/// years (<see cref="ClosestYears"/>, ADR-0101): n, Pearson's r and Spearman's ρ over the places with
/// both values; keeps the threshold ≤ |ρ| &lt; the near-identical bound with n ≥ the minimum, strongest first (ties: more
/// places, then ids), at most so many per pair of categories, per indicator and per dataset, up to the cap; a pack's pairings counted apart; then each kept link's
/// partial ρ given each control and its r inside each parent place. Ranks are re-taken over each pair's common places (from each indicator's sorted order, in linear time), so ρ is exact for every pair.
/// </summary>
public static class LinkFinder
{
    public static LinkScanResult Scan(
        string countryCode, string level, int placeCount, IReadOnlyList<LinkCandidate> candidates, IReadOnlyList<LinkControlValues> controls,
        string? groupLevel, int[]? groupOf, LinkScanOptions options, CancellationToken ct, int? maxYearsApart = null)
    {
        ArgumentNullException.ThrowIfNull(candidates);
        ArgumentNullException.ThrowIfNull(controls);
        ArgumentNullException.ThrowIfNull(options);
        var timer = Stopwatch.StartNew();
        var sorted = candidates
            .OrderBy(c => c.Side.DatasetId, StringComparer.Ordinal).ThenBy(c => c.Side.IndicatorId, StringComparer.Ordinal)
            .ThenBy(c => c.Side.Period, StringComparer.Ordinal).ToList();
        var prepared = sorted.Select(c => Prepared.Of(c, placeCount)).ToArray();
        var words = (placeCount + 63) / 64;

        var strong = new List<Strong>();
        int tested = 0, sameDataset = 0, sameCategory = 0, sameIndicator = 0, sameFamily = 0, nearIdentical = 0, forbidden = 0, sharedInput = 0, tooFew = 0, notPartners = 0, yearsApart = 0;
        var budgetReached = false;
        var gate = new object();
        var parallel = new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Math.Max(1, Environment.ProcessorCount / 2) };
        Parallel.For(0, prepared.Length, parallel, () => new Scratch(placeCount, words), (i, state, scratch) =>
        {
            if (options.Budget is { } budget && timer.Elapsed > budget)
            {
                budgetReached = true;
                state.Stop();
                return scratch;
            }

            for (var j = i + 1; j < prepared.Length; j++)
            {
                var (a, b) = ClosestYears(prepared[i], prepared[j]);
                switch (IndicatorPairs.Verdict(a.Candidate, b.Candidate, maxYearsApart))
                {
                    case PairVerdict.SameDataset:
                        scratch.SameDataset++;
                        continue;
                    case PairVerdict.SameCategory:
                        scratch.SameCategory++;
                        continue;
                    case PairVerdict.SameIndicatorId:
                        scratch.SameIndicatorId++;
                        continue;
                    case PairVerdict.SameFamily:
                        scratch.SameFamily++;
                        continue;
                    case PairVerdict.Forbidden:
                        scratch.Forbidden++;
                        continue;
                    case PairVerdict.SharedRatioInput:
                        scratch.SharedInput++;
                        continue;
                    case PairVerdict.NotPartners:
                        scratch.NotPartners++;
                        continue;
                    case PairVerdict.YearsApart:
                        scratch.YearsApart++;
                        continue;
                }

                var n = And(a.Mask, b.Mask, scratch.Common);
                if (n < options.MinPlaces)
                {
                    scratch.TooFew++;
                    continue;
                }

                scratch.Tested++;
                var rho = Spearman([a, b], scratch.Common, n, scratch);
                if (double.IsNaN(rho) || Math.Abs(rho) < options.MinRho)
                {
                    continue;
                }

                if (Math.Abs(rho) >= options.MaxRho)
                {
                    scratch.NearIdentical++;
                    continue;
                }

                scratch.Strong.Add(new Strong(i, j, n, rho, Pearson(a.Candidate.Values, b.Candidate.Values, scratch.Common), a, b));
            }

            return scratch;
        }, scratch =>
        {
            lock (gate)
            {
                strong.AddRange(scratch.Strong);
                tested += scratch.Tested;
                sameDataset += scratch.SameDataset;
                sameCategory += scratch.SameCategory;
                sameIndicator += scratch.SameIndicatorId;
                sameFamily += scratch.SameFamily;
                nearIdentical += scratch.NearIdentical;
                forbidden += scratch.Forbidden;
                sharedInput += scratch.SharedInput;
                tooFew += scratch.TooFew;
                notPartners += scratch.NotPartners;
                yearsApart += scratch.YearsApart;
            }
        });

        var ordered = strong
            .Select(s => s with { Rho = Round(s.Rho), R = Round(s.R) })
            .OrderByDescending(s => Math.Abs(s.Rho)).ThenByDescending(s => s.N)
            .ThenBy(s => sorted[s.I].Side.DatasetId, StringComparer.Ordinal).ThenBy(s => sorted[s.I].Side.IndicatorId, StringComparer.Ordinal)
            .ThenBy(s => sorted[s.J].Side.DatasetId, StringComparer.Ordinal).ThenBy(s => sorted[s.J].Side.IndicatorId, StringComparer.Ordinal)
            .ThenBy(s => s.I).ThenBy(s => s.J);
        var kept = new List<Strong>();
        var perCategoryPair = new Dictionary<(string? Pairing, (string, string) Categories), int>();
        var perIndicator = new Dictionary<(string? Pairing, int Indicator), int>();
        var perDataset = new Dictionary<string, int>(StringComparer.Ordinal);
        var ofPairings = 0;
        var mirrored = 0;
        var categoryPairCapped = 0;
        var indicatorCapped = 0;
        var datasetCapped = 0;
        foreach (var s in ordered)
        {
            // A pairing of the pack (ADR-0096) counts by itself: its links neither use nor need the level's cap.
            var pairing = IndicatorPairs.PairingOf(s.A.Candidate, s.B.Candidate);
            if (pairing is null && kept.Count - ofPairings >= options.Cap)
            {
                continue;
            }

            var key = (pairing, CategoryPair(sorted[s.I].Category, sorted[s.J].Category));
            var count = perCategoryPair.GetValueOrDefault(key);
            if (count >= options.PerCategoryPair)
            {
                categoryPairCapped++;
                continue;
            }

            // Inside a pairing one side is a topic (the level of education), and its first four links must not close it to every
            // other party: a link is left out only when both of its sides have theirs.
            var fullX = perIndicator.GetValueOrDefault((pairing, s.I)) >= options.PerIndicator;
            var fullY = perIndicator.GetValueOrDefault((pairing, s.J)) >= options.PerIndicator;
            if (pairing is null ? fullX || fullY : fullX && fullY)
            {
                indicatorCapped++;
                continue;
            }

            var (datasetX, datasetY) = (sorted[s.I].Side.DatasetId, sorted[s.J].Side.DatasetId);
            if (pairing is null && (perDataset.GetValueOrDefault(datasetX) >= options.PerDataset || perDataset.GetValueOrDefault(datasetY) >= options.PerDataset))
            {
                datasetCapped++;
                continue;
            }

            if (kept.Any(k => IsMirror(k, s)))
            {
                mirrored++;
                continue;
            }

            perCategoryPair[key] = count + 1;
            perIndicator[(pairing, s.I)] = perIndicator.GetValueOrDefault((pairing, s.I)) + 1;
            perIndicator[(pairing, s.J)] = perIndicator.GetValueOrDefault((pairing, s.J)) + 1;
            if (pairing is null)
            {
                perDataset[datasetX] = perDataset.GetValueOrDefault(datasetX) + 1;
                perDataset[datasetY] = perDataset.GetValueOrDefault(datasetY) + 1;
            }

            ofPairings += pairing is null ? 0 : 1;
            kept.Add(s);
        }

        var preparedControls = controls.Select(c => (c.Id, Periods: Prepared.Of(c.Indicator, placeCount))).ToList();
        var scratchKept = new Scratch(placeCount, words);
        var links = new List<IndicatorLink>(kept.Count);
        foreach (var s in kept)
        {
            ct.ThrowIfCancellationRequested();
            var (a, b) = (s.A, s.B);
            var newest = Math.Max(a.Year, b.Year);
            var results = new List<LinkControlResult>();
            foreach (var (id, periods) in preparedControls)
            {
                // The control's year closest to the pair's (its newer side), the newer of two equally close.
                var control = periods.MinBy(p => Math.Abs(p.Year - newest))!;
                if (control.Candidate.Side.DatasetId == a.Candidate.Side.DatasetId && control.Candidate.Side.IndicatorId == a.Candidate.Side.IndicatorId
                    || control.Candidate.Side.DatasetId == b.Candidate.Side.DatasetId && control.Candidate.Side.IndicatorId == b.Candidate.Side.IndicatorId)
                {
                    continue;
                }

                var common = new ulong[words];
                And(a.Mask, b.Mask, common);
                var n3 = And(common, control.Mask, common);
                if (n3 < options.MinPlaces)
                {
                    continue;
                }

                var partial = PartialRho(a, b, control, common, n3, scratchKept);
                if (!double.IsNaN(partial))
                {
                    results.Add(new LinkControlResult(id, n3, Round(partial), control == periods[0] ? null : control.Candidate.Side.Period));
                }
            }

            var within = groupLevel is not null && groupOf is not null
                ? Within(a, b, s.R, groupLevel, groupOf, options.MinGroupPlaces, words)
                : null;
            var both = new ulong[words];
            And(a.Mask, b.Mask, both);
            links.Add(new IndicatorLink(a.Candidate.Side, b.Candidate.Side, s.N, s.R, s.Rho, results, within,
                MiddleX: Middle(a, both), MiddleY: Middle(b, both)));
        }

        var levelEntry = new LinkLevel(countryCode, level, prepared.Length, tested, strong.Count,
            [.. controls.Select(c => new LinkControl(c.Id, c.Indicator.Side))], groupLevel, links);
        return new LinkScanResult(levelEntry, sameDataset, forbidden, sharedInput, tooFew, budgetReached, timer.Elapsed,
            sameCategory, sameIndicator, nearIdentical, categoryPairCapped, sameFamily, indicatorCapped, notPartners, yearsApart, mirrored, datasetCapped);
    }

    /// <summary>
    /// The periods a pair is tested at (ADR-0101): the ones with the fewest years between them, and of those the newest.
    /// Both lists are newest first; a side with one period (an election) keeps it, and the other side comes to it.
    /// </summary>
    private static (Prepared A, Prepared B) ClosestYears(Prepared[] a, Prepared[] b)
    {
        var best = (A: a[0], B: b[0]);
        var (bestGap, bestSum) = (Math.Abs(best.A.Year - best.B.Year), best.A.Year + best.B.Year);
        foreach (var x in a)
        {
            foreach (var y in b)
            {
                var gap = Math.Abs(x.Year - y.Year);
                var sum = x.Year + y.Year;
                if (gap < bestGap || (gap == bestGap && sum > bestSum))
                {
                    (best, bestGap, bestSum) = ((x, y), gap, sum);
                }
            }
        }

        return best;
    }

    /// <summary>
    /// The values that bound the middle fifth of the places in <paramref name="mask"/> (40th and 60th percentile, linear
    /// between two places), so a reader can say on which side of the middle one place sits.
    /// </summary>
    private static LinkMiddle Middle(Prepared p, ulong[] mask)
    {
        var values = Places(mask).Select(place => p.Candidate.Values[place]).Order().ToArray();
        return new LinkMiddle(At(0.4), At(0.6));

        double At(double share)
        {
            var position = share * (values.Length - 1);
            var below = (int)Math.Floor(position);
            var above = Math.Min(below + 1, values.Length - 1);
            return Math.Round(values[below] + (values[above] - values[below]) * (position - below), 6, MidpointRounding.AwayFromZero);
        }
    }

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

    /// <summary>An unordered pair of categories, the smaller id first.</summary>
    public static (string, string) CategoryPair(string a, string b) => string.CompareOrdinal(a, b) <= 0 ? (a, b) : (b, a);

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

    /// <summary>
    /// The sign of r inside each parent place with at least <paramref name="minPlaces"/> places having both values,
    /// against the sign of the overall r (a group with no spread on a side counts as neither sign).
    /// </summary>
    private static LinkWithin Within(Prepared a, Prepared b, double overallR, string groupLevel, int[] groupOf, int minPlaces, int words)
    {
        var common = new ulong[words];
        And(a.Mask, b.Mask, common);
        var members = new Dictionary<int, List<int>>();
        foreach (var place in Places(common))
        {
            if (groupOf[place] < 0)
            {
                continue;
            }

            if (!members.TryGetValue(groupOf[place], out var list))
            {
                members[groupOf[place]] = list = [];
            }

            list.Add(place);
        }

        int groups = 0, same = 0, opposite = 0;
        foreach (var places in members.Values.Where(m => m.Count >= minPlaces))
        {
            groups++;
            var r = LinkStatistics.Pearson([.. places.Select(p => a.Candidate.Values[p])], [.. places.Select(p => b.Candidate.Values[p])]);
            if (double.IsNaN(r) || r == 0 || overallR == 0)
            {
                continue;
            }

            if (Math.Sign(r) == Math.Sign(overallR))
            {
                same++;
            }
            else
            {
                opposite++;
            }
        }

        return new LinkWithin(groupLevel, groups, same, opposite);
    }

    /// <summary>ρ over the places in <paramref name="mask"/>: each side's full ranks when the mask is all its places, else ranks re-taken.</summary>
    private static double Spearman(Prepared[] pair, ulong[] mask, int n, Scratch scratch)
    {
        var (a, b) = (pair[0], pair[1]);
        var ranksA = n == a.Count ? a.FullRanks : RanksOver(a, mask, n, scratch.RanksA, scratch.Order);
        var ranksB = n == b.Count ? b.FullRanks : RanksOver(b, mask, n, scratch.RanksB, scratch.Order);
        return Pearson(ranksA, ranksB, mask);
    }

    /// <summary>
    /// The 1-based ranks (ties averaged) of a candidate's values over the places in <paramref name="mask"/>, written at
    /// their place index in <paramref name="ranks"/>: a walk of its sorted order that skips the other places.
    /// </summary>
    private static double[] RanksOver(Prepared p, ulong[] mask, int n, double[] ranks, int[] order)
    {
        var count = 0;
        foreach (var place in p.Order)
        {
            if ((mask[place >> 6] & (1UL << (place & 63))) != 0)
            {
                order[count++] = place;
            }
        }

        Debug.Assert(count == n, "the mask is a subset of the candidate's places");
        var values = p.Candidate.Values;
        var start = 0;
        while (start < count)
        {
            var end = start;
            while (end + 1 < count && values[order[end + 1]] == values[order[start]])
            {
                end++;
            }

            var rank = (start + end) / 2.0 + 1;
            for (var k = start; k <= end; k++)
            {
                ranks[order[k]] = rank;
            }

            start = end + 1;
        }

        return ranks;
    }

    /// <summary>Pearson's r of two by-place arrays over the places in <paramref name="mask"/>; NaN without spread.</summary>
    private static double Pearson(double[] x, double[] y, ulong[] mask)
    {
        double sumX = 0, sumY = 0;
        var n = 0;
        foreach (var place in Places(mask))
        {
            sumX += x[place];
            sumY += y[place];
            n++;
        }

        if (n < 2)
        {
            return double.NaN;
        }

        var meanX = sumX / n;
        var meanY = sumY / n;
        double sxy = 0, sxx = 0, syy = 0;
        foreach (var place in Places(mask))
        {
            var dx = x[place] - meanX;
            var dy = y[place] - meanY;
            sxy += dx * dy;
            sxx += dx * dx;
            syy += dy * dy;
        }

        return sxx <= 0 || syy <= 0 ? double.NaN : Math.Clamp(sxy / Math.Sqrt(sxx * syy), -1, 1);
    }

    /// <summary>The place indices set in a mask, in ascending order.</summary>
    private static IEnumerable<int> Places(ulong[] mask)
    {
        for (var w = 0; w < mask.Length; w++)
        {
            var bits = mask[w];
            while (bits != 0)
            {
                yield return (w << 6) + BitOperations.TrailingZeroCount(bits);
                bits &= bits - 1;
            }
        }
    }

    /// <summary>a AND b into <paramref name="result"/>; returns the number of places set.</summary>
    private static int And(ulong[] a, ulong[] b, ulong[] result)
    {
        var n = 0;
        for (var w = 0; w < result.Length; w++)
        {
            result[w] = a[w] & b[w];
            n += BitOperations.PopCount(result[w]);
        }

        return n;
    }

    private static double Round(double value) => Math.Round(value, 4, MidpointRounding.AwayFromZero);

    /// <summary>A strong pair: the two indicators (by index) and each at the period it was tested at.</summary>
    private sealed record Strong(int I, int J, int N, double Rho, double R, Prepared A, Prepared B);

    /// <summary>A candidate ready for the loop: which places have a value, their order by value, their ranks.</summary>
    private sealed class Prepared
    {
        public Prepared(LinkCandidate candidate, int placeCount)
        {
            if (candidate.Values.Length != placeCount)
            {
                throw new ArgumentException($"{candidate.Side.DatasetId}/{candidate.Side.IndicatorId}: {candidate.Values.Length} values for {placeCount} places.", nameof(candidate));
            }

            Candidate = candidate;
            Year = IndicatorPairs.Year(candidate.Side.Period) ?? 0;
            Mask = new ulong[(placeCount + 63) / 64];
            var present = new List<int>();
            for (var p = 0; p < placeCount; p++)
            {
                if (!double.IsNaN(candidate.Values[p]))
                {
                    Mask[p >> 6] |= 1UL << (p & 63);
                    present.Add(p);
                }
            }

            Count = present.Count;
            Order = [.. present.OrderBy(p => candidate.Values[p]).ThenBy(p => p)];
            FullRanks = new double[placeCount];
            RanksOver(this, Mask, Count, FullRanks, new int[placeCount]);
        }

        /// <summary>A candidate at each of its periods, newest first.</summary>
        public static Prepared[] Of(LinkCandidate candidate, int placeCount) =>
        [
            new(candidate, placeCount),
            .. (candidate.Earlier ?? []).OrderByDescending(e => e.Period, StringComparer.Ordinal)
                .Select(e => new Prepared(candidate with { Side = candidate.Side with { Period = e.Period }, Values = e.Values }, placeCount)),
        ];

        public LinkCandidate Candidate { get; }

        public int Year { get; }

        public ulong[] Mask { get; }

        public int Count { get; }

        public int[] Order { get; }

        public double[] FullRanks { get; }
    }

    /// <summary>One worker's buffers and counts.</summary>
    private sealed class Scratch(int placeCount, int words)
    {
        public ulong[] Common { get; } = new ulong[words];

        public double[] RanksA { get; } = new double[placeCount];

        public double[] RanksB { get; } = new double[placeCount];

        public int[] Order { get; } = new int[placeCount];

        public List<Strong> Strong { get; } = [];

        public int Tested { get; set; }

        public int SameDataset { get; set; }

        public int SameCategory { get; set; }

        public int SameIndicatorId { get; set; }

        public int SameFamily { get; set; }

        public int NearIdentical { get; set; }

        public int Forbidden { get; set; }

        public int SharedInput { get; set; }

        public int TooFew { get; set; }

        public int NotPartners { get; set; }

        public int YearsApart { get; set; }
    }
}
