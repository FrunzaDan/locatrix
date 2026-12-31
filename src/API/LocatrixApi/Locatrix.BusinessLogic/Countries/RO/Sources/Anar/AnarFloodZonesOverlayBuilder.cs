using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// <c>ro-flood-likelihood</c>: ANAR's flood hazard areas, coloured by the most likely flood that reaches the ground (ADR-0143). A second
/// layer beside IGSU's <c>ro-flood-zones</c>, which is coloured by water depth and covers other ground.
/// </summary>
public sealed class AnarFloodZonesOverlayBuilder(LowestLevelPlacing placing, IComputeCache? cache = null) : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const string OverlayIdValue = "ro-flood-likelihood";

    /// <summary>One tile unit is about 13 m here, close to the detail of the shapes the service gives. Zoom 10 would double the archive to 22 MB.</summary>
    public const int MaxTileZoom = 9;

    /// <summary>The GeoJSON outlines are simplified by one tile unit of this zoom (about 210 m), as IGSU's are.</summary>
    public const int OutlineZoom = FloodTileProperties.OutlineZoom;

    public static readonly AnarFloodSpec Spec = new(OverlayIdValue, MaxTileZoom, OutlineZoom);

    public string OverlayId => OverlayIdValue;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var files = await AnarFloodZones.RequestAsync(context.Raw, context.Issues, ct);
        var source = await AnarFloodCut.GetAsync(cache, files, Spec, context.Issues, ct);
        context.RowsRead = source.Areas + source.Missing.Count;
        if (source.Repaired > 0)
        {
            context.Issues.Info("geo.invalid", $"{source.Repaired} flood areas were invalid as simplified by the server and were repaired.", AnarFloodZones.LayerUrl);
        }

        context.Issues.Info("overlay.groups", string.Join(", ", source.Parts.Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.Scenario.Value} {p.Cause.Value}: {p.Km2:0.0} km²"))));
        var notes = new List<string>
        {
            "The map covers only the stretches of river and coast that Romanian Waters chose as having a significant flood risk. A place outside the zones can still be flooded.",
            "Each colour is the most likely flood that reaches the ground there. What a flood of once in 10 years covers, a rarer one usually covers too.",
            "Once in 10 years means a 10% chance in any year, once in 100 years 1%, and once in 1,000 years 0.1%. Such a flood can come two years in a row.",
            "This map and the emergency inspectorate's (IGSU) flood zones do not agree everywhere. In the Danube Delta IGSU's shows far more, around Galați this one does. The publishers do not say why.",
            "The floods are calculated, not observed. According to the publisher, the map is meant to inform people and is not precise enough for designing buildings or roads.",
            "Lagoons by the sea are inside the zones, although they are always under water. The map does not say how deep the water gets.",
            "For some rivers the source has several shapes for the same likelihood and does not say how they differ. Clar joins them.",
            $"The source loaded this map on {source.LoadedOn}. Its scenarios are those of the second round of EU flood maps, reported in 2022.",
            "The source also has the flood of once in 100 years with climate change, which reaches further. It is not on this map.",
            "Clar gets the shapes simplified to about 10 m, leaves out pieces and gaps smaller than about 3,000 m², joins the rest and draws them simplified further when zoomed out. The downloadable file holds only rough outlines. This is not the official map, and it may not be used commercially.",
        };
        if (source.Missing.Count > 0)
        {
            var places = await PlacesAsync(source.Missing, context, ct);
            context.Issues.Warning("source.incomplete",
                $"{source.Missing.Count} of {context.RowsRead} flood areas are not drawn, because the server cannot give their shape: {string.Join("; ", source.Missing.Select((m, i) => $"{m.Id} ({m.Scenario.Value} {m.Cause.Value}, {places[i] ?? "outside every UAT"})"))}.",
                AnarFloodZones.LayerUrl);
            notes.Insert(1, $"{source.Missing.Count} of the source's {context.RowsRead} areas are missing, because its server cannot give their shape. They are at: {string.Join("; ", places.OfType<string>().Distinct(StringComparer.Ordinal))}. The danger there is greater than this map shows.");
        }

        var draft = new OverlayDraft(
            OverlayId,
            "Flood zones by likelihood",
            "Areas along rivers and the coast that a flood expected about once in 10, 100 or 1,000 years would cover, from the flood hazard maps of the National Administration \"Romanian Waters\" (ANAR).",
            Categories.Hazards,
            OverlayGeometry.Polygon,
            [SourceRegistry.ById(AnarFloodZones.SourceId).Id],
            $"as of {source.LoadedOn}",
            [
                new OverlayProperty("likelihood", "Most likely flood here", OverlayPropertyKind.Text),
                new OverlayProperty("chance", "Chance in any year", OverlayPropertyKind.Number, "%", 1),
                new OverlayProperty("cause", "Kind of flood", OverlayPropertyKind.Text),
            ],
            new OverlayStyle(ColorBy: "likelihood", Categories: [.. AnarFloodZones.Scenarios.Select(s => new OverlayCategory(s.Value, s.Label, s.Severity))]),
            [AnarFloodZones.LayerUrl],
            files.RetrievedAt,
            source.LoadedOn,
            notes,
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));
        return new OverlayBuildOutput(draft, [.. source.Parts.Where(p => p.Outline is not null).Select(Feature)], OverlayTiling.Archive(draft, source.Tiles, source.Bounds), source.Areas);
    }

    private static OverlayFeature Feature(FloodPartCut part)
    {
        var properties = AnarFloodCut.Properties(part.Scenario, part.Cause);
        return new OverlayFeature((string)properties["id"]!, (string)properties["name"]!, part.Outline!,
            properties.Where(p => p.Key is not ("id" or "name")).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal));
    }

    /// <summary>The place at the middle of each missing area; null outside every place.</summary>
    private async Task<IReadOnlyList<string?>> PlacesAsync(IReadOnlyList<MissingFloodArea> missing, OverlayContext context, CancellationToken ct)
    {
        var locator = await placing.LocatorAsync(context.Geography, ct);
        return [.. missing.Select(m => locator.Find(m.Middle) is { } place ? LowestLevelPlacing.Label(place, context.Geography) : null)];
    }
}
