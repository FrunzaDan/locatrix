using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>What the three layers of water bodies have in common.</summary>
internal static class WaterStatusLayers
{
    public const string AboutStatus =
        "Ecological status says how healthy the life in the water is, on the EU's five classes: high, good, moderate, poor and bad. EU law (Directive 2000/60/EC) asks for good status or better. For waters much changed or made by people it is the ecological potential: how close they are to the best such a water can be.";

    public const string AboutYears =
        "The statuses are from Romania's third report to the European Commission. Most rest on the years 2018 to 2020, some on single years from 2015 on. They say nothing of what happened since.";

    public const string AboutConfidence =
        "Not every water body was measured: some statuses are carried over from similar waters or are an expert's judgement. \"How sure the status is\" is the report's own rating.";

    public const string AboutProjection =
        "The source is in the Stereo70 grid (EPSG:3844); Clar converts it to WGS 84 with the EPSG transformation 15995 (accuracy about 3 m).";

    public static OverlayProperty Chemical { get; } = new("chemical", "Chemical status", OverlayPropertyKind.Text);

    public static OverlayProperty Ecological { get; } = new("ecological", "Ecological status", OverlayPropertyKind.Text);

    public static OverlayProperty Confidence { get; } = new("confidence", "How sure the status is", OverlayPropertyKind.Text);

    public static OverlayProperty Kind { get; } = new("kind", "Kind of water body", OverlayPropertyKind.Text);

    public static OverlayProperty Code { get; } = new("code", "EU code", OverlayPropertyKind.Text);

    public static double? Rounded(double? value, int decimals) =>
        value is > 0 and var v ? Math.Round(v, decimals, MidpointRounding.AwayFromZero) : null;

    public static string? Latest(string? a, string? b) => string.CompareOrdinal(a, b) >= 0 ? a : b;

    /// <summary>"Good: 1,234, Moderate: 56" for the build report.</summary>
    public static void ReportClasses(IssueLog issues, IReadOnlyList<OverlayCategory> classes, IEnumerable<string?> values)
    {
        var counts = values.GroupBy(v => v ?? "").ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        issues.Info("overlay.groups", string.Join(", ", classes.Select(c => $"{c.Label}: {counts.GetValueOrDefault(c.Value)}")) + $", not stated: {counts.GetValueOrDefault("")}");
    }
}

/// <summary>
/// <c>ro-river-status</c>: the river water bodies of Romania's report under the Water Framework Directive, coloured by
/// ecological status (dark red worst, dark green best, ADR-0140). Tiles are cut from the source lines.
/// </summary>
public sealed class RiverStatusOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const string FileName = "corpuriapasuprafatalinie.zip";
    public const string ShapeName = "CorpuriApaSuprafataLinie";
    public const int MaxTileZoom = 10;

    public string OverlayId => "ro-river-status";

    /// <summary>Simplification while reading, in metres: under half a tile unit at <see cref="MaxTileZoom"/>.</summary>
    public double ReadToleranceMetres { get; init; } = 3;

    /// <summary>GeoJSON simplification in degrees (about 150 m).</summary>
    public double ToleranceDegrees { get; init; } = 0.0015;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var table = await WaterStatus.SurfaceAsync(context.Raw, context.Issues, ct);
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, WaterStatus.ZonesPackage, FileName, ShapeName, ReadToleranceMetres, ct);
        context.RowsRead = layer.Records.Count;
        var bodies = WaterStatus.Join(layer, table, context.Issues);
        WaterStatusLayers.ReportClasses(context.Issues, WaterStatus.EcologicalClasses, bodies.Select(b => b.Status.Ecological));

        // Longer rivers first, so the short ones are drawn on top of them.
        var features = bodies
            .Select(b => (b.Shape, b.Status, Km: WaterStatusLayers.Rounded(AnarHydrography.Number(b.Shape.Attributes, "st_length_") / 1000, 1)))
            .OrderByDescending(b => b.Km ?? 0).ThenBy(b => b.Status.Code, StringComparer.Ordinal)
            .Select(b => new OverlayFeature(b.Status.Code, WaterStatus.Name(b.Shape, b.Status.Code), AnarHydrography.Simplify(b.Shape.Geometry!, ToleranceDegrees),
                new Dictionary<string, object?>
                {
                    ["ecological"] = b.Status.Ecological,
                    ["confidence"] = b.Status.EcologicalConfidence,
                    ["chemical"] = b.Status.Chemical,
                    ["kind"] = b.Status.Kind,
                    ["lengthKm"] = b.Km,
                    ["code"] = b.Status.Code,
                }, DetailGeometry: b.Shape.Geometry))
            .ToList();

        var draft = new OverlayDraft(
            OverlayId,
            "Rivers by ecological status",
            "How healthy Romania's rivers are, as the water authority (ANAR) reported to the European Commission. Each line is a stretch of river, or a small river with its tributaries, that was judged as one.",
            Categories.Environment,
            OverlayGeometry.Line,
            [SourceRegistry.AnarWaterStatus.Id],
            WaterStatus.Period,
            [
                WaterStatusLayers.Ecological,
                WaterStatusLayers.Confidence,
                WaterStatusLayers.Chemical,
                WaterStatusLayers.Kind,
                new OverlayProperty("lengthKm", "Length as mapped", OverlayPropertyKind.Number, "km", 1),
                WaterStatusLayers.Code,
            ],
            new OverlayStyle(ColorBy: "ecological", Categories: WaterStatus.Used(WaterStatus.EcologicalClasses, bodies.Select(b => b.Status.Ecological))),
            [table.SourceUrl, layer.SourceUrl],
            layer.RetrievedAt,
            WaterStatusLayers.Latest(layer.SourceUpdatedAt, table.SourceUpdatedAt),
            [
                WaterStatusLayers.AboutStatus,
                WaterStatusLayers.AboutYears,
                WaterStatusLayers.AboutConfidence,
                "A class that no water has in the report is not in the legend.",
                "The map draws vector tiles cut from the source lines, simplified by Clar to one tile unit (about 7 m on the ground at zoom 10, the most detailed level; coarser when zoomed out). The downloadable GeoJSON is simplified to about 150 m; use the source for exact courses.",
                WaterStatusLayers.AboutProjection,
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));
        return new OverlayBuildOutput(draft, features);
    }
}

/// <summary><c>ro-lake-status</c>: the lakes, coastal and transitional waters of the same report, coloured by ecological status.</summary>
public sealed class LakeStatusOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const string FileName = "corpuriapasuprafata.zip";
    public const string ShapeName = "CorpuriApaSuprafata";
    public const int MaxTileZoom = 11;

    public string OverlayId => "ro-lake-status";

    /// <summary>GeoJSON simplification in degrees (about 20 m), as for the lakes of the water cadastre.</summary>
    public double ToleranceDegrees { get; init; } = 0.0002;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var table = await WaterStatus.SurfaceAsync(context.Raw, context.Issues, ct);
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, WaterStatus.ZonesPackage, FileName, ShapeName, 0, ct);
        context.RowsRead = layer.Records.Count;
        var bodies = WaterStatus.Join(layer, table, context.Issues);
        WaterStatusLayers.ReportClasses(context.Issues, WaterStatus.EcologicalClasses, bodies.Select(b => b.Status.Ecological));
        var features = bodies
            .OrderByDescending(b => b.Shape.Geometry!.Area).ThenBy(b => b.Status.Code, StringComparer.Ordinal)
            .Select(b => new OverlayFeature(b.Status.Code, WaterStatus.Name(b.Shape, b.Status.Code), AnarHydrography.Simplify(b.Shape.Geometry!, ToleranceDegrees),
                new Dictionary<string, object?>
                {
                    ["ecological"] = b.Status.Ecological,
                    ["confidence"] = b.Status.EcologicalConfidence,
                    ["chemical"] = b.Status.Chemical,
                    ["water"] = b.Status.Water,
                    ["kind"] = b.Status.Kind,
                    ["areaKm2"] = WaterStatusLayers.Rounded(AnarHydrography.Number(b.Shape.Attributes, "st_area_sh") / 1_000_000, 2),
                    ["code"] = b.Status.Code,
                }, DetailGeometry: b.Shape.Geometry))
            .ToList();

        var draft = new OverlayDraft(
            OverlayId,
            "Lakes and coastal waters by ecological status",
            "How healthy Romania's lakes, reservoirs and coastal waters are, as the water authority (ANAR) reported to the European Commission.",
            Categories.Environment,
            OverlayGeometry.Polygon,
            [SourceRegistry.AnarWaterStatus.Id],
            WaterStatus.Period,
            [
                WaterStatusLayers.Ecological,
                WaterStatusLayers.Confidence,
                WaterStatusLayers.Chemical,
                new OverlayProperty("water", "Kind of water", OverlayPropertyKind.Text),
                WaterStatusLayers.Kind,
                new OverlayProperty("areaKm2", "Surface area", OverlayPropertyKind.Number, "km²", 2),
                WaterStatusLayers.Code,
            ],
            new OverlayStyle(ColorBy: "ecological", Categories: WaterStatus.Used(WaterStatus.EcologicalClasses, bodies.Select(b => b.Status.Ecological))),
            [table.SourceUrl, layer.SourceUrl],
            layer.RetrievedAt,
            WaterStatusLayers.Latest(layer.SourceUpdatedAt, table.SourceUpdatedAt),
            [
                WaterStatusLayers.AboutStatus,
                WaterStatusLayers.AboutYears,
                WaterStatusLayers.AboutConfidence,
                "Only waters large enough to be reported are here: small ponds and lakes are missing. The open sea has a chemical status only.",
                "A class that no water has in the report is not in the legend.",
                "The map draws vector tiles cut from the source polygons (about 3 m on the ground at zoom 11, the most detailed level). The downloadable GeoJSON is simplified to about 20 m.",
                WaterStatusLayers.AboutProjection,
            ],
            Decimals: 5,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));
        return new OverlayBuildOutput(draft, features);
    }
}

/// <summary><c>ro-groundwater-status</c>: the groundwater bodies of the same report, coloured by chemical status.</summary>
public sealed class GroundwaterStatusOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const string FileName = "corpuriapasubterane.shp.zip";
    public const string ShapeName = "CorpuriApaSubterane";

    public string OverlayId => "ro-groundwater-status";

    /// <summary>Simplification in degrees (about 100 m): the bodies are tens of km wide and their edges are drawn by hand.</summary>
    public double ToleranceDegrees { get; init; } = 0.001;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var table = await WaterStatus.GroundwaterAsync(context.Raw, context.Issues, ct);
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, WaterStatus.GeologyPackage, FileName, ShapeName, 0, ct);
        context.RowsRead = layer.Records.Count;
        var bodies = WaterStatus.Join(layer, table, context.Issues);
        WaterStatusLayers.ReportClasses(context.Issues, WaterStatus.ChemicalClasses, bodies.Select(b => b.Status.Chemical));

        // Larger bodies first, so a small one lying over or under a large one can be seen and pointed at.
        var features = bodies
            .OrderByDescending(b => b.Shape.Geometry!.Area).ThenBy(b => b.Status.Code, StringComparer.Ordinal)
            .Select(b => new OverlayFeature(b.Status.Code, WaterStatus.Name(b.Shape, b.Status.Code), AnarHydrography.Simplify(b.Shape.Geometry!, ToleranceDegrees),
                new Dictionary<string, object?>
                {
                    ["chemical"] = b.Status.Chemical,
                    ["areaKm2"] = WaterStatusLayers.Rounded(AnarHydrography.Number(b.Shape.Attributes, "st_area_sh") / 1_000_000, 0),
                    ["code"] = b.Status.Code,
                }))
            .ToList();

        var draft = new OverlayDraft(
            OverlayId,
            "Groundwater by chemical status",
            "Whether the water under the ground is clean enough by EU rules, as the water authority (ANAR) reported to the European Commission. Each area is one body of groundwater.",
            Categories.Environment,
            OverlayGeometry.Polygon,
            [SourceRegistry.AnarWaterStatus.Id],
            WaterStatus.Period,
            [
                WaterStatusLayers.Chemical,
                new OverlayProperty("areaKm2", "Area", OverlayPropertyKind.Number, "km²", 0),
                WaterStatusLayers.Code,
            ],
            new OverlayStyle(ColorBy: "chemical", Categories: WaterStatus.Used(WaterStatus.ChemicalClasses, bodies.Select(b => b.Status.Chemical))),
            [table.SourceUrl, layer.SourceUrl],
            layer.RetrievedAt,
            WaterStatusLayers.Latest(layer.SourceUpdatedAt, table.SourceUpdatedAt),
            [
                "Chemical status says whether polluting substances, such as nitrates and pesticides, stay within the limits set for the groundwater. The EU has two classes for it: good and poor.",
                "It is judged for the whole body of water, which can be tens of kilometres wide. It does not say whether the water of a well is safe to drink.",
                "The statuses are from Romania's third report to the European Commission and rest on the years 2018 to 2020. The same report rates the amount of groundwater good everywhere.",
                "Bodies of groundwater can lie one under another. Where they do, the map shows the smaller one on top.",
                "Shapes are simplified by Clar to about 100 m.",
                WaterStatusLayers.AboutProjection,
            ],
            Decimals: 4);
        return new OverlayBuildOutput(draft, features);
    }
}
