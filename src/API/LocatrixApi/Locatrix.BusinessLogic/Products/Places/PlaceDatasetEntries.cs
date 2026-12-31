using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>Turns one dataset's published values into each place's entry for it.</summary>
internal static class PlaceDatasetEntries
{
    /// <summary>
    /// One dataset's entry for each place, serialised; null for a place without a value: its periods, each indicator's values
    /// and flags lined up with them, and the latest value's rank among the level's places in that period.
    /// </summary>
    internal static byte[]?[] Of(
        DatasetInfo dataset, PublishedValues values, string[] levelOf, int country, BandIndex bands, int buildYear, CancellationToken ct)
    {
        var n = values.Count;
        var placeCount = levelOf.Length;
        var entries = new byte[]?[placeCount];
        if (n == 0)
        {
            return entries;
        }

        var options = new ParallelOptions { CancellationToken = ct };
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

        // Ranks: rows grouped by indicator and period; within a group, the peers are the places of the same level. A place
        // and indicator have one latest period, so no two groups write the same element.
        var latest = new PlaceLatest?[indicatorCount * placeCount];
        var (byPeriod, periodStarts) = Grouped([.. Enumerable.Range(0, n)], indicatorCount * periodCount, r => (values.Indicator(r) * periodCount) + values.Period(r));
        Parallel.For(0, indicatorCount * periodCount, options, group =>
        {
            var (indicatorIndex, period) = Math.DivRem(group, periodCount);
            var indicator = dataset.Indicators[indicatorIndex];
            var rows = byPeriod[periodStarts[group]..periodStarts[group + 1]];
            if (!rows.Any(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
            {
                return;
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
        });

        // Series: rows grouped by place; within a place they stay by indicator, then period, as grouped above.
        var (byPlace, placeStarts) = Grouped(byPeriod, placeCount, values.Place);
        Parallel.For(0, placeCount, options, place =>
        {
            var rows = byPlace[placeStarts[place]..placeStarts[place + 1]];
            if (rows.Length == 0)
            {
                return;
            }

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
            entries[place] = JsonSerializer.SerializeToUtf8Bytes(entry, PlaceFileJson.Compact);
        });
        return entries;
    }

    /// <summary>
    /// The rows put group by group, in the order they come within each: group g is at [Starts[g], Starts[g + 1]) of Rows.
    /// </summary>
    private static (int[] Rows, int[] Starts) Grouped(int[] rows, int groups, Func<int, int> groupOf)
    {
        var starts = new int[groups + 1];
        foreach (var r in rows)
        {
            starts[groupOf(r) + 1]++;
        }

        for (var g = 0; g < groups; g++)
        {
            starts[g + 1] += starts[g];
        }

        var next = starts[..groups];
        var grouped = new int[rows.Length];
        foreach (var r in rows)
        {
            grouped[next[groupOf(r)]++] = r;
        }

        return (grouped, starts);
    }
}
