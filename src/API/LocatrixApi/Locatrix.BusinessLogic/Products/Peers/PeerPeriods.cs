using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Peers;

/// <summary>One indicator's values in one period, by place index.</summary>
public sealed class PeerPeriod(int places)
{
    /// <summary>NaN where a place has no value to compare.</summary>
    public double[] Values { get; } = NoValues(places);

    /// <summary>
    /// Places with a published value, those of too few people to be ranked included; coverage gaps are not values.
    /// </summary>
    public int Published { get; set; }

    /// <summary>Values of too few people to be ranked (ADR-0103), apart from <see cref="Values"/>; NaN elsewhere.</summary>
    public double[] SmallValues { get; } = NoValues(places);

    /// <summary>How many <see cref="SmallValues"/> there are.</summary>
    public int Small { get; set; }

    /// <summary>Whether a value carries a flag the catalog marks as a break: a new series starts here (as Links reads it, ADR-0106).</summary>
    public bool Break { get; set; }

    private static double[] NoValues(int places)
    {
        var values = new double[places];
        Array.Fill(values, double.NaN);
        return values;
    }
}

/// <summary>The values of a figure: one period's, or a mean from <paramref name="From"/> to <paramref name="Period"/>.</summary>
/// <param name="Small">Values of the periods used that are of small groups and were left out.</param>
public sealed record PeerValues(string Period, string? From, IReadOnlyList<double?> Values, int Small);

/// <summary>
/// The values the peers step publishes (ADR-0147), read from the published observations (ADR-0009): a figure's latest period
/// with values for enough places, or the mean of its last years. Coverage gaps (ADR-0027) and values of too few people to be
/// ranked (ADR-0103: "higher than 14 of 20" is a rank) are left out.
/// </summary>
public static class PeerPeriods
{
    /// <summary>
    /// The periods of the wanted indicators over <paramref name="places"/>. A dataset in yearly parts is read newest year
    /// first and only as far back as an indicator needs.
    /// </summary>
    /// <param name="wanted">Each indicator with the number of last years needed (1: the latest period).</param>
    public static IReadOnlyDictionary<string, SortedDictionary<string, PeerPeriod>> Read(
        IArtifactStore store, DatasetInfo dataset, IReadOnlyDictionary<string, int> wanted, string level, IReadOnlyList<string> places, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(wanted);
        ArgumentNullException.ThrowIfNull(places);
        var indexOf = places.Select((id, i) => (id, i)).ToDictionary(p => p.id, p => p.i, StringComparer.Ordinal);
        var flags = (dataset.Flags ?? []).ToDictionary(f => f.Code, StringComparer.Ordinal);
        var found = wanted.Keys.ToDictionary(i => i, _ => new SortedDictionary<string, PeerPeriod>(StringComparer.Ordinal), StringComparer.Ordinal);

        ObservationFile Collect(string path)
        {
            var bytes = store.Read(path) ?? throw new FileNotFoundException($"Published observations not found: {path}");
            return ObservationDecoder.Read(bytes, path, (indicator, _) => found.ContainsKey(indicator), block =>
            {
                for (var i = 0; i < block.Count; i++)
                {
                    var flag = block.Flag(i) is { } code ? flags.GetValueOrDefault(code) : null;
                    if (!indexOf.TryGetValue(block.Place(i), out var place) || flag?.CoverageGap == true)
                    {
                        continue;
                    }

                    var periods = found[block.Indicator];
                    if (!periods.TryGetValue(block.Period, out var period))
                    {
                        periods[block.Period] = period = new PeerPeriod(places.Count);
                    }

                    period.Published++;
                    period.Break |= flag?.SeriesBreak == true;
                    if (flag?.SmallGroup == true)
                    {
                        period.Small++;
                        period.SmallValues[place] = block.Value(i);
                    }
                    else
                    {
                        period.Values[place] = block.Value(i);
                    }
                }
            });
        }

        var root = Collect(dataset.ObservationsPath);
        foreach (var (year, path) in (root.Parts ?? []).OrderByDescending(p => p.Year, StringComparer.Ordinal))
        {
            var needed = wanted.Any(w =>
                (Latest(found[w.Key], minPlaces) is not { } latest || YearOf(year) > YearOf(latest) - w.Value)
                && (!root.Coverage.TryGetValue((w.Key, level), out var covered) || covered.Any(p => p.StartsWith(year, StringComparison.Ordinal))));
            if (needed)
            {
                Collect(path);
            }
        }

        return found;
    }

    /// <summary>The latest period with published values for at least <paramref name="minPlaces"/> places, or null.</summary>
    public static string? Latest(SortedDictionary<string, PeerPeriod> periods, int minPlaces)
    {
        ArgumentNullException.ThrowIfNull(periods);
        return periods.Where(p => p.Value.Published >= minPlaces).Select(p => p.Key).LastOrDefault();
    }

    /// <summary>
    /// A figure's values, rounded to <paramref name="decimals"/>: the latest period's, or with <paramref name="years"/> over 1
    /// each place's mean over the last years. A mean uses the calendar years up to the latest period, only from the last
    /// break in the series on, the year of the break included, and only periods with values for enough places: two at least.
    /// A place needs a value in each of them: the level of a year moves (exam marks), so means of other years do not compare. A year of a small group counts in a mean when
    /// <paramref name="counts"/> says that the years it is made of have <see cref="SmallGroups.Least"/> people together.
    /// </summary>
    /// <param name="counts">The published numbers of people the values rest on, or null: small groups are left out.</param>
    /// <param name="problem">Why there are none, in words; null when there are.</param>
    public static PeerValues? Values(SortedDictionary<string, PeerPeriod> periods, int years, int minPlaces, int decimals, out string? problem,
        SortedDictionary<string, PeerPeriod>? counts = null)
    {
        ArgumentNullException.ThrowIfNull(periods);
        problem = null;
        if (Latest(periods, minPlaces) is not { } latest)
        {
            problem = $"has no period with values for {minPlaces} or more places";
            return null;
        }

        double? Rounded(double value) => double.IsFinite(value) ? Math.Round(value, decimals, MidpointRounding.AwayFromZero) + 0.0 : null;
        if (years <= 1)
        {
            return new PeerValues(latest, null, [.. periods[latest].Values.Select(Rounded)], periods[latest].Small);
        }

        if (YearOf(latest) is not { } end || !IsYearly(latest))
        {
            problem = $"is not yearly ({latest}): it has no mean over years";
            return null;
        }

        var window = periods.Where(p => IsYearly(p.Key) && YearOf(p.Key) > end - years && YearOf(p.Key) <= end).ToList();
        var lastBreak = window.FindLastIndex(p => p.Value.Break);
        var used = window.Skip(Math.Max(lastBreak, 0)).Where(p => p.Value.Published >= minPlaces).ToList();
        if (used.Count < 2)
        {
            problem = lastBreak > 0
                ? $"has a break in its series in {window[lastBreak].Key}: fewer than two of its last {years} years are after it"
                : $"has values for {minPlaces} or more places in fewer than two of its last {years} years";
            return null;
        }

        var small = 0;
        double? Mean(int place)
        {
            var ofSmall = used.Where(p => double.IsFinite(p.Value.SmallValues[place])).ToList();
            var years = used.Where(p => double.IsFinite(p.Value.Values[place])).ToList();
            if (ofSmall.Count > 0)
            {
                var people = years.Concat(ofSmall).Sum(p => counts?.GetValueOrDefault(p.Key)?.Values[place] ?? double.NaN);
                if (years.Count + ofSmall.Count == used.Count && people >= SmallGroups.Least)
                {
                    return Rounded(years.Select(p => p.Value.Values[place]).Concat(ofSmall.Select(p => p.Value.SmallValues[place])).Average());
                }

                small += ofSmall.Count;
            }

            return years.Count == used.Count ? Rounded(years.Average(p => p.Value.Values[place])) : null;
        }

        return new PeerValues(latest, used[0].Key, [.. Enumerable.Range(0, used[0].Value.Values.Length).Select(Mean)], small);
    }

    /// <summary>A year ("2024") or a school year ("2024-2025").</summary>
    private static bool IsYearly(string period) =>
        YearOf(period) is { } year && (period.Length == 4 || period == string.Create(CultureInfo.InvariantCulture, $"{year}-{year + 1}"));

    private static int? YearOf(string period) =>
        period.Length >= 4 && int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year) ? year : null;
}
