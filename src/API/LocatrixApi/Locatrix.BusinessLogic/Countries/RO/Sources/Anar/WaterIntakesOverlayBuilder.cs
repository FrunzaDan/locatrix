using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// <c>ro-water-intakes</c>: where water is taken for drinking, from ANAR's list for the river basin plans of 2022-2027 (package
/// <c>zone-protejate</c>, CC BY 4.0). The source's name of an intake is never published: some are of private persons ("Pfa …"), and
/// nothing in the file says which. An intake is called after its UAT.
/// </summary>
public sealed partial class WaterIntakesOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IDeclaredOverlayProperties, IRomaniaSpecific
{
    public const string PackageName = "zone-protejate";
    public const string FileName = "captari.zip";
    public const string ShapeName = "Captari";

    /// <summary>The year the list was brought up to date for the third cycle of plans (its newest version is of 2022-03-22).</summary>
    public const string Period = "2022";

    public static readonly IReadOnlyList<OverlayCategory> Origins =
    [
        new("groundwater", "Groundwater"),
        new("river", "River"),
        new("lake", "Lake or reservoir"),
    ];

    public string OverlayId => "ro-water-intakes";

    public IReadOnlyList<OverlayProperty> DeclaredProperties { get; } =
    [
        new OverlayProperty("from", "Water taken from", OverlayPropertyKind.Text),
        new OverlayProperty("points", "Wells or inlets", OverlayPropertyKind.Number, Decimals: 0),
        new OverlayProperty("code", "EU code", OverlayPropertyKind.Text),
        OsmLayers.MunicipalityProperty,
        OsmLayers.UatProperty,
    ];

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, PackageName, FileName, ShapeName, 0, ct);
        context.RowsRead = layer.Records.Count;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var current = layer.Records.Where(r => AnarHydrography.Text(r.Attributes, "endlife") is null or "9999-12-31").ToList();
        var (outside, wells) = (0, 0);
        var features = new List<OverlayFeature>(current.Count);
        foreach (var record in current)
        {
            var code = AnarHydrography.Text(record.Attributes, "thematicid") ?? throw new InvalidDataException($"{ShapeName}: record {record.Number} has no code.");
            var from = Origin(code) ?? throw new InvalidDataException($"{ShapeName}: the code '{code}' does not say where the water comes from.");
            var point = Middle(record.Geometry!);
            var properties = new Dictionary<string, object?> { ["from"] = from, ["points"] = record.Geometry!.NumGeometries, ["code"] = code };
            outside += LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography) ? 0 : 1;
            wells += record.Geometry.NumGeometries;
            features.Add(new OverlayFeature(code, properties.GetValueOrDefault(OsmLayers.MunicipalityProperty.Id) as string ?? code, point, properties));
        }

        if (features.GroupBy(f => f.Id, StringComparer.Ordinal).FirstOrDefault(g => g.Count() > 1) is { } twice)
        {
            throw new InvalidDataException($"{ShapeName}: the code {twice.Key} is there twice.");
        }

        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "water intakes", UatBoundaryBuilder.ServiceUrl);
        context.Issues.Info("overlay.groups", string.Join(", ", Origins.Select(o => $"{o.Label}: {features.Count(f => (string)f.Properties["from"]! == o.Value)}"))
            + $"; {wells} wells or inlets; {layer.Records.Count - current.Count} intakes that have ended left out.", layer.SourceUrl);
        var draft = new OverlayDraft(
            OverlayId,
            "Drinking water sources",
            "Where water is taken from the ground, from rivers and from lakes to be made into drinking water, from the list of the National Administration \"Romanian Waters\" (ANAR).",
            Categories.Environment,
            OverlayGeometry.Point,
            [SourceRegistry.AnarWaterStatus.Id],
            Period,
            DeclaredProperties,
            new OverlayStyle(ColorBy: "from", Categories: Origins, Icon: "water_drop"),
            [layer.SourceUrl],
            layer.RetrievedAt,
            layer.SourceUpdatedAt,
            [
                WaterIntakeNotes.WhatIsListed,
                "An intake can be a single well or a line of wells. It is one point here, at the well nearest its middle.",
                "The list names the intakes, but Clar does not show the names, because some are of private persons. Each intake is called after the municipality it lies in.",
                "The layer does not say how good the water is or how much is taken.",
                WaterStatusLayers.AboutProjection,
            ],
            Decimals: 5);
        return new OverlayBuildOutput(draft, [.. features.OrderBy(f => f.Id, StringComparer.Ordinal)]);
    }

    /// <summary>The letters after the basin's number in the code: ground, river or lake water ("ROAB09GW00010").</summary>
    public static string? Origin(string code) => Code().Match(code) is { Success: true } match ? match.Groups["from"].Value switch
    {
        "GW" => "groundwater",
        "RW" => "river",
        "LW" => "lake",
        _ => null,
    } : null;

    /// <summary>The point of the group nearest its middle: always a real well, never a place between them.</summary>
    public static Point Middle(Geometry points)
    {
        ArgumentNullException.ThrowIfNull(points);
        var centre = points.Centroid;
        return Enumerable.Range(0, points.NumGeometries).Select(i => (Point)points.GetGeometryN(i)).MinBy(p => p.Distance(centre))
            ?? throw new InvalidDataException("A water intake has no point.");
    }

    [GeneratedRegex(@"^ROAB\d+(?<from>[A-Z]{2})\d+(_\d+)?$", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
    private static partial Regex Code();
}

internal static class WaterIntakeNotes
{
    public const string WhatIsListed =
        "EU law (Directive 2000/60/EC) asks for a list of the waters that give more than 10 m³ of drinking water a day or serve more than 50 people. Smaller sources and people's own wells are not on it. Some of those listed belong to factories, hotels or farms.";
}
