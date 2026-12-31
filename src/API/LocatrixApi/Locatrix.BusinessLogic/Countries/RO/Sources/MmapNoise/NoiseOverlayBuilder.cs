using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>
/// <c>ro-noise-day</c> and <c>ro-noise-night</c>: where main roads, main railways and Otopeni airport are loud, in three
/// classes of 10 dB. The source has one shape per road section and 5 dB band; those of one origin are merged, and where
/// two sections overlap the louder class counts.
/// </summary>
/// <param name="cache">Keeps the merged areas and the tiles between builds (<see cref="NoiseMapCut"/>); null: made every time.</param>
public sealed class NoiseOverlayBuilder(NoiseMetric metric, IComputeCache? cache = null) : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const int MaxTileZoom = 12;

    public string OverlayId => metric.OverlayId;

    /// <summary>GeoJSON simplification in degrees (about 50 m): tiles carry the detail.</summary>
    public double ToleranceDegrees { get; init; } = 0.0005;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var files = await NoiseSource.FilesAsync(context.Raw, ct);
        var night = metric == NoiseMetric.Night;
        var draft = new OverlayDraft(
            OverlayId,
            night ? "Traffic noise at night" : "Traffic noise over the whole day",
            night
                ? "Where main roads, main railways and Otopeni airport are heard at 50 dB or more at night, on average over the year. Calculated from the traffic of 2021 for the EU's strategic noise maps."
                : "Where main roads, main railways and Otopeni airport are heard at 55 dB or more, on average over the days and nights of a year. Calculated from the traffic of 2021 for the EU's strategic noise maps.",
            Categories.Environment,
            OverlayGeometry.Polygon,
            [SourceRegistry.MmapNoiseMaps.Id],
            NoiseSource.Period,
            [
                new OverlayProperty("level", "Noise level", OverlayPropertyKind.Text),
                new OverlayProperty("origin", "Where the noise comes from", OverlayPropertyKind.Text),
                new OverlayProperty("areaKm2", "Area", OverlayPropertyKind.Number, "km²", 2),
            ],
            new OverlayStyle(ColorBy: "level", Categories: metric.Categories),
            [.. files.Files.Select(f => f.Url)],
            files.RetrievedAt,
            files.SourceUpdatedAt,
            [
                night
                    ? "The level is the average of all the nights of a year (Lnight, from 23:00 to 7:00). EU law (Directive 2002/49/EC) asks for maps from 50 dB."
                    : "The level is an average over all the days of a year in which evenings and nights count more (Lden). EU law (Directive 2002/49/EC) asks for maps from 55 dB.",
                NoiseNotes.WhatIsMissing,
                NoiseNotes.Calculated,
                "Clar merges the source's shapes, one for each road section and 5 dB, into three classes. Where two road sections overlap, the louder class is shown. Noise from a road and from a railway in the same place is not added up.",
                NoiseNotes.NotOfficial,
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));
        var cut = NoiseMapCut.GetOrCompute(cache, draft, files, metric, ToleranceDegrees, context.Issues, ct);
        context.RowsRead = cut.Rows;
        context.Issues.Info("overlay.groups", string.Join(", ", cut.Features
            .GroupBy(f => (Origin: (string)f.Properties["origin"]!, Level: (string)f.Properties["level"]!)).OrderBy(g => g.Key)
            .Select(g => string.Create(CultureInfo.InvariantCulture, $"{g.Key.Origin} {g.Key.Level}: {g.Count()} areas, {g.Sum(f => (double)f.Properties["areaKm2"]!):0.0} km²"))));
        return cut.Output(draft);
    }
}

/// <summary>What the noise layers and the dataset both have to say.</summary>
internal static class NoiseNotes
{
    public const string WhatIsMissing =
        "Not on the map does not mean quiet. Only the busiest roads outside cities, five stretches of main railway and Otopeni airport are mapped here. City streets, other roads, trams, factories and other airports are not.";

    public const string Calculated =
        "The noise is calculated from the traffic of 2021, not measured. The ministry plans new maps in 2027, for the traffic of 2026.";

    public const string NotOfficial =
        "Modified by Clar: shapes are merged, simplified by about 3 m and converted from ETRS89 / LAEA Europe (EPSG:3035). This is not the official version of the data; use the source for it.";
}
