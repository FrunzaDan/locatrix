using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>Works out each place's population band from the published values (ADR-0037).</summary>
internal sealed class PlaceBandReader(IArtifactStore store)
{
    /// <summary>
    /// The population band of each place (ADR-0037): for a level with at least <see cref="PopulationBands.MinimumPlaces"/>
    /// places, the first of the pack's population indicators with values at the level, cut in its latest period there.
    /// </summary>
    public BandIndex? Read(PlaceFilesInput input, List<DatasetInfo> datasets, List<GeoEntity> places, Dictionary<string, int> placeIndex, IssueLog issues)
    {
        var index = new BandIndex(places.Count);
        var read = new Dictionary<string, PublishedValues>(StringComparer.Ordinal);
        foreach (var level in places.Select(p => p.Level).Distinct())
        {
            if (places.Count(p => p.Level == level) < PopulationBands.MinimumPlaces)
            {
                continue;
            }

            foreach (var reference in input.PopulationIndicators)
            {
                var dataset = datasets.FirstOrDefault(d => d.Id == reference.DatasetId);
                var indicator = dataset?.Indicators.Select((i, n) => (i.Id, n)).FirstOrDefault(i => i.Id == reference.IndicatorId);
                if (dataset is null || indicator is not { Id: not null } found || !dataset.GeoLevels.Contains(level))
                {
                    continue;
                }

                if (!read.TryGetValue(dataset.Id, out var values))
                {
                    try
                    {
                        read[dataset.Id] = values = PublishedValues.Read(store, dataset, placeIndex);
                    }
                    catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException)
                    {
                        issues.Error("places.read_failed", $"{dataset.Id}: {ex.Message}; place files not written.");
                        return null;
                    }
                }

                var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
                var rows = Enumerable.Range(0, values.Count)
                    .Where(r => values.Indicator(r) == found.n && places[values.Place(r)].Level == level
                                && !(values.Flags[values.Flag(r)] is { } flag && gapCodes.Contains(flag)))
                    .ToList();
                if (rows.Count == 0)
                {
                    continue;
                }

                // The pack's list is only an order of preference (ADR-0057): each entry must be a population by concept.
                if (dataset.Indicators[found.n].Concept is not (IndicatorConcept.PopulationResident or IndicatorConcept.PopulationDomicile))
                {
                    issues.Warning("places.band_concept", $"{dataset.Id}/{found.Id} bands places by population but carries no population concept (ADR-0057).");
                }

                var period = rows.Max(values.Period);
                var cut = PopulationBands.Cut([.. rows.Where(r => values.Period(r) == period).Select(r => (places[values.Place(r)].Id, values.Value(r)))]);
                foreach (var (id, band) in cut)
                {
                    index.Set(placeIndex[id], new PopulationBand(dataset.Id, found.Id, values.Periods[period], band.Index, PopulationBands.Of, band.From, band.To, band.Count));
                }

                issues.Info("places.bands", $"{level}: {cut.Count} of {places.Count(p => p.Level == level)} places in {PopulationBands.Of} population bands by {dataset.Id}/{found.Id}, {values.Periods[period]}.");
                break;
            }
        }

        return index;
    }
}
