using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>
/// <c>ro-noise-area</c>: km² of every UAT, county and the country inside the bands of the strategic noise maps. A UAT no band
/// touches has no value, not 0: most roads and all city streets are not mapped, so nothing says it is quiet.
/// </summary>
/// <param name="cache">Keeps the measured areas between builds (<see cref="NoiseAreaMeasure"/>); null: measured every time.</param>
public sealed class NoiseAreaBuilder(IComputeCache? cache = null) : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific, IRareStep
{
    public const string AnyId = "noise_area_km2";
    public const string LoudId = "noise_area_65_km2";
    public const string RoadId = "noise_area_road_km2";
    public const string RailId = "noise_area_railway_km2";
    public const string NightId = "noise_area_night_km2";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        Of(AnyId, "Area with traffic noise of 55 dB or more",
            "How many km² of the place hear main roads, main railways or Otopeni airport at 55 dB or more, on average over the days and nights of a year (Lden). Lower is better: this is the level from which EU law asks for noise maps."),
        Of(LoudId, "Area with traffic noise of 65 dB or more",
            "How many km² of the place hear main roads, main railways or Otopeni airport at 65 dB or more, on average over the days and nights of a year (Lden)."),
        Of(RoadId, "Area with road noise of 55 dB or more",
            "How many km² of the place hear a main road outside cities at 55 dB or more, on average over the days and nights of a year (Lden)."),
        Of(RailId, "Area with railway noise of 55 dB or more",
            "How many km² of the place hear one of the five mapped stretches of main railway at 55 dB or more, on average over the days and nights of a year (Lden)."),
        Of(NightId, "Area with traffic noise of 50 dB or more at night",
            "How many km² of the place hear main roads, main railways or Otopeni airport at 50 dB or more at night, on average over a year (Lnight)."),
    ];

    private static IndicatorDefinition Of(string id, string name, string description) =>
        new(id, name, description, "km²", Aggregation.Sum, 2, Derived, Direction: IndicatorDirection.LowerIsBetter);

    public string DatasetId => "ro-noise-area";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks => new(DatasetId,
        [
            new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [.. IndicatorIds], null, IssueSeverity.Error),
            new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Error),
        ],
        [new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error)], [], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var (polygons, source) = await PlacePolygons.LoadAllAsync(context, ct);
        var files = await NoiseSource.FilesAsync(context.Raw, ct);
        var measure = ReducedCache.GetOrCompute(cache, DatasetId, NoiseAreaMeasure.CacheKey(files.Files, polygons),
            () => NoiseAreaMeasure.Compute(files.Files, polygons, context.Issues, ct), context.Issues);

        var observations = new List<Observation>();
        foreach (var bands in new[] { measure.Day, measure.Night })
        {
            context.Issues.Replay(bands.Issues);
            foreach (var (id, pieces, piecesKm2, inside) in bands.Areas)
            {
                context.Issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture,
                    $"{id}: {inside.Values.Sum():0.0} km² in {inside.Count} UATs, from {pieces} pieces that add up to {piecesKm2:0.0} km² with overlaps."));
                observations.AddRange(PlaceSums.Observations(id, NoiseSource.Period, inside, context.Geography, 4));
            }
        }

        context.RowsRead = measure.Day.Rows + measure.Night.Rows;

        var draft = new DatasetDraft(
            DatasetId,
            "Traffic noise: area per place",
            "How many km² of every municipality, town and commune, of every county and of the country hear main roads, main railways or Otopeni airport loudly. Computed by Clar from the EU's strategic noise maps for the traffic of 2021 (Ministry of Environment) and ANCPI's boundaries.",
            Categories.Environment, ["noise", "roads", "railways", "airport", "uat", "county"],
            [SourceRegistry.MmapNoiseMaps.Id, .. source.SourceIds], TemporalResolution.Snapshot, "Every five years, with the new strategic noise maps",
            Indicators, [.. files.Files.Select(f => f.Url), source.SourceUrl], files.RetrievedAt, files.SourceUpdatedAt is { Length: >= 10 } u ? u[..10] : null,
            [
                "A place without a value is not a quiet place: no mapped road, railway or airport is heard there, or none was mapped.",
                NoiseNotes.WhatIsMissing,
                NoiseNotes.Calculated,
                "An area that hears both a road and a railway counts once in the total and once in each of the two. The noise of Otopeni airport is only in the totals.",
                "It is the area that is counted, not the people: fields beside a motorway count as much as homes.",
                NoiseNotes.NotOfficial,
            ]);
        return new DatasetBuildOutput(draft, observations);
    }
}
