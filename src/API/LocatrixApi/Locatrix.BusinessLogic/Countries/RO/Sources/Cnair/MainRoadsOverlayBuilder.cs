using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnair;

/// <summary>
/// The main roads outside agglomerations of the strategic noise maps (stage IV) as a line overlay: each section with its
/// road number, E-road, annual traffic flow and length as published. Not a value per place (plan Q11).
/// </summary>
public sealed class MainRoadsOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public static readonly IReadOnlyList<OverlayCategory> RoadCategories =
    [
        new("motorway", "Motorway (A)"),
        new("national", "National road (DN)"),
        new("county", "County road (DJ)"),
        new("other", "Other road code"),
    ];

    public string OverlayId => "ro-cnair-main-roads";

    /// <summary>GeoJSON simplification tolerance in degrees (about 10 m): the sections keep their course at street zoom.</summary>
    public double ToleranceDegrees { get; init; } = 0.0001;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var roads = await MainRoadsSource.LoadAsync(context.Raw, context.Issues, n => context.RowsRead = n, ct);
        var outside = new List<string>();
        var features = new List<OverlayFeature>(roads.Sections.Count);
        foreach (var s in roads.Sections)
        {
            if (context.Bbox is [var west, var south, var east, var north]
                && !new Envelope(west, east, south, north).Contains(s.Geometry.EnvelopeInternal))
            {
                outside.Add($"{s.Id} ({s.Code})");
            }

            features.Add(new OverlayFeature(s.Id, s.Name, Simplify(s.Geometry), new Dictionary<string, object?>
            {
                ["road"] = s.Code,
                ["category"] = MainRoadsSource.Category(s.Code),
                ["euroRoute"] = s.EuroRoute,
                ["vehiclesPerYear"] = s.VehiclesPerYear,
                ["vehiclesPerDay"] = s.VehiclesPerYear is { } year ? (long)Math.Round(year / 365.0, MidpointRounding.AwayFromZero) : null,
                ["lengthKm"] = s.LengthMetres is { } m ? Math.Round(m / 1000.0, 2, MidpointRounding.AwayFromZero) : null,
                ["sectionId"] = s.Id,
            }));
        }

        if (outside.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"{outside.Count} main-road sections reach outside the country's bounding box (published as the source has them): {string.Join(", ", outside.Take(20))}", roads.SourceUrl);
        }

        // Busier sections last, so they are drawn on top.
        features = [.. features.OrderBy(f => f.Properties["vehiclesPerYear"] as long? ?? 0).ThenBy(f => f.Id, StringComparer.Ordinal)];
        var counts = features.GroupBy(f => (string)f.Properties["category"]!).ToDictionary(g => g.Key, g => g.Count());
        context.Issues.Info("overlay.groups", string.Join(", ", RoadCategories.Select(c => $"{c.Label}: {counts.GetValueOrDefault(c.Value)}")));
        var lengthKm = roads.Sections.Sum(s => s.LengthMetres ?? 0) / 1000.0;
        context.Issues.Info("overlay.total", $"{roads.Sections.Count} sections, {lengthKm:0.0} km by the source's lengths ({roads.Sections.Sum(s => s.MappedMetres) / 1000:0.0} km as drawn); version {roads.Version ?? "not stated"}.", roads.SourceUrl);

        var perDay = features.Select(f => f.Properties["vehiclesPerDay"]).OfType<long>().ToList();
        var draft = new OverlayDraft(
            OverlayId,
            "Main roads with their traffic (noise mapping)",
            "Sections of the main roads outside agglomerations, with their annual traffic, mapped for the strategic noise maps (Directive 2002/49/EC). The roads are those of CNAIR S.A., Timiș County Council, Bihor County Council and Voluntari City Hall; the data is published by the Ministry of Environment, Waters and Forests (MMAP).",
            Categories.Transport,
            OverlayGeometry.Line,
            [SourceRegistry.ById(MainRoadsSource.SourceId).Id],
            "Noise maps, stage IV (2022)",
            [
                new OverlayProperty("road", "Road number", OverlayPropertyKind.Text),
                new OverlayProperty("category", "Road category (from the road number)", OverlayPropertyKind.Text),
                new OverlayProperty("euroRoute", "European route", OverlayPropertyKind.Text),
                new OverlayProperty("vehiclesPerYear", "Annual traffic flow", OverlayPropertyKind.Number, "vehicles", 0),
                new OverlayProperty("vehiclesPerDay", "Average daily traffic (annual flow / 365)", OverlayPropertyKind.Number, "vehicles", 0),
                new OverlayProperty("lengthKm", "Section length", OverlayPropertyKind.Number, "km", 2),
                new OverlayProperty("sectionId", "Section id (noise mapping)", OverlayPropertyKind.Text),
            ],
            new OverlayStyle(ColorBy: "category", Categories: RoadCategories, SizeBy: "vehiclesPerDay",
                SizeDomain: perDay.Count == 0 ? null : [Math.Floor(perDay.Min() / 1000.0) * 1000, Math.Ceiling(perDay.Max() / 1000.0) * 1000]),
            [roads.SourceUrl],
            roads.RetrievedAt,
            roads.SourceUpdatedAt,
            [
                "The dataset is the official version of the main roads for the strategic noise maps of stage IV (deadline 30 June 2022), as the ministry states; the year the traffic was counted is not stated. The ministry will update it in 2027.",
                "The annual traffic flow and the length are the source's figures, as published. The average daily traffic is computed by Locatrix as the annual flow divided by 365.",
                "The road category is read by Locatrix from the road number (A motorway, DN national road, DJ county road); other numbers (bypasses VO_, ring roads CB, CORA, C65F) are shown as other. The source does not say which of the four administrators holds each section.",
                "Lines are drawn wider for busier sections.",
                "Modified by Locatrix: the source is in ETRS89 / LAEA Europe (EPSG:3035) and Locatrix converts it to longitude and latitude; the lines are simplified to about 10 m. This is not the official version of the data; use the source for it.",
            ],
            Decimals: 5);

        return new OverlayBuildOutput(draft, features);
    }

    private LineString Simplify(LineString line) =>
        ToleranceDegrees > 0 && DouglasPeuckerSimplifier.Simplify(line, ToleranceDegrees) is LineString { IsEmpty: false, NumPoints: >= 2 } simple
            ? simple
            : line;
}
