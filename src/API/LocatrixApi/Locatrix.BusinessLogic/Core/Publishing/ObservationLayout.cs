using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// One indicator's values in one period, as an observations file holds them (ADR-0009, 2026-12-21 amendment). Read back
/// by <see cref="ObservationDecoder"/>.
/// </summary>
/// <param name="Indicator">Index into the file's <c>indicators</c>.</param>
/// <param name="Period">Index into the file's <c>periods</c>.</param>
/// <param name="Places">
/// The place of each value as the distance from the place before (the first from 0) in the file's <c>places</c>; null when
/// <paramref name="Values"/> lines up with that whole list.
/// </param>
/// <param name="Values">The values; null where a place of the whole list has none.</param>
/// <param name="Flags">Null without a flag; an index into the file's <c>flags</c> when every value has that one; else a list aligned with the values.</param>
public sealed record ObservationSeries(int Indicator, int Period, IReadOnlyList<int>? Places, IReadOnlyList<double?> Values, object? Flags);

/// <summary>
/// The data members of an observations file, whole or of one year: the ids once, then one <see cref="ObservationSeries"/>
/// per indicator and period with a value. The order is fixed, so the same observations always give the same bytes.
/// </summary>
public static class ObservationLayout
{
    public const string Indicators = "indicators";
    public const string Places = "places";
    public const string Periods = "periods";
    public const string Flags = "flags";
    public const string Series = "series";

    /// <summary>The members in file order; <c>flags</c> is null (left out) when no value has a flag.</summary>
    /// <param name="observations">At most one per indicator, place and period; a repeated one throws.</param>
    public static IReadOnlyList<(string Name, object? Value)> Members(IReadOnlyList<Observation> observations)
    {
        ArgumentNullException.ThrowIfNull(observations);
        var (indicators, indicatorAt) = Ids(observations.Select(o => o.IndicatorId));
        var (places, placeAt) = Ids(observations.Select(o => o.GeoId));
        var (periods, periodAt) = Ids(observations.Select(o => o.Period));
        var (flags, flagAt) = Ids(observations.Select(o => o.Flag).OfType<string>());

        var groups = new SortedDictionary<(int Indicator, int Period), List<(int Place, Observation Of)>>();
        foreach (var o in observations)
        {
            var key = (indicatorAt[o.IndicatorId], periodAt[o.Period]);
            if (!groups.TryGetValue(key, out var group))
            {
                groups[key] = group = [];
            }

            group.Add((placeAt[o.GeoId], o));
        }

        var series = groups.Select(g => SeriesOf(g.Key.Indicator, g.Key.Period, g.Value, places.Count, flagAt)).ToList();
        return [(Indicators, indicators), (Places, places), (Periods, periods), (Flags, flags.Count > 0 ? flags : null), (Series, series)];
    }

    private static ObservationSeries SeriesOf(
        int indicator, int period, List<(int Place, Observation Of)> group, int placeCount, Dictionary<string, int> flagAt)
    {
        group.Sort((a, b) => a.Place.CompareTo(b.Place));
        // Under half the places: the places are named, else the values line up with all of them.
        var sparse = group.Count * 2 < placeCount;
        var values = new double?[sparse ? group.Count : placeCount];
        var flags = new int?[values.Length];
        var gaps = sparse ? new int[group.Count] : null;
        var before = -1;
        for (var i = 0; i < group.Count; i++)
        {
            var (place, of) = group[i];
            if (place == before)
            {
                throw new InvalidDataException($"Repeated observation {of.IndicatorId}/{of.GeoId}/{of.Period}.");
            }

            if (gaps is not null)
            {
                gaps[i] = place - Math.Max(before, 0);
            }

            var at = sparse ? i : place;
            values[at] = of.Value;
            flags[at] = of.Flag is { } flag ? flagAt[flag] : null;
            before = place;
        }

        var first = group[0].Of.Flag;
        object? shared = group.TrueForAll(g => g.Of.Flag == first) ? (first is null ? null : flagAt[first]) : flags;
        return new ObservationSeries(indicator, period, gaps, values, shared);
    }

    private static (List<string> Ids, Dictionary<string, int> At) Ids(IEnumerable<string> ids)
    {
        var list = ids.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        return (list, list.Select((id, i) => (id, i)).ToDictionary(x => x.id, x => x.i, StringComparer.Ordinal));
    }
}
