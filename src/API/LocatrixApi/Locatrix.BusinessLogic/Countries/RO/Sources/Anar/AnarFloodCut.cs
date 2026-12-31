using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.Domain.Build;
using NetTopologySuite.Algorithm;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>How the areas are cut: the tiles' layer name, their most detailed zoom, and the zoom whose tile unit the outlines are simplified by.</summary>
public sealed record AnarFloodSpec(string Layer, int MaxZoom, int OutlineZoom);

/// <summary>A colour and a kind on the map: the ground a flood of this scenario and cause reaches and no more likely one does.</summary>
/// <param name="World">The source's areas of it, in world coordinates (0-1): these still overlap those of other parts.</param>
public sealed record FloodPart(FloodScenario Scenario, FloodCause Cause, IReadOnlyList<Polygon> World);

/// <param name="Km2">The ground of the part, measured on the most detailed tiles.</param>
/// <param name="Outline">Its rough outline in longitude/latitude; null when nothing of it is left at that detail.</param>
public sealed record FloodPartCut(FloodScenario Scenario, FloodCause Cause, double Km2, MultiPolygon? Outline);

/// <summary>
/// All that <c>ro-flood-likelihood</c> takes from the shapes of ANAR's areas: the vector tiles, the outlines, and what is known of the areas.
/// Minutes to make (26.5 million points), so it is kept on disk between builds (<see cref="AnarFloodCutFile"/>, ADR-0071). Texts, title and
/// attribution are not in it: the overlay builder writes them anew.
/// </summary>
/// <param name="Areas">The areas drawn.</param>
/// <param name="Bounds">The box [west, south, east, north] around them.</param>
public sealed record AnarFloodCut(
    int Areas,
    IReadOnlyList<MissingFloodArea> Missing,
    int Repaired,
    string LoadedOn,
    IReadOnlyList<FloodPartCut> Parts,
    double[] Bounds,
    IReadOnlyDictionary<(int Z, int X, int Y), byte[]> Tiles)
{
    /// <summary>The disk cache's area (one entry).</summary>
    public const string CacheArea = "ro-flood-likelihood";

    /// <summary>
    /// The cut's version in its cache key (ADR-0071): bump it in the same change as anything that may change its result (and add the new
    /// pinned hash in <c>AnarFloodCacheTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The code that reads the areas and cuts them, relative to the solution folder: a change in any of them computes the cut again.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Anar/AnarFloodCut.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Anar/AnarFloodCutFile.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Anar/AnarFloodZones.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodShare.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodTileProperties.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodTiler.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodZoneAnalysis.cs", // FloodGround
        "Locatrix.BusinessLogic/Core/Geography/PackedGeometry.cs",
        "Locatrix.BusinessLogic/Core/Geography/PlacePolygons.cs",
        "Locatrix.BusinessLogic/Core/Tiles/MvtEncoder.cs",
        "Locatrix.BusinessLogic/Core/Tiles/TileMath.cs",
    ];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, ["NetTopologySuite"]);

    /// <summary>
    /// The cache key: the code, the spec, and every answer read, by its request (which names the areas and the tolerance) and its SHA-256.
    /// The list of areas and the answers with an error are not in it: they only decide which answers are read.
    /// </summary>
    public static string CacheKey(AnarFloodSource source, AnarFloodSpec spec)
    {
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(spec);
        return ReducedCache.Key(CodeHash,
        [
            string.Create(CultureInfo.InvariantCulture, $"spec {spec.Layer} {spec.MaxZoom} {spec.OutlineZoom}"),
            .. source.Files.SelectMany(f => new[] { f.Shapes, f.Facts, f.Extent }).OfType<RawFile>().Select(f => $"{f.Url} {f.Sha256}"),
        ]);
    }

    /// <summary>The cut of these answers: from the disk cache when it holds it, else computed and stored. An entry that cannot be read is reported.</summary>
    public static async Task<AnarFloodCut> GetAsync(IComputeCache? cache, AnarFloodSource source, AnarFloodSpec spec, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var key = CacheKey(source, spec);
        if (cache?.OpenRead(CacheArea, key) is { } stream)
        {
            try
            {
                using (stream)
                {
                    var (stored, computedAt, seconds) = AnarFloodCutFile.Read(stream);
                    issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
                        $"Flood areas cut once, read from the disk cache (key {key[..12]}): computed {computedAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC in {seconds:F0} s (ADR-0071)."), CacheArea);
                    return stored;
                }
            }
            catch (InvalidDataException ex)
            {
                issues.Warning(IssueCodes.CacheReused, $"The disk cache entry {key[..12]} could not be read ({ex.Message}); the flood areas are cut again.", CacheArea);
            }
        }

        var timer = Stopwatch.StartNew();
        var (parts, facts, areas) = await ReadAsync(source, ct);
        var reading = timer.Elapsed.TotalSeconds;
        var cut = Cut(parts, facts, areas, spec, ct);
        if (cache is not null)
        {
            var seconds = timer.Elapsed.TotalSeconds;
            cache.Write(CacheArea, key, s => AnarFloodCutFile.Write(s, cut, DateTimeOffset.UtcNow, seconds));
            issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
                $"Flood areas read in {reading:F0} s, cut in {seconds - reading:F0} s and written to the disk cache (key {key[..12]}) for the next builds (ADR-0071)."), CacheArea);
        }

        return cut;
    }

    /// <summary>The parts, and what is known of the areas. The areas themselves (some 400 MB) are let go here, before the cutting.</summary>
    private static async Task<(List<FloodPart> Parts, AnarFloodAreas Facts, int Areas)> ReadAsync(AnarFloodSource source, CancellationToken ct)
    {
        var areas = await AnarFloodZones.LoadAsync(source, ct);
        return (PartsOf(areas.Areas), areas with { Areas = [] }, areas.Areas.Count);
    }

    private static AnarFloodCut Cut(List<FloodPart> parts, AnarFloodAreas facts, int areas, AnarFloodSpec spec, CancellationToken ct)
    {
        var (tiles, km2) = CutTiles(parts, spec, ct);
        var outlines = Outlines(parts, spec.OutlineZoom);
        return new AnarFloodCut(areas, facts.Missing, facts.Repaired, facts.LoadedOn,
            [.. parts.Select((p, i) => new FloodPartCut(p.Scenario, p.Cause, km2[i], outlines[i]))], BoundsOf(parts), tiles);
    }

    /// <summary>The parts there are, in the order in which they take ground: the most likely flood first, then the first cause.</summary>
    private static List<FloodPart> PartsOf(IReadOnlyList<AnarFloodArea> areas) =>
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
        var last = Enumerable.Range(0, areas.Count).LastOrDefault(i => areas[i] is { Count: > 0 }, -1);
        for (var i = 0; i < areas.Count; i++)
        {
            result[i] = [];
            if (areas[i] is not { Count: > 0 } here)
            {
                continue;
            }

            var merged = Union(here);
            var only = taken is null ? merged : Combine(merged, taken, SpatialFunction.Difference);
            if (i < last)
            {
                taken = taken is null ? merged : Combine(taken, merged, SpatialFunction.Union);
            }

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
    private static (Dictionary<(int Z, int X, int Y), byte[]> Tiles, double[] Km2) CutTiles(List<FloodPart> parts, AnarFloodSpec spec, CancellationToken ct)
    {
        var tiles = new ConcurrentDictionary<(int Z, int X, int Y), byte[]>();
        var km2 = new double[parts.Count];
        var gate = new Lock();
        var options = new ParallelOptions { CancellationToken = ct };
        // The zooms side by side: a low one has a single large tile, which one core works on.
        Parallel.For(0, spec.MaxZoom + 1, options, z =>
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
                var shared = ShareOut([.. tile.Value.Select(b => b is null ? null : InOrder(b))]);
                var (x, y) = tile.Key;
                if (z == spec.MaxZoom)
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
                        [.. Properties(p.Part.Scenario, p.Part.Cause).Select(v => new KeyValuePair<string, object>(v.Key, v.Value!))]))
                    .ToList();
                if (MvtEncoder.EncodeTile(spec.Layer, features) is { Length: > 0 } bytes)
                {
                    tiles[(z, x, y)] = bytes;
                }
            });
        });

        return (new(tiles), km2);
    }

    /// <summary>
    /// In a fixed order, whatever the order they were cut in: the same source must give the same bytes. The points decide last, since the source
    /// has different shapes with the same corner, area and number of points. Public for tests.
    /// </summary>
    public static IReadOnlyList<Polygon> InOrder(IEnumerable<Polygon> pieces) =>
        [.. pieces.OrderBy(p => p.EnvelopeInternal.MinX).ThenBy(p => p.EnvelopeInternal.MinY).ThenBy(p => p.Area).ThenBy(p => p.NumPoints).ThenBy(p => p)];

    /// <summary>The rough outline of each part for the GeoJSON file, simplified by one tile unit of <paramref name="zoom"/>; null when nothing is left.</summary>
    private static List<MultiPolygon?> Outlines(List<FloodPart> parts, int zoom)
    {
        // One tile of the outline zoom holds no country: whole units counted from the world's corner.
        var rough = parts.Select(p => (IReadOnlyList<Polygon>)[.. p.World
            .Select(w => Visible(w, zoom)).OfType<Polygon>()
            .Select(w => FloodTiler.ToTile(w, zoom, 0, 0)).SelectMany(FloodTiler.Valid).SelectMany(FloodTiler.OnGrid)]).ToList();
        return [.. ShareOut(rough).Select(areas => areas.Count > 0 ? new MultiPolygon([.. areas.Select(a => ToLonLat(a, zoom))]) : null)];
    }

    private static double[] BoundsOf(List<FloodPart> parts)
    {
        var box = new Envelope();
        foreach (var polygon in parts.SelectMany(p => p.World))
        {
            box.ExpandToInclude(polygon.EnvelopeInternal);
        }

        // World y grows to the south.
        return [TileMath.Longitude(box.MinX), TileMath.Latitude(box.MaxY), TileMath.Longitude(box.MaxX), TileMath.Latitude(box.MinY)];
    }

    /// <summary>What the map knows of a part: the properties of its tile features and of its outline.</summary>
    public static Dictionary<string, object?> Properties(FloodScenario scenario, FloodCause cause) => new(StringComparer.Ordinal)
    {
        ["id"] = $"{scenario.Value}-{cause.Value.Replace(' ', '-')}",
        ["name"] = scenario.Label,
        ["likelihood"] = scenario.Value,
        ["chance"] = scenario.Percent,
        ["cause"] = cause.Value,
    };

    private static Polygon ToLonLat(Polygon outline, int zoom)
    {
        var unit = FloodTiler.Unit(zoom);
        LinearRing Ring(LineString ring) => new([.. ring.Coordinates.Select(c => new Coordinate(TileMath.Longitude(c.X * unit), TileMath.Latitude(c.Y * unit)))]);
        return new Polygon(Ring(outline.ExteriorRing), [.. outline.InteriorRings.Select(Ring)]);
    }
}
