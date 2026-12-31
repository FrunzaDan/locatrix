using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// One dataset's published observations in compact columns (ADR-0037): indexes into the dataset's indicators, the
/// country's places, its periods (ascending, ordinal) and flags, plus the value. Read file by file (the one file, or each
/// yearly part a manifest lists), so the place step never holds more than one dataset (the CLI's heap is capped at 3 GiB).
/// </summary>
public sealed class PublishedValues
{
    private readonly List<int> _indicator = [];
    private readonly List<int> _place = [];
    private readonly List<int> _period = [];
    private readonly List<double> _value = [];
    private readonly List<int> _flag = [];

    /// <summary>Number of values.</summary>
    public int Count => _value.Count;

    /// <summary>Index into the dataset's indicators (catalog order).</summary>
    public int Indicator(int row) => _indicator[row];

    /// <summary>Index into the places the reader was given.</summary>
    public int Place(int row) => _place[row];

    /// <summary>Index into <see cref="Periods"/>.</summary>
    public int Period(int row) => _period[row];

    public double Value(int row) => _value[row];

    /// <summary>Index into <see cref="Flags"/>; 0 = no flag.</summary>
    public int Flag(int row) => _flag[row];

    /// <summary>The periods with a value, ascending (ordinal, as the web app sorts them).</summary>
    public IReadOnlyList<string> Periods { get; private set; } = [];

    /// <summary>The flag codes; index 0 is no flag (null).</summary>
    public IReadOnlyList<string?> Flags { get; private set; } = [null];

    /// <summary>Values of an indicator the catalog does not list, by indicator id (left out, reported by the caller).</summary>
    public IReadOnlyDictionary<string, int> UnknownIndicators { get; private set; } = new Dictionary<string, int>();

    /// <summary>Values of a place the geography does not have, by place id (left out, reported by the caller).</summary>
    public IReadOnlyDictionary<string, int> UnknownPlaces { get; private set; } = new Dictionary<string, int>();

    /// <summary>
    /// Reads a dataset's published observations (<see cref="ObservationDecoder"/>) from the file the catalog entry names, or
    /// from every part its manifest lists (ADR-0009, 2026-12-03 amendment), each file's in its own order: by indicator, period
    /// and place. A missing file or an unexpected layout throws.
    /// </summary>
    /// <param name="places">The country's place ids → their index.</param>
    public static PublishedValues Read(IArtifactStore store, DatasetInfo dataset, IReadOnlyDictionary<string, int> places)
    {
        ArgumentNullException.ThrowIfNull(store);
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(places);
        var result = new PublishedValues();
        var indicators = dataset.Indicators.Select((i, n) => (i.Id, n)).ToDictionary(x => x.Id, x => x.n, StringComparer.Ordinal);
        var periods = new Dictionary<string, int>(StringComparer.Ordinal);
        var flags = new Dictionary<string, int>(StringComparer.Ordinal);
        var unknownIndicators = new Dictionary<string, int>(StringComparer.Ordinal);
        var unknownPlaces = new Dictionary<string, int>(StringComparer.Ordinal);

        ObservationsReader.ReadFiles(store, dataset.ObservationsPath, (bytes, path) =>
        {
            // The file's own lists, looked up once each: its places' indexes (-1: not in the geography) and its flags'.
            int[]? placeOf = null;
            int[] flagOf = [];
            return ObservationDecoder.Read(bytes, path, null, block =>
            {
                if (!indicators.TryGetValue(block.Indicator, out var indicator))
                {
                    unknownIndicators[block.Indicator] = unknownIndicators.GetValueOrDefault(block.Indicator) + block.Count;
                    return;
                }

                if (placeOf is null)
                {
                    placeOf = [.. block.PlaceIds.Select(id => places.TryGetValue(id, out var place) ? place : -1)];
                    flagOf = [.. block.FlagCodes.Select(code => IndexOf(flags, code) + 1)];
                }

                var period = -1;
                for (var i = 0; i < block.Count; i++)
                {
                    if (placeOf[block.PlaceAt[i]] is var place && place < 0)
                    {
                        unknownPlaces[block.Place(i)] = unknownPlaces.GetValueOrDefault(block.Place(i)) + 1;
                        continue;
                    }

                    // Only a period with a value of a place that is kept is one of the dataset's.
                    period = period < 0 ? IndexOf(periods, block.Period) : period;
                    result._indicator.Add(indicator);
                    result._place.Add(place);
                    result._period.Add(period);
                    result._value.Add(block.Value(i));
                    result._flag.Add(block.FlagAt[i] is >= 0 and var flag ? flagOf[flag] : 0);
                }
            });
        });

        // Periods ascending (ordinal), and the rows' period indexes renumbered to match.
        var ordered = periods.Keys.Order(StringComparer.Ordinal).ToList();
        var renumber = new int[ordered.Count];
        for (var i = 0; i < ordered.Count; i++)
        {
            renumber[periods[ordered[i]]] = i;
        }

        for (var r = 0; r < result._period.Count; r++)
        {
            result._period[r] = renumber[result._period[r]];
        }

        result.Periods = ordered;
        result.Flags = [null, .. flags.OrderBy(f => f.Value).Select(f => f.Key)];
        result.UnknownIndicators = unknownIndicators;
        result.UnknownPlaces = unknownPlaces;
        return result;
    }

    /// <summary>The index of an id, the next one when it is new.</summary>
    private static int IndexOf(Dictionary<string, int> ids, string id)
    {
        if (!ids.TryGetValue(id, out var index))
        {
            ids[id] = index = ids.Count;
        }

        return index;
    }
}
