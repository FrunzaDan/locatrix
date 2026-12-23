using System.Globalization;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>Why a link has a change test or not (the counts of the <c>links.change</c> report line).</summary>
public enum LinkChangeOutcome
{
    /// <summary>A span qualified: the link carries its <see cref="LinkChange"/>.</summary>
    Tested,

    /// <summary>A side's period is not a plain year, or no span of 3–10 years has an earlier period published on both sides.</summary>
    Periods,

    /// <summary>Earlier periods are published, but no span has enough places with all four values (or a side without spread).</summary>
    Places,

    /// <summary>Every span that could be tested crosses a break in the series of a side (ADR-0106).</summary>
    Break,

    /// <summary>A span with enough places had an earlier value at or below 0, where a % change has no meaning, and no span qualified.</summary>
    NotPositive,
}

/// <summary>
/// A kept link tested on changes (ADR-0088): the longest span s of <see cref="MinSpan"/>–<see cref="MaxSpan"/> years
/// such that X at (X's year − s) and Y at (Y's year − s) are published, at least the minimum places have all four values
/// and every earlier value is above 0; no break in a side's series falls inside its span (after its start, up to and including
/// its end: ADR-0106, as the web app's <c>isBetween</c>); each side's % change over the span, (b − a) / a × 100, as the Correlation tab's
/// change axes compute it (ADR-0030: the tab offers % change only, so the kind is always <see cref="Percent"/>); and
/// Spearman's ρ of the two changes. Pure functions over value arrays by place index (NaN where a place has none).
/// </summary>
public static class LinkChanges
{
    /// <summary>The shortest span tested, in years.</summary>
    public const int MinSpan = 3;

    /// <summary>The longest span tested, in years.</summary>
    public const int MaxSpan = 10;

    /// <summary>The kind of change published: % change, the only change the Correlation tab's axes offer.</summary>
    public const string Percent = "percent";

    /// <summary>Whether a period is a plain year ("2024"; not "2024-Q2" nor "2024-2025").</summary>
    public static bool IsYear(string period) =>
        period is { Length: 4 } && period.All(char.IsAsciiDigit);

    /// <summary>
    /// The periods a side's change test reads: its own and the years <see cref="MinSpan"/>–<see cref="MaxSpan"/> before it; none
    /// when it is not a plain year. With <paramref name="hasBreaks"/> (a dataset with breaks in its series) also the years
    /// between, where a break's flag may sit.
    /// </summary>
    public static IEnumerable<string> PeriodsToRead(string period, bool hasBreaks = false)
    {
        ArgumentNullException.ThrowIfNull(period);
        if (!IsYear(period))
        {
            yield break;
        }

        yield return period;
        for (var s = hasBreaks ? 1 : MinSpan; s <= MaxSpan; s++)
        {
            yield return Earlier(period, s);
        }
    }

    /// <summary>The year <paramref name="span"/> years before <paramref name="year"/>.</summary>
    public static string Earlier(string year, int span) =>
        (int.Parse(year, NumberStyles.None, CultureInfo.InvariantCulture) - span).ToString(CultureInfo.InvariantCulture);

    /// <summary>
    /// Tests a link on changes. <paramref name="xAt"/> and <paramref name="yAt"/> give a side's values at a period by
    /// place index, or null when that period is not published at the level; <paramref name="xBreak"/> and
    /// <paramref name="yBreak"/> say whether a side's series breaks in a year at the level (null: never).
    /// </summary>
    public static (LinkChange? Change, LinkChangeOutcome Outcome) Test(
        string xPeriod, string yPeriod, Func<string, double[]?> xAt, Func<string, double[]?> yAt, int minPlaces,
        Func<string, bool>? xBreak = null, Func<string, bool>? yBreak = null)
    {
        ArgumentNullException.ThrowIfNull(xAt);
        ArgumentNullException.ThrowIfNull(yAt);
        if (!IsYear(xPeriod) || !IsYear(yPeriod) || xAt(xPeriod) is not { } xEnd || yAt(yPeriod) is not { } yEnd)
        {
            return (null, LinkChangeOutcome.Periods);
        }

        var published = false;
        var broken = false;
        var notPositive = false;
        for (var span = MaxSpan; span >= MinSpan; span--)
        {
            var fromX = Earlier(xPeriod, span);
            var fromY = Earlier(yPeriod, span);
            if (xAt(fromX) is not { } xStart || yAt(fromY) is not { } yStart)
            {
                continue;
            }

            published = true;
            if (Breaks(xBreak, xPeriod, span) || Breaks(yBreak, yPeriod, span))
            {
                broken = true;
                continue;
            }

            var common = Enumerable.Range(0, xEnd.Length)
                .Where(i => double.IsFinite(xStart[i]) && double.IsFinite(xEnd[i]) && double.IsFinite(yStart[i]) && double.IsFinite(yEnd[i]))
                .ToList();
            if (common.Count < minPlaces)
            {
                continue;
            }

            if (common.Any(i => xStart[i] <= 0 || yStart[i] <= 0))
            {
                notPositive = true;
                continue;
            }

            var xChange = common.Select(i => PercentChange(xStart[i], xEnd[i])).ToArray();
            var yChange = common.Select(i => PercentChange(yStart[i], yEnd[i])).ToArray();
            var rho = LinkStatistics.Spearman(xChange, yChange);
            if (double.IsNaN(rho))
            {
                // No spread on a side: no ρ over this span (counted with too few places); a shorter one may have one.
                continue;
            }

            return (new LinkChange(fromX, fromY, Percent, common.Count, Math.Round(rho, 4, MidpointRounding.AwayFromZero)), LinkChangeOutcome.Tested);
        }

        return (null, !published ? LinkChangeOutcome.Periods : broken ? LinkChangeOutcome.Break : notPositive ? LinkChangeOutcome.NotPositive : LinkChangeOutcome.Places);
    }

    /// <summary>Whether a break falls in the <paramref name="span"/> years up to and including <paramref name="year"/>.</summary>
    private static bool Breaks(Func<string, bool>? breakAt, string year, int span) =>
        breakAt is not null && Enumerable.Range(0, span).Any(s => breakAt(Earlier(year, s)));

    /// <summary>% change from <paramref name="a"/> (earlier, above 0) to <paramref name="b"/>: (b − a) / a × 100, as the web app's <c>percentChange</c>.</summary>
    public static double PercentChange(double a, double b) => (b - a) / a * 100;
}
