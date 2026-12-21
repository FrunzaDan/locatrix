using System.Diagnostics;
using System.Numerics;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>A tested indicator at one level: its values by place index (NaN where the place has none).</summary>
/// <param name="Category">Its dataset's catalog category: pairs are tested only across categories.</param>
/// <param name="Sensitivity">The catalog's sensitivity (ADR-0048), for the forbidden-pair rule; null for most indicators.</param>
/// <param name="Inputs">Its ratio inputs (<see cref="RatioInputs.None"/> when it is not a ratio).</param>
/// <param name="Families">The same-measure families it is in (<see cref="LinkFamily"/>); null or empty for most.</param>
/// <param name="OnlyWith">The pairings that restrict it (ADR-0096): tested only against a partner in one of them; null for most.</param>
/// <param name="PartnerIn">The pairings it is a partner in; null for most.</param>
public sealed record LinkCandidate(
    LinkSide Side, string Category, string? Sensitivity, RatioInputs Inputs, double[] Values, IReadOnlySet<string>? Families = null,
    IReadOnlyList<LinkPairing>? OnlyWith = null, IReadOnlyList<LinkPairing>? PartnerIn = null);

/// <summary>A control of a level (ADR-0058): its id ("size", "wealth") and its values by place index.</summary>
public sealed record LinkControlValues(string Id, LinkCandidate Indicator);

/// <summary>The thresholds of a scan (ADR-0058 and the wave 19 plan, assumed by the owner).</summary>
/// <param name="MinPlaces">Places an indicator, a pair and a control test need (also the size of a level worth scanning).</param>
/// <param name="MinRho">|ρ| at or above which a pair is strong.</param>
/// <param name="MaxRho">|ρ| at or above which a pair is the same measure twice and is left out.</param>
/// <param name="Cap">The most links kept per level.</param>
/// <param name="PerCategoryPair">The most links kept per unordered pair of categories at a level (strongest first).</param>
/// <param name="PerIndicator">The most kept links one indicator (dataset and indicator id) may appear in at a level.</param>
/// <param name="MinGroupPlaces">Places with both values a parent place needs for its own r.</param>
/// <param name="Budget">Time after which the pair loop stops (reported); null: no limit.</param>
public sealed record LinkScanOptions(
    int MinPlaces = 30, double MinRho = 0.5, int Cap = 300, int MinGroupPlaces = 8, TimeSpan? Budget = null, double MaxRho = 0.95,
    int PerCategoryPair = 25, int PerIndicator = 4)
{
    public static LinkScanOptions Default { get; } = new();
}

/// <summary>A level's scan: the published entry and the counts the build report states.</summary>
/// <param name="SameDataset">Pairs left out because both indicators are of one dataset.</param>
/// <param name="SameCategory">Pairs left out because both datasets are of one catalog category.</param>
/// <param name="SameIndicatorId">Pairs left out because both sides have the same indicator id.</param>
/// <param name="SameFamily">Pairs left out because both sides are in one same-measure family of the pack.</param>
/// <param name="NearIdentical">Tested pairs left out because |ρ| ≥ <see cref="LinkScanOptions.MaxRho"/> (one measure twice).</param>
/// <param name="CategoryPairCapped">Strong pairs not kept because their category pair had its most links.</param>
/// <param name="IndicatorCapped">Strong pairs not kept because a side already had its most links (category pair not full).</param>
/// <param name="Forbidden">Pairs left out by the forbidden-pair rule (ADR-0048).</param>
/// <param name="SharedInput">Pairs left out because the two share a ratio input.</param>
/// <param name="TooFewPlaces">Allowed pairs with fewer places in common than <see cref="LinkScanOptions.MinPlaces"/>.</param>
/// <param name="NotPartners">Pairs left out because a side is tested only against its partners (ADR-0096).</param>
/// <param name="YearsApart">Pairs left out because the periods are too far apart (ADR-0096).</param>
/// <param name="Mirrored">Strong pairs not kept because they repeat a kept one with the sign turned (the two candidates of a run-off).</param>
/// <param name="BudgetReached">True when the loop stopped at <see cref="LinkScanOptions.Budget"/>: the counts are partial.</param>
public sealed record LinkScanResult(
    LinkLevel Level, int SameDataset, int Forbidden, int SharedInput, int TooFewPlaces, bool BudgetReached, TimeSpan Elapsed,
    int SameCategory = 0, int SameIndicatorId = 0, int NearIdentical = 0, int CategoryPairCapped = 0, int SameFamily = 0, int IndicatorCapped = 0,
    int NotPartners = 0, int YearsApart = 0, int Mirrored = 0);

/// <summary>
/// Tests every allowed pair of a level's indicators (ADR-0058): n, Pearson's r and Spearman's ρ over the places with
/// both values; keeps the threshold ≤ |ρ| &lt; the near-identical bound with n ≥ the minimum, strongest first (ties: more
/// places, then ids), at most so many per pair of categories and per indicator, up to the cap; a pack's pairings counted apart; then each kept link's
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
        var prepared = sorted.Select(c => new Prepared(c, placeCount)).ToArray();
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

            var a = prepared[i];
            for (var j = i + 1; j < prepared.Length; j++)
            {
                var b = prepared[j];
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

                scratch.Strong.Add(new Strong(i, j, n, rho, Pearson(a.Candidate.Values, b.Candidate.Values, scratch.Common)));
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
        var ofPairings = 0;
        var mirrored = 0;
        var categoryPairCapped = 0;
        var indicatorCapped = 0;
        foreach (var s in ordered)
        {
            // A pairing of the pack (ADR-0096) counts by itself: its links neither use nor need the level's cap.
            var pairing = IndicatorPairs.PairingOf(sorted[s.I], sorted[s.J]);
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

            if (kept.Any(k => IsMirror(k, s, sorted)))
            {
                mirrored++;
                continue;
            }

            perCategoryPair[key] = count + 1;
            perIndicator[(pairing, s.I)] = perIndicator.GetValueOrDefault((pairing, s.I)) + 1;
            perIndicator[(pairing, s.J)] = perIndicator.GetValueOrDefault((pairing, s.J)) + 1;
            ofPairings += pairing is null ? 0 : 1;
            kept.Add(s);
        }

        var preparedControls = controls.Select(c => (c.Id, Prepared: new Prepared(c.Indicator, placeCount))).ToList();
        var scratchKept = new Scratch(placeCount, words);
        var links = new List<IndicatorLink>(kept.Count);
        foreach (var s in kept)
        {
            ct.ThrowIfCancellationRequested();
            var a = prepared[s.I];
            var b = prepared[s.J];
            var results = new List<LinkControlResult>();
            foreach (var (id, control) in preparedControls)
            {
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
                    results.Add(new LinkControlResult(id, n3, Round(partial)));
                }
            }

            var within = groupLevel is not null && groupOf is not null
                ? Within(a, b, s.R, groupLevel, groupOf, options.MinGroupPlaces, words)
                : null;
            links.Add(new IndicatorLink(a.Candidate.Side, b.Candidate.Side, s.N, s.R, s.Rho, results, within));
        }

        var levelEntry = new LinkLevel(countryCode, level, prepared.Length, tested, strong.Count,
            [.. controls.Select(c => new LinkControl(c.Id, c.Indicator.Side))], groupLevel, links);
        return new LinkScanResult(levelEntry, sameDataset, forbidden, sharedInput, tooFew, budgetReached, timer.Elapsed,
            sameCategory, sameIndicator, nearIdentical, categoryPairCapped, sameFamily, indicatorCapped, notPartners, yearsApart, mirrored);
    }

    /// <summary>
    /// True when two pairs share one side, their other sides are of one dataset and period, and both coefficients are
    /// equal with the sign turned: two shares that add up to 100 (a run-off's two candidates) say one thing twice.
    /// </summary>
    private static bool IsMirror(Strong a, Strong b, List<LinkCandidate> sorted)
    {
        const double Tolerance = 0.0005;
        if (a.N != b.N || Math.Abs(a.Rho + b.Rho) > Tolerance || Math.Abs(a.R + b.R) > Tolerance)
        {
            return false;
        }

        return (a.I == b.I && Siblings(a.J, b.J)) || (a.J == b.J && Siblings(a.I, b.I)) || (a.I == b.J && Siblings(a.J, b.I)) || (a.J == b.I && Siblings(a.I, b.J));

        bool Siblings(int x, int y) => x != y && sorted[x].Side.DatasetId == sorted[y].Side.DatasetId && sorted[x].Side.Period == sorted[y].Side.Period;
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

    private sealed record Strong(int I, int J, int N, double Rho, double R);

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

        public LinkCandidate Candidate { get; }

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
