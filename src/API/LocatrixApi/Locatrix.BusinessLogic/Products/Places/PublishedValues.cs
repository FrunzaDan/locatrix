using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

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
    /// from every part its manifest lists (ADR-0009, 2026-12-03 amendment), each file's sorted by indicator, place and
    /// period. A missing file or an unexpected layout throws.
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

        void Add(Observation o)
        {
            if (!indicators.TryGetValue(o.IndicatorId, out var indicator))
            {
                unknownIndicators[o.IndicatorId] = unknownIndicators.GetValueOrDefault(o.IndicatorId) + 1;
                return;
            }

            if (!places.TryGetValue(o.GeoId, out var place))
            {
                unknownPlaces[o.GeoId] = unknownPlaces.GetValueOrDefault(o.GeoId) + 1;
                return;
            }

            if (!periods.TryGetValue(o.Period, out var period))
            {
                periods[o.Period] = period = periods.Count;
            }

            var flag = 0;
            if (o.Flag is { } code && !flags.TryGetValue(code, out flag))
            {
                flags[code] = flag = flags.Count + 1;
            }

            result._indicator.Add(indicator);
            result._place.Add(place);
            result._period.Add(period);
            result._value.Add(o.Value);
            result._flag.Add(flag);
        }

        var ofFile = new List<Observation>();
        ObservationsReader.ReadFiles(store, dataset.ObservationsPath, (bytes, path) =>
        {
            ofFile.Clear();
            var read = ObservationDecoder.ReadObservations(bytes, path, ofFile);
            ofFile.ForEach(Add);
            return read;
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
}
