using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>Turns one dataset's published values into each place's entry for it.</summary>
internal static class PlaceDatasetEntries
{
    /// <summary>
    /// Adds one dataset to every place with a value: its periods, each indicator's values and flags lined up with them, and
    /// the latest value's rank among the level's places in that period.
    /// </summary>
    internal static void Add(
        DatasetInfo dataset, PublishedValues values, List<GeoEntity> places, string[] levelOf, int country, BandIndex bands,
        List<byte[]>[] entries, HashSet<string>[] withValues, int buildYear)
    {
        var n = values.Count;
        if (n == 0)
        {
            return;
        }

        var placeCount = places.Count;
        var periodCount = values.Periods.Count;
        var indicatorCount = dataset.Indicators.Count;
        var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var isGap = values.Flags.Select(f => f is not null && gapCodes.Contains(f)).ToArray();
        // A small group's value (ADR-0103) is a measured one, but no rank counts it.
        var smallCodes = (dataset.Flags ?? []).Where(f => f.SmallGroup == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var isUnranked = values.Flags.Select((f, i) => isGap[i] || (f is not null && smallCodes.Contains(f))).ToArray();

        // The latest period of each place and indicator; for a modelled indicator (ADR-0041) the period of the place's
        // values that contains the build year, else the nearest later one (never simply its last period).
        var latestPeriod = new int[indicatorCount * placeCount];
        Array.Fill(latestPeriod, -1);
        var modelled = dataset.Indicators.Select(ModelledPeriods.IsModelled).ToArray();
        var modelledPeriods = modelled.Any(m => m) ? new List<int>?[indicatorCount * placeCount] : null;
        for (var r = 0; r < n; r++)
        {
            var cell = (values.Indicator(r) * placeCount) + values.Place(r);
            if (modelled[values.Indicator(r)])
            {
                (modelledPeriods![cell] ??= []).Add(values.Period(r));
                continue;
            }

            latestPeriod[cell] = Math.Max(latestPeriod[cell], values.Period(r));
        }

        if (modelledPeriods is not null)
        {
            for (var cell = 0; cell < modelledPeriods.Length; cell++)
            {
                if (modelledPeriods[cell] is { } own)
                {
                    own.Sort();
                    latestPeriod[cell] = own[ModelledPeriods.DefaultIndex([.. own.Select(p => values.Periods[p])], buildYear)];
                }
            }
        }

        // Ranks: rows grouped by indicator and period; within a group, the peers are the places of the same level.
        var latest = new PlaceLatest?[indicatorCount * placeCount];
        var byPeriod = SortedRows(n, r => ((long)values.Indicator(r) * periodCount) + values.Period(r));
        foreach (var (start, end) in Groups(byPeriod, r => ((long)values.Indicator(r) * periodCount) + values.Period(r)))
        {
            var first = byPeriod[start];
            var indicatorIndex = values.Indicator(first);
            var period = values.Period(first);
            var indicator = dataset.Indicators[indicatorIndex];
            var rows = byPeriod[start..end];
            if (!rows.Any(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
            {
                continue;
            }

            var countryAt = country < 0 ? -1 : Array.FindIndex(rows, r => values.Place(r) == country);
            var countryRow = countryAt < 0 ? -1 : rows[countryAt];
            foreach (var atLevel in rows.GroupBy(r => levelOf[values.Place(r)], StringComparer.Ordinal))
            {
                var measured = atLevel.Where(r => !isUnranked[values.Flag(r)]).ToList();
                // A total's ranks stay highest first (ADR-0097): the web app's rankDirection.
                var direction = indicator.Aggregation == Aggregation.Sum ? null : indicator.Direction;
                var table = new RankTable(measured.Select(values.Value), direction);
                var bandTables = measured
                    .Where(r => bands.IndexOf(values.Place(r)) > 0)
                    .GroupBy(r => bands.IndexOf(values.Place(r)))
                    .ToDictionary(g => g.Key, g => new RankTable(g.Select(values.Value), direction));
                // Sensitive and categorical indicators (ADR-0048) and band edges (ADR-0041) get no rank, percentile or
                // band rank; codes no average.
                var ranked = PlaceRankPolicy.IsRanked(indicator, dataset.Indicators);
                var average = table.Mean is { } mean && !PlaceRankPolicy.IsCategorical(indicator)
                    ? Math.Round(mean, Math.Min(15, indicator.Decimals + 2), MidpointRounding.AwayFromZero)
                    : (double?)null;
                foreach (var r in atLevel.Where(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
                {
                    var place = values.Place(r);
                    var value = values.Value(r);
                    var unranked = isUnranked[values.Flag(r)];
                    int? rank = unranked || !ranked ? null : table.RankOf(value);
                    int? tied = rank is null ? null : table.TiedWith(value) is > 0 and var t ? t : null;
                    var band = ranked ? bands.IndexOf(place) : 0;
                    var bandTable = band > 0 ? bandTables.GetValueOrDefault(band) : null;
                    latest[(indicatorIndex * placeCount) + place] = new PlaceLatest(
                        values.Periods[period], value, values.Flags[values.Flag(r)], rank, table.Count, RankTable.Percentile(rank, table.Count, tied ?? 0), tied,
                        band > 0 && !unranked ? bandTable?.RankOf(value) : null,
                        band > 0 ? bandTable?.Count ?? 0 : null,
                        countryRow >= 0 ? values.Value(countryRow) : null,
                        countryRow >= 0 ? values.Flags[values.Flag(countryRow)] : null,
                        average);
                }
            }
        }

        // Series: rows grouped by place, then indicator, periods ascending.
        var byPlace = SortedRows(n, r => (((long)values.Place(r) * indicatorCount) + values.Indicator(r)) * periodCount + values.Period(r));
        foreach (var (start, end) in Groups(byPlace, r => values.Place(r)))
        {
            var place = values.Place(byPlace[start]);
            var rows = byPlace[start..end];
            var periods = rows.Select(values.Period).Distinct().Order().ToArray();
            var column = new Dictionary<int, int>();
            for (var i = 0; i < periods.Length; i++)
            {
                column[periods[i]] = i;
            }

            var indicators = new List<PlaceIndicator>();
            foreach (var group in rows.GroupBy(values.Indicator))
            {
                var series = new double?[periods.Length];
                var flags = new string?[periods.Length];
                foreach (var r in group)
                {
                    series[column[values.Period(r)]] = values.Value(r);
                    flags[column[values.Period(r)]] = values.Flags[values.Flag(r)];
                }

                indicators.Add(new PlaceIndicator(
                    dataset.Indicators[group.Key].Id, series, flags.Any(f => f is not null) ? flags : null,
                    latest[(group.Key * placeCount) + place]));
            }

            var entry = new PlaceDataset(dataset.Id, dataset.Version, [.. periods.Select(p => values.Periods[p])], indicators);
            entries[place].Add(JsonSerializer.SerializeToUtf8Bytes(entry, PlaceFileJson.Compact));
            withValues[place].Add(dataset.Id);
        }
    }

    /// <summary>Row numbers 0…n−1 sorted by a key (stable for equal keys).</summary>
    private static int[] SortedRows(int n, Func<int, long> key)
    {
        var rows = Enumerable.Range(0, n).ToArray();
        var keys = rows.Select(key).ToArray();
        Array.Sort(keys, rows);
        return rows;
    }

    /// <summary>The runs of equal keys in sorted rows, as [start, end).</summary>
    private static IEnumerable<(int Start, int End)> Groups(int[] sorted, Func<int, long> key)
    {
        var start = 0;
        for (var i = 1; i <= sorted.Length; i++)
        {
            if (i == sorted.Length || key(sorted[i]) != key(sorted[start]))
            {
                yield return (start, i);
                start = i;
            }
        }
    }
}
