using System.Globalization;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Products.Checks;

/// <summary>
/// The arithmetic of a two-source check (ADR-0042), with no I/O: each side's values per place and period, the periods
/// compared, the tests and the summary. Agreement is the reading; Pearson r is published for information only.
/// </summary>
public static class TwoSourceCheck
{
    /// <summary>
    /// A side's value per period and place at the level: the sum of its indicators. A place has a value only when every
    /// indicator of the side has a row there (a partial sum would read as fewer); places at other levels are left out.
    /// </summary>
    /// <param name="levelOf">Place id → its level; null for an unknown place (left out).</param>
    public static IReadOnlyDictionary<string, IReadOnlyDictionary<string, double>> SideValues(
        CheckSideDeclaration side, IEnumerable<Observation> observations, string level, Func<string, string?> levelOf)
    {
        ArgumentNullException.ThrowIfNull(side);
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(levelOf);
        var indicators = side.Indicators;
        var sums = new Dictionary<(string Period, string Geo), (double Sum, int Count)>();
        foreach (var o in observations)
        {
            if (!indicators.Contains(o.IndicatorId, StringComparer.Ordinal) || levelOf(o.GeoId) != level)
            {
                continue;
            }

            var key = (o.Period, o.GeoId);
            var (sum, count) = sums.GetValueOrDefault(key);
            sums[key] = (sum + o.Value, count + 1);
        }

        return sums
            .Where(s => s.Value.Count == indicators.Count)
            .GroupBy(s => s.Key.Period, StringComparer.Ordinal)
            .ToDictionary(
                g => g.Key,
                g => (IReadOnlyDictionary<string, double>)g.ToDictionary(s => s.Key.Geo, s => s.Value.Sum, StringComparer.Ordinal),
                StringComparer.Ordinal);
    }

    /// <summary>
    /// The periods compared under <paramref name="rule"/> (<see cref="CheckPeriodRules"/>): each side's latest, or the latest
    /// both have; null when a side has none (or, for <c>latest-shared</c>, they share none). Periods of one side share a
    /// format ("2025", "2025-2026", "2026-Q2"), so the ordinal order is the time order.
    /// </summary>
    public static (string A, string B)? Periods(string rule, IReadOnlyCollection<string> periodsA, IReadOnlyCollection<string> periodsB)
    {
        ArgumentNullException.ThrowIfNull(periodsA);
        ArgumentNullException.ThrowIfNull(periodsB);
        if (periodsA.Count == 0 || periodsB.Count == 0)
        {
            return null;
        }

        if (rule == CheckPeriodRules.LatestShared)
        {
            var shared = periodsA.Intersect(periodsB, StringComparer.Ordinal).Order(StringComparer.Ordinal).LastOrDefault();
            return shared is null ? null : (shared, shared);
        }

        return (periodsA.Order(StringComparer.Ordinal).Last(), periodsB.Order(StringComparer.Ordinal).Last());
    }

    /// <summary>The finding of one check: tests over the places with a value on both sides, and the summary.</summary>
    public static CheckFinding Run(
        CheckDeclaration check, string periodA, IReadOnlyDictionary<string, double> a, string periodB, IReadOnlyDictionary<string, double> b)
    {
        ArgumentNullException.ThrowIfNull(check);
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        var both = a.Keys.Where(b.ContainsKey).Order(StringComparer.Ordinal).Select(g => (Geo: g, A: a[g], B: b[g])).ToList();
        var tests = check.Tests.Select(test =>
        {
            Func<double, double, bool> found = test switch
            {
                CheckTests.BAboveA => (x, y) => y > x,
                CheckTests.AOnly => (x, y) => x > 0 && y == 0,
                CheckTests.BOnly => (x, y) => y > 0 && x == 0,
                _ => throw new InvalidDataException($"Unknown check test '{test}'."),
            };
            var places = both.Where(p => found(p.A, p.B)).Select(p => new CheckPlace(p.Geo, p.A, p.B)).ToList();
            return new CheckTestResult(test, places.Count, places);
        }).ToList();
        var summary = new CheckSummary(
            a.Values.Sum(), b.Values.Sum(), both.Count, both.Count(p => p.A == p.B),
            Pearson(both.Select(p => (p.A, p.B)).ToList()));
        return new CheckFinding(
            check.Id, check.CountryCode, check.Title, check.Description, check.Level,
            Side(check.A, periodA), Side(check.B, periodB), summary, tests);
    }

    /// <summary>Pearson's r to 3 decimals; null below 3 places or when a side does not vary.</summary>
    public static double? Pearson(IReadOnlyList<(double A, double B)> pairs)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        if (pairs.Count < 3)
        {
            return null;
        }

        var meanA = pairs.Average(p => p.A);
        var meanB = pairs.Average(p => p.B);
        double sab = 0, saa = 0, sbb = 0;
        foreach (var (x, y) in pairs)
        {
            sab += (x - meanA) * (y - meanB);
            saa += (x - meanA) * (x - meanA);
            sbb += (y - meanB) * (y - meanB);
        }

        return saa == 0 || sbb == 0 ? null : Math.Round(sab / Math.Sqrt(saa * sbb), 3);
    }

    /// <summary>
    /// The finding in words for the build report (code <c>two-source</c>): both sides with their periods, the places with
    /// both values, those agreeing, each test's count, the totals and r (for information). Says where the sources
    /// differ, never that one is wrong.
    /// </summary>
    public static string Words(CheckFinding finding)
    {
        ArgumentNullException.ThrowIfNull(finding);
        var tests = finding.Tests.Select(t => t.Test switch
        {
            CheckTests.BAboveA => $"B counts more than A in {Count(t.Count)}",
            CheckTests.AOnly => $"A has some and B none in {Count(t.Count)}",
            CheckTests.BOnly => $"B has some and A none in {Count(t.Count)}",
            _ => $"{t.Test} in {Count(t.Count)}",
        });
        var r = finding.Summary.PearsonR is { } value ? $"; r {value.ToString("0.000", CultureInfo.InvariantCulture)} (for information only)" : "";
        return $"{finding.Title}: A {SideWords(finding.A)} and B {SideWords(finding.B)}, per {finding.Level}. " +
            $"{Count(finding.Summary.PlacesWithBoth)} with both values, {Number(finding.Summary.PlacesAgreeing)} the same on both; " +
            $"{string.Join("; ", tests)}. Totals: A {Number(finding.Summary.TotalA)}, B {Number(finding.Summary.TotalB)}{r}. " +
            "The two sources differ in these places; the reasons are in the check's description (Data operations).";
    }

    private static CheckSide Side(CheckSideDeclaration side, string period) =>
        new(side.DatasetId, side.IndicatorId, period, side.Plus.Count == 0 ? null : side.Plus);

    private static string SideWords(CheckSide side) =>
        $"{side.DatasetId}/{string.Join(" + ", (IEnumerable<string>)[side.IndicatorId, .. side.Plus ?? []])} ({side.Period})";

    private static string Count(int places) => places == 1 ? "1 place" : $"{Number(places)} places";

    private static string Number(double value) => value.ToString("#,0.##", CultureInfo.InvariantCulture);
}
