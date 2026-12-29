using System.Collections.Concurrent;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Algorithm;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>A colour and a kind on the map: the ground a flood of this scenario and cause reaches and no more likely one does.</summary>
/// <param name="World">The source's areas of it, in world coordinates (0-1): these still overlap those of other parts.</param>
public sealed record FloodPart(FloodScenario Scenario, FloodCause Cause, IReadOnlyList<Polygon> World);

/// <summary>
/// <c>ro-flood-likelihood</c>: ANAR's flood hazard areas, coloured by the most likely flood that reaches the ground (ADR-0143). A second
/// layer beside IGSU's <c>ro-flood-zones</c>, which is coloured by water depth and covers other ground.
/// </summary>
public sealed class AnarFloodZonesOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const string OverlayIdValue = "ro-flood-likelihood";

    /// <summary>One tile unit is about 13 m here, close to the detail of the shapes the service gives. Zoom 10 would double the archive to 22 MB.</summary>
    public const int MaxTileZoom = 9;

    /// <summary>The GeoJSON outlines are simplified by one tile unit of this zoom (about 210 m), as IGSU's are.</summary>
    public const int OutlineZoom = FloodTileProperties.OutlineZoom;

    public string OverlayId => OverlayIdValue;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var source = await AnarFloodZones.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = source.Areas.Count + source.Missing.Count;
        var parts = Parts(source.Areas);
        var (tiles, km2) = Tiles(parts, MaxTileZoom, ct);
        context.Issues.Info("overlay.groups", string.Join(", ", parts.Select((p, i) => string.Create(CultureInfo.InvariantCulture, $"{p.Scenario.Value} {p.Cause.Value}: {km2[i]:0.0} km²"))));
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
            source.RetrievedAt,
            source.LoadedOn,
            notes,
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));
        return new OverlayBuildOutput(draft, Outlines(parts), OverlayTiling.Archive(draft, tiles, Bounds(parts)), source.Areas.Count);
    }

    /// <summary>The parts there are, in the order in which they take ground: the most likely flood first, then the first cause.</summary>
    private static List<FloodPart> Parts(IReadOnlyList<AnarFloodArea> areas) =>
    [
        .. from scenario in AnarFloodZones.Scenarios
           from cause in AnarFloodZones.Causes
           let world = areas.Where(a => a.Scenario == scenario && a.Cause == cause).SelectMany(a => PlacePolygons.Areas(a.Area)).Select(FloodTiler.ToWorld).ToList()
           where world.Count > 0
           select new FloodPart(scenario, cause, world),
    ];

    /// <summary>
    /// Shares the ground out, so that none is there twice: each list of areas gets what it covers and no list before it does. The
    /// areas are valid and in whole units, and so is the result. Public for tests.
    /// </summary>
    public static IReadOnlyList<Polygon>[] ShareOut(IReadOnlyList<IReadOnlyList<Polygon>?> areas)
    {
        ArgumentNullException.ThrowIfNull(areas);
        var result = new IReadOnlyList<Polygon>[areas.Count];
        MultiPolygon? taken = null;
        for (var i = 0; i < areas.Count; i++)
        {
            result[i] = [];
            if (areas[i] is not { Count: > 0 } here)
            {
                continue;
            }

            var merged = Union(here);
            var only = taken is null ? merged : Combine(merged, taken, SpatialFunction.Difference);
            taken = taken is null ? merged : Combine(taken, merged, SpatialFunction.Union);
            result[i] = [.. only.Geometries.Cast<Polygon>().SelectMany(FloodTiler.OnGrid)];
        }

        return result;
    }

    /// <summary>
    /// The polygon simplified by one tile unit of the zoom, without the pieces and gaps under <see cref="SmallestUnits"/>; null when nothing is
    /// left. Without this, one tile of the whole country has tens of thousands of gaps nobody can see, and the joining takes minutes.
    /// </summary>
    private static Polygon? Visible(Polygon world, int zoom)
    {
        var unit = FloodTiler.Unit(zoom);
        var smallest = SmallestUnits * unit * unit;
        bool Seen(LineString ring) => Area.OfRing(ring.CoordinateSequence) >= smallest;
        return FloodTiler.Simplify(world, unit) is { } simple && Seen(simple.ExteriorRing)
            ? simple.Factory.CreatePolygon((LinearRing)simple.ExteriorRing, [.. simple.InteriorRings.Where(Seen).Cast<LinearRing>()])
            : null;
    }

    /// <summary>The smallest piece or gap drawn, in square tile units: a quarter of a pixel (8 by 8 units) on a tile of 512 pixels.</summary>
    private const double SmallestUnits = 16;

    private static readonly PrecisionModel Whole = new(1);

    /// <summary>The areas as one. The fast way first; where shapes almost touch it can fail, and then on whole units, which cannot.</summary>
    private static MultiPolygon Union(IReadOnlyList<Polygon> areas)
    {
        try
        {
            return OnlyAreas(OverlayNGRobust.Union(areas));
        }
        catch (TopologyException)
        {
            return OnlyAreas(UnaryUnionNG.Union(areas, Whole));
        }
    }

    private static MultiPolygon Combine(MultiPolygon a, MultiPolygon b, SpatialFunction how)
    {
        try
        {
            return OnlyAreas(OverlayNGRobust.Overlay(a, b, how));
        }
        catch (TopologyException)
        {
            return OnlyAreas(OverlayNG.Overlay(a, b, how, Whole));
        }
    }

    /// <summary>Without the lines and points that shapes leave behind where they only touch.</summary>
    private static MultiPolygon OnlyAreas(Geometry geometry) => geometry.Factory.CreateMultiPolygon([.. PlacePolygons.Areas(geometry)]);

    /// <summary>
    /// The tiles, one feature per part in each, with the helpers that cut IGSU's (<see cref="FloodTiler"/>). The source's areas are simplified for
    /// the zoom and cut first; the ground is shared out inside each tile, so the parts meet without gaps. Also the km² of each part, from the
    /// most detailed tiles.
    /// </summary>
    private static (Dictionary<(int Z, int X, int Y), byte[]> Tiles, double[] Km2) Tiles(List<FloodPart> parts, int maxZoom, CancellationToken ct)
    {
        var tiles = new ConcurrentDictionary<(int Z, int X, int Y), byte[]>();
        var km2 = new double[parts.Count];
        var gate = new Lock();
        var options = new ParallelOptions { CancellationToken = ct };
        // The zooms side by side: a low one has a single large tile, which one core works on.
        Parallel.For(0, maxZoom + 1, options, z =>
        {
            var cut = new ConcurrentDictionary<(int X, int Y), ConcurrentBag<Polygon>?[]>();
            foreach (var (part, i) in parts.Select((p, i) => (p, i)))
            {
                Parallel.ForEach(part.World, options, polygon =>
                {
                    if (Visible(polygon, z) is not { } simple)
                    {
                        return;
                    }

                    var (level, x, y) = FloodTiler.SmallestTileHolding(simple.EnvelopeInternal, z);
                    FloodTiler.Clip(simple, level, x, y, z, (tx, ty, piece) =>
                    {
                        var bag = cut.GetOrAdd((tx, ty), _ => new ConcurrentBag<Polygon>?[parts.Count]);
                        foreach (var valid in FloodTiler.Valid(FloodTiler.ToTile(piece, z, tx, ty)).SelectMany(FloodTiler.OnGrid))
                        {
                            (Interlocked.CompareExchange(ref bag[i], [], null) ?? bag[i]!).Add(valid);
                        }
                    });
                });
            }

            Parallel.ForEach(cut, options, tile =>
            {
                // In a fixed order: the same source must give the same bytes.
                var shared = ShareOut([.. tile.Value.Select(b => b?.OrderBy(p => p.EnvelopeInternal.MinX).ThenBy(p => p.EnvelopeInternal.MinY).ThenBy(p => p.Area).ThenBy(p => p.NumPoints).ToList())]);
                var (x, y) = tile.Key;
                if (z == maxZoom)
                {
                    var metres = FloodGround.UnitMetres(z, TileMath.Latitude((y + 0.5) / (1L << z)));
                    var box = new Envelope(0, FloodTiler.Extent, 0, FloodTiler.Extent);
                    var inside = shared.Select(a => a.Sum(p => FloodTiler.ClipToBox(p, box)?.Area ?? 0) * metres * metres / 1_000_000).ToArray();
                    lock (gate)
                    {
                        for (var i = 0; i < km2.Length; i++)
                        {
                            km2[i] += inside[i];
                        }
                    }
                }

                var features = shared.Select((a, i) => (Areas: a, Part: parts[i])).Where(p => p.Areas.Count > 0)
                    .Select(p => new TileFeature(new MultiPolygon([.. p.Areas.SelectMany(FloodTiler.Drawable)]),
                        [.. Properties(p.Part).Select(v => new KeyValuePair<string, object>(v.Key, v.Value!))]))
                    .ToList();
                if (MvtEncoder.EncodeTile(OverlayIdValue, features) is { Length: > 0 } bytes)
                {
                    tiles[(z, x, y)] = bytes;
                }
            });
        });

        return (new(tiles), km2);
    }

    /// <summary>The rough outline of each part for the GeoJSON file, simplified by one tile unit of <see cref="OutlineZoom"/>.</summary>
    private static List<OverlayFeature> Outlines(List<FloodPart> parts)
    {
        // One tile of the outline zoom holds no country: whole units counted from the world's corner.
        var rough = parts.Select(p => (IReadOnlyList<Polygon>)[.. p.World
            .Select(w => Visible(w, OutlineZoom)).OfType<Polygon>()
            .Select(w => FloodTiler.ToTile(w, OutlineZoom, 0, 0)).SelectMany(FloodTiler.Valid).SelectMany(FloodTiler.OnGrid)]).ToList();
        var features = new List<OverlayFeature>();
        foreach (var (areas, part) in ShareOut(rough).Zip(parts).Where(p => p.First.Count > 0))
        {
            var properties = Properties(part);
            features.Add(new OverlayFeature((string)properties["id"]!, (string)properties["name"]!, new MultiPolygon([.. areas.Select(ToLonLat)]),
                properties.Where(p => p.Key is not ("id" or "name")).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal)));
        }

        return features;
    }

    private static double[] Bounds(List<FloodPart> parts)
    {
        var box = new Envelope();
        foreach (var polygon in parts.SelectMany(p => p.World))
        {
            box.ExpandToInclude(polygon.EnvelopeInternal);
        }

        // World y grows to the south.
        return [TileMath.Longitude(box.MinX), TileMath.Latitude(box.MaxY), TileMath.Longitude(box.MaxX), TileMath.Latitude(box.MinY)];
    }

    private static Dictionary<string, object?> Properties(FloodPart part) => new(StringComparer.Ordinal)
    {
        ["id"] = $"{part.Scenario.Value}-{part.Cause.Value.Replace(' ', '-')}",
        ["name"] = part.Scenario.Label,
        ["likelihood"] = part.Scenario.Value,
        ["chance"] = part.Scenario.Percent,
        ["cause"] = part.Cause.Value,
    };

    private static Polygon ToLonLat(Polygon outline)
    {
        var unit = FloodTiler.Unit(OutlineZoom);
        LinearRing Ring(LineString ring) => new([.. ring.Coordinates.Select(c => new Coordinate(TileMath.Longitude(c.X * unit), TileMath.Latitude(c.Y * unit)))]);
        return new Polygon(Ring(outline.ExteriorRing), [.. outline.InteriorRings.Select(Ring)]);
    }

    /// <summary>The place at the middle of each missing area; null outside every place.</summary>
    private async Task<IReadOnlyList<string?>> PlacesAsync(IReadOnlyList<MissingFloodArea> missing, OverlayContext context, CancellationToken ct)
    {
        var locator = await placing.LocatorAsync(context.Geography, ct);
        return [.. missing.Select(m => locator.Find(m.Middle) is { } place ? LowestLevelPlacing.Label(place, context.Geography) : null)];
    }
}
