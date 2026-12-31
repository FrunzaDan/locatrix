using System.Globalization;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>Reads a country pack's <see cref="LinkPairRules"/> for the links step (ADR-0096): which rule meets an indicator, the national values the least shares compare with, and the rules' part of the step's fingerprint.</summary>
public static class PackLinkRules
{
    /// <summary>Warning: an indicator with a minimum national share (ADR-0096) that has no national value.</summary>
    public const string NationalMissingCode = "links.national-missing";

    /// <summary>The pack's rules as text: a changed rule changes the step's fingerprint.</summary>
    public static string Spec(ICountryPack pack)
    {
        ArgumentNullException.ThrowIfNull(pack);
        var rules = pack.LinkPairRules;
        var spec = new StringBuilder().Append(CultureInfo.InvariantCulture, $"rules {pack.Code} not-tested {List(rules.NotTested)} years {rules.MaxYearsApart}\n");
        foreach (var share in rules.MinimumShares)
        {
            spec.Append(CultureInfo.InvariantCulture, $"minimum {pack.Code} {share.AtLeast} {List(share.Members)}\n");
        }

        foreach (var pairing in rules.Pairings)
        {
            spec.Append(CultureInfo.InvariantCulture, $"pairing {pack.Code} {pairing.Id} {pairing.SamePeriod} {pairing.PartnersAtLeast} {List(pairing.Restricted)} with {List(pairing.Partners)}\n");
        }

        foreach (var (kind, family) in rules.NotTogether.Select(f => ("not-together", f)).Concat(rules.NearCopies.Select(f => ("near-copies", f))))
        {
            spec.Append(CultureInfo.InvariantCulture, $"{kind} {pack.Code} {family.Id} {List(family.Members)}\n");
        }

        foreach (var topics in rules.Topics)
        {
            spec.Append(CultureInfo.InvariantCulture, $"topics {pack.Code} {topics.Sensitivity} {string.Join(",", topics.Categories)}\n");
        }

        foreach (var recent in rules.Recent)
        {
            spec.Append(CultureInfo.InvariantCulture, $"recent {pack.Code} {recent.YearsBehind} {recent.EveryPeriod} {List(recent.Members)}\n");
        }

        return spec.ToString();

        static string List(IEnumerable<LinkFamilyMember> members) => string.Join(",", members.Select(m => $"{m.DatasetId}/{m.IndicatorId}"));
    }

    /// <summary>
    /// A dataset's latest values with those of the earlier periods its rule asks for beside them (<see cref="LinkRecency.EveryPeriod"/>):
    /// each yearly period inside the window with values for enough places, after the latest ones. Unchanged when no rule asks.
    /// </summary>
    public static LatestRead WithEveryPeriod(
        IArtifactStore store, LinkPairRules rules, DatasetInfo dataset, LatestRead latest,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(rules);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(latest);
        var wanted = new Dictionary<(string Indicator, string Level), IReadOnlySet<string>>();
        foreach (var s in latest.Series)
        {
            if (rules.Recent.FirstOrDefault(r => r.EveryPeriod && r.Members.Any(m => m.Matches(dataset.Id, s.IndicatorId))) is not { } rule
                || !int.TryParse(latest.Series.Where(o => o.Level == s.Level).Select(o => o.Period).Max(StringComparer.Ordinal), NumberStyles.None, CultureInfo.InvariantCulture, out var newest))
            {
                continue;
            }

            var earlier = Enumerable.Range(newest - rule.YearsBehind, rule.YearsBehind + 1).Select(y => y.ToString(CultureInfo.InvariantCulture))
                .Where(y => string.CompareOrdinal(y, s.Period) < 0).ToHashSet(StringComparer.Ordinal);
            if (earlier.Count > 0)
            {
                wanted[(s.IndicatorId, s.Level)] = earlier;
            }
        }

        if (wanted.Count == 0)
        {
            return latest;
        }

        var read = LatestValues.ReadPeriods(store, dataset, wanted, placeOf, placeCounts, skipCoverageGaps: false);
        var added = read.Values
            .Select(v => new LatestSeries(v.Key.Indicator, v.Key.Level, v.Key.Period, v.Value, v.Value.Count(x => !double.IsNaN(x))))
            .Where(s => s.Count >= minPlaces)
            .OrderBy(s => s.IndicatorId, StringComparer.Ordinal).ThenBy(s => s.Level, StringComparer.Ordinal).ThenBy(s => s.Period, StringComparer.Ordinal);
        return new LatestRead([.. latest.Series, .. added], latest.FilesRead + read.FilesRead, latest.BytesRead + read.BytesRead);
    }

    /// <summary>The pairings an indicator is a partner in: those that name it, less the ones whose least national value it does not reach.</summary>
    public static IReadOnlyList<LinkPairing>? PartnerIn(LinkPairRules rules, string datasetId, string indicatorId, double? national)
    {
        List<LinkPairing> found = [.. (PairingsOf(rules, p => p.Partners, datasetId, indicatorId) ?? []).Where(p => !(national < p.PartnersAtLeast))];
        return found.Count > 0 ? found : null;
    }

    /// <summary>The pairings an indicator is a side of (their restricted or their partner members); null when none (most indicators).</summary>
    public static IReadOnlyList<LinkPairing>? PairingsOf(
        LinkPairRules rules, Func<LinkPairing, IReadOnlyList<LinkFamilyMember>> members, string datasetId, string indicatorId)
    {
        ArgumentNullException.ThrowIfNull(rules);
        List<LinkPairing> found = [.. rules.Pairings.Where(p => members(p).Any(m => m.Matches(datasetId, indicatorId)))];
        return found.Count > 0 ? found : null;
    }

    /// <summary>True when a recency rule names the indicator: it is tested at its own period (an election), never at an earlier one that is closer (ADR-0101).</summary>
    public static bool KeepsItsPeriod(LinkPairRules rules, string datasetId, string indicatorId)
    {
        ArgumentNullException.ThrowIfNull(rules);
        return rules.Recent.Any(r => r.Members.Any(m => m.Matches(datasetId, indicatorId)));
    }

    /// <summary>True when a recency rule names the indicator and its period lies too many years before the dataset's newest at the level.</summary>
    public static bool IsOld(LinkPairRules rules, string datasetId, LatestSeries series, IReadOnlyList<LatestSeries> dataset)
    {
        ArgumentNullException.ThrowIfNull(rules);
        ArgumentNullException.ThrowIfNull(series);
        return rules.Recent.FirstOrDefault(r => r.Members.Any(m => m.Matches(datasetId, series.IndicatorId))) is { } rule
            && dataset.Where(s => s.Level == series.Level).Select(s => s.Period).Max(StringComparer.Ordinal) is { } newest
            && IndicatorPairs.YearsApart(series.Period, newest) > rule.YearsBehind;
    }

    /// <summary>The national value an indicator must reach to be tested (ADR-0096); null when no rule names it.</summary>
    public static double? MinimumShare(LinkPairRules rules, string datasetId, string indicatorId)
    {
        ArgumentNullException.ThrowIfNull(rules);
        return rules.MinimumShares.FirstOrDefault(m => m.Members.Any(x => x.Matches(datasetId, indicatorId)))?.AtLeast;
    }

    /// <summary>
    /// The published national value of every indicator with a minimum share, at the periods its levels are tested at. An
    /// indicator without one is tested as any other, and reported (<see cref="NationalMissingCode"/>).
    /// </summary>
    public static Dictionary<(string DatasetId, string IndicatorId, string Period), double> NationalValues(
        IArtifactStore store, LinkPairRules rules, IEnumerable<DatasetInfo> datasets, IReadOnlyDictionary<string, LatestRead> series,
        GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(rules);
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(series);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var values = new Dictionary<(string, string, string), double>();
        var country = geography.AtLevel(GeoLevels.Country).Select(e => e.Id).FirstOrDefault();
        foreach (var dataset in datasets)
        {
            var needed = (series.GetValueOrDefault(dataset.Id)?.Series ?? [])
                .Where(s => MinimumShare(rules, dataset.Id, s.IndicatorId) is not null
                    || (PairingsOf(rules, p => p.Partners, dataset.Id, s.IndicatorId) ?? []).Any(p => p.PartnersAtLeast is not null))
                .GroupBy(s => s.IndicatorId, StringComparer.Ordinal)
                .ToDictionary(g => (g.Key, GeoLevels.Country), g => (IReadOnlySet<string>)g.Select(s => s.Period).ToHashSet(StringComparer.Ordinal));
            if (needed.Count == 0)
            {
                continue;
            }

            try
            {
                var read = LatestValues.ReadPeriods(store, dataset, needed,
                    id => id == country ? (GeoLevels.Country, 0) : null,
                    new Dictionary<string, int>(StringComparer.Ordinal) { [GeoLevels.Country] = 1 }, skipCoverageGaps: false);
                foreach (var ((indicator, _, period), array) in read.Values.Where(v => !double.IsNaN(v.Value[0])))
                {
                    values[(dataset.Id, indicator, period)] = array[0];
                }
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                issues.Warning(LinksStep.UnreadableCode, $"{dataset.Id}: its national values could not be read ({ex.Message}).", dataset.Id);
            }

            var missing = needed.SelectMany(n => n.Value.Select(p => (Indicator: n.Key.Key, Period: p))).Where(n => !values.ContainsKey((dataset.Id, n.Indicator, n.Period))).ToList();
            if (missing.Count > 0)
            {
                issues.Warning(NationalMissingCode,
                    $"{dataset.Id}: no national value for {string.Join(", ", missing.Select(m => $"{m.Indicator} ({m.Period})"))}: tested without the minimum-share rule.", dataset.Id);
            }
        }

        return values;
    }
}
