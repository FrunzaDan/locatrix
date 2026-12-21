using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>One indicator's values at one level and period, by place index: NaN where a place has none, its flag or null.</summary>
public sealed class PeriodValues(int places)
{
    public double[] Values { get; } = Enumerable.Repeat(double.NaN, places).ToArray();

    public string?[] Flags { get; } = new string?[places];
}

/// <summary>What <see cref="GapsSeriesReader.Read"/> found in a dataset published per year.</summary>
/// <param name="Coverage">(indicator, level) → the periods the manifest lists, as the web app's outline reads them.</param>
/// <param name="Values">(indicator, level, period) → the values of the places of the level.</param>
public sealed record GapsSeriesRead(
    IReadOnlyDictionary<(string Indicator, string Level), IReadOnlyList<string>> Coverage,
    IReadOnlyDictionary<(string Indicator, string Level, string Period), PeriodValues> Values,
    int FilesRead,
    long BytesRead);

/// <summary>
/// Reads every value of the wanted indicators of a dataset published per year (ADR-0009, 2026-12-03 amendment) with its
/// flag: the manifest's coverage and every yearly file. A dataset published as one file is not read (null): the web app
/// loads it whole for any period, so a series file would save nothing.
/// </summary>
public static class GapsSeriesReader
{
    /// <param name="placeOf">geo id → (level, place index at that level); null for places of a level not read.</param>
    /// <param name="placeCounts">level → its number of places.</param>
    public static GapsSeriesRead? Read(
        IArtifactStore store, string observationsPath, IReadOnlySet<string> indicators,
        Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(observationsPath);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(placeOf);
        ArgumentNullException.ThrowIfNull(placeCounts);
        var bytes = store.Read(observationsPath) ?? throw new FileNotFoundException($"Published observations not found: {observationsPath}");
        var values = new Dictionary<(string, string, string), PeriodValues>();
        // One file: nothing is wanted of it, so its series are skipped unread.
        var root = ObservationDecoder.Read(bytes, observationsPath, (_, _) => false, _ => { });
        if (root.Parts is not { } parts)
        {
            return null;
        }

        var coverage = root.Coverage
            .Where(c => indicators.Contains(c.Key.Indicator) && placeCounts.ContainsKey(c.Key.Level))
            .ToDictionary(c => c.Key, c => c.Value);
        var filesRead = 1;
        long bytesRead = bytes.Length;
        foreach (var (_, path) in parts)
        {
            var partBytes = store.Read(path) ?? throw new FileNotFoundException($"Published yearly file not found: {path}");
            ObservationDecoder.Read(partBytes, path, (indicator, _) => indicators.Contains(indicator), block => Collect(block, placeOf, placeCounts, values));
            filesRead++;
            bytesRead += partBytes.Length;
        }

        return new GapsSeriesRead(coverage, values, filesRead, bytesRead);
    }

    private static void Collect(
        ObservationBlock block, Func<string, (string Level, int Index)?> placeOf, IReadOnlyDictionary<string, int> placeCounts,
        Dictionary<(string, string, string), PeriodValues> collected)
    {
        for (var i = 0; i < block.Count; i++)
        {
            if (placeOf(block.Place(i)) is not { } place)
            {
                continue;
            }

            var key = (block.Indicator, place.Level, block.Period);
            if (!collected.TryGetValue(key, out var at))
            {
                collected[key] = at = new PeriodValues(placeCounts[place.Level]);
            }

            at.Values[place.Index] = block.Value(i);
            at.Flags[place.Index] = block.Flag(i);
        }
    }
}
