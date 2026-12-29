using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>
/// <c>ro-noise-day</c> and <c>ro-noise-night</c>: where main roads, main railways and Otopeni airport are loud, in three
/// classes of 10 dB. The source has one shape per road section and 5 dB band; those of one origin are merged, and where
/// two sections overlap the louder class counts.
/// </summary>
public sealed class NoiseOverlayBuilder(NoiseMetric metric) : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const int MaxTileZoom = 12;

    /// <summary>Pieces smaller than this (m²) are crumbs of the merging, not drawn.</summary>
    public const double SmallestPiece = 1000;

    public string OverlayId => metric.OverlayId;

    /// <summary>GeoJSON simplification in degrees (about 50 m): tiles carry the detail.</summary>
    public double ToleranceDegrees { get; init; } = 0.0005;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var bands = await NoiseSource.LoadAsync(context.Raw, context.Issues, metric, ct);
        context.RowsRead = bands.Rows;
        var features = Features(bands.Pieces, metric, ToleranceDegrees, ct);
        context.Issues.Info("overlay.groups", string.Join(", ", features
            .GroupBy(f => (Origin: (string)f.Properties["origin"]!, Level: (string)f.Properties["level"]!)).OrderBy(g => g.Key)
            .Select(g => string.Create(CultureInfo.InvariantCulture, $"{g.Key.Origin} {g.Key.Level}: {g.Count()} areas, {g.Sum(f => (double)f.Properties["areaKm2"]!):0.0} km²"))));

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
            bands.SourceUrls,
            bands.RetrievedAt,
            bands.SourceUpdatedAt,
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
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The areas to draw: per origin and class, what is in that class and in no louder one, piece by piece. Public for tests.</summary>
    public static List<OverlayFeature> Features(IReadOnlyList<NoisePiece> pieces, NoiseMetric metric, double toleranceDegrees, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(pieces);
        ArgumentNullException.ThrowIfNull(metric);
        var labels = metric.Categories.ToDictionary(c => c.Value, c => c.Label, StringComparer.Ordinal);
        var features = new List<OverlayFeature>();
        foreach (var origin in pieces.GroupBy(p => p.Origin).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            Geometry? louder = null;
            foreach (var from in metric.Classes.Reverse())
            {
                ct.ThrowIfCancellationRequested();
                var here = origin.Where(p => p.From >= from && p.From < from + 10 || from == metric.Classes[^1] && p.From >= from).SelectMany(p => PlacePolygons.Areas(p.Area)).ToList();
                if (here.Count == 0)
                {
                    continue;
                }

                var merged = PlacePolygons.Merge(here);
                var only = louder is null ? merged : OverlayNGRobust.Overlay(merged, louder, SpatialFunction.Difference);
                louder = louder is null ? merged : PlacePolygons.Merge([.. PlacePolygons.Areas(louder), .. PlacePolygons.Areas(merged)]);
                var n = 0;
                foreach (var area in PlacePolygons.Areas(only).Where(p => p.Area >= SmallestPiece).OrderByDescending(p => p.Area).ThenBy(p => p.EnvelopeInternal.MinX).ThenBy(p => p.EnvelopeInternal.MinY))
                {
                    var shape = Laea3035.Unproject(area);
                    var level = NoiseMetric.ClassId(from);
                    features.Add(new OverlayFeature($"{origin.Key}-{from}-{++n}", labels[level], Simplify(shape, toleranceDegrees),
                        new Dictionary<string, object?>
                        {
                            ["level"] = level,
                            ["origin"] = origin.Key,
                            ["areaKm2"] = Math.Round(area.Area / 1_000_000, 3, MidpointRounding.AwayFromZero),
                        }, DetailGeometry: shape));
                }
            }
        }

        // Quiet classes first, so the loud ones are drawn on top.
        return [.. features.OrderBy(f => (string)f.Properties["level"]!, StringComparer.Ordinal)];
    }

    private static Geometry Simplify(Geometry shape, double toleranceDegrees) =>
        toleranceDegrees > 0 && TopologyPreservingSimplifier.Simplify(shape, toleranceDegrees) is Polygon { IsEmpty: false, IsValid: true } simple ? simple : shape;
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
