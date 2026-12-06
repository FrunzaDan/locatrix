using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats.FileGdb;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Microsoft.Extensions.Logging;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Implementation;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>
/// How the flood layer is cut. Zooms from <paramref name="PartitionZoom"/> up are built per partition cell (a tile of
/// that zoom) from the full-resolution areas; the lower zooms from areas simplified for the zoom below it. Cells are
/// grouped into bands of at most <paramref name="BandPoints"/> source points, read one band per pass over the zip.
/// </summary>
public sealed record FloodTileSpec(int PartitionZoom, int MaxZoom, long BandPoints);

/// <summary>The flood areas of one UAT (see <see cref="FloodMeasure"/>) and the UAT's own area, both in square degrees.</summary>
public sealed record FloodUatAreas(double Total, FloodMeasure Measure, double Weight);

/// <summary>Everything both flood artifacts need, computed once per source file.</summary>
public sealed record FloodZoneResult(
    FloodZonesCatalog Catalog,
    FloodScanStats Stats,
    IReadOnlyDictionary<(int Z, int X, int Y), byte[]> Tiles,
    double[] Bounds,
    IReadOnlyDictionary<byte, Geometry> Outlines,
    IReadOnlyDictionary<string, FloodUatAreas> Uats,
    int Passes,
    TimeSpan Elapsed,
    long PeakWorkingSet);

/// <summary>Ground size of tile units, for notes.</summary>
public static class FloodGround
{
    /// <summary>Metres on the ground of one tile unit at zoom <paramref name="z"/> and latitude <paramref name="latitude"/>.</summary>
    public static double UnitMetres(int z, double latitude) =>
        2 * Math.PI * 6_378_137 * Math.Cos(latitude * Math.PI / 180) / ((1L << z) * (double)FloodTiler.Extent);

    /// <summary>"13 m" or "1.7 km", rounded to two significant digits.</summary>
    public static string Words(double metres)
    {
        var (value, unit) = metres >= 1000 ? (metres / 1000, "km") : (metres, "m");
        var digits = value >= 10 ? 0 : 1;
        return $"{Math.Round(value, digits).ToString(digits == 0 ? "0" : "0.#", System.Globalization.CultureInfo.InvariantCulture)} {unit}";
    }
}

/// <summary>
/// Reads IGSU's flood areas from the cached zip in a few streaming passes (ADR-0017) and computes, in one go, the vector
/// tiles of the flood overlay and the flood areas of every UAT. A pass decodes only the areas of one band of partition
/// cells, so memory stays bounded however large the layer is (1.78 M polygons, 114 M points). The result is kept in memory
/// for the run, so the overlay and the dataset built in the same run share it, and on disk (<see cref="IComputeCache"/>,
/// ADR-0038) for later builds, keyed by <see cref="CacheKey"/>: the zip's SHA-256, the analysis code, the tile spec and the
/// geography; the UAT polygon files it read are checked against the raw cache before a stored result is used.
/// </summary>
public sealed class FloodZoneAnalysis(UatBoundaryBuilder uatBoundaries, ILogger<FloodZoneAnalysis> logger, IComputeCache? cache = null) : IDisposable
{
    private const int MeasureThreads = 4;

    /// <summary>The disk cache's area (one entry: the analysis of the current zip).</summary>
    public const string CacheArea = "flood-analysis";

    /// <summary>
    /// The code the analysis runs (and the files it reads through), relative to the solution folder: a change in any of
    /// them computes the analysis again; a change elsewhere (the overlay's notes, the share dataset) reuses the cache.
    /// </summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Directory.Packages.props",
        "Locatrix.BusinessLogic/Locatrix.BusinessLogic.csproj",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodResultFile.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodShare.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodTileProperties.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodTiler.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodZoneAnalysis.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodZonesSource.cs",
        "Locatrix.BusinessLogic/Countries/RO/Geography/",
        "Locatrix.BusinessLogic/Countries/RO/Text/",
        "Locatrix.BusinessLogic/Countries/RO/RomaniaPack.cs",
        "Locatrix.BusinessLogic/Core/Abstractions/",
        "Locatrix.BusinessLogic/Core/Countries/",
        "Locatrix.BusinessLogic/Core/Formats/",
        "Locatrix.BusinessLogic/Core/Geography/",
        "Locatrix.BusinessLogic/Core/Pipeline/BuildContext.cs",
        "Locatrix.BusinessLogic/Core/Sources/",
        "Locatrix.BusinessLogic/Core/Text/",
        "Locatrix.BusinessLogic/Core/Tiles/",
        "Locatrix.BusinessLogic/Sources/Ckan/",
        "Locatrix.Domain/Geography/",
    ];

    /// <summary>
    /// Zoom 9 is the most detailed level: one tile unit is about 13 m on the ground in Romania, and the archive stays
    /// under the 10 MB budget of ADR-0016 (9.4 MB on the 2017 edition; zoom 10 would be about 22 MB, zoom 11 about
    /// 47 MB). The map over-zooms the zoom-9 tiles; exact shares come from the full-resolution UAT measures.
    /// </summary>
    public static readonly FloodTileSpec DefaultSpec = new(PartitionZoom: 8, MaxZoom: 9, BandPoints: 8_000_000);

    private static readonly string CodeHash = StepCode.Hash(CodePaths);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private (string Key, FloodZoneResult Result, IReadOnlyList<RawRequest> Requests)? _cached;

    public FloodTileSpec Spec { get; init; } = DefaultSpec;

    /// <summary>The disk cache key: SHA-256 of the analysis code, the tile spec, the zip and the geography (hex, 64 characters).</summary>
    public static string CacheKey(string codeHash, FloodTileSpec spec, string zipSha256, string geographyHash)
    {
        ArgumentNullException.ThrowIfNull(spec);
        var text = $"flood-analysis 1\ncode {codeHash}\nspec {spec.PartitionZoom} {spec.MaxZoom} {spec.BandPoints}\nzip {zipSha256}\ngeography {geographyHash}\n";
        return Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(text)));
    }

    /// <summary>This analysis's disk cache key for a zip and a geography (with this build's analysis code and <see cref="Spec"/>).</summary>
    public string CacheKeyOf(string zipSha256, GeographyReference geography) =>
        CacheKey(CodeHash, Spec, zipSha256, BoundaryInputs.GeographyHash(geography));

    /// <summary>
    /// The analysis of the current source file: from this run's memory, else from the disk cache, else computed. UAT
    /// problems and where the result came from go to <paramref name="issues"/>. The requests behind a reused result are
    /// added to the step's request log as shared ones, so its fingerprint covers them (ADR-0038).
    /// </summary>
    public async Task<(FloodZonesFile File, FloodZoneResult Result)> GetAsync(
        IRawStore raw, GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var file = await FloodZonesSource.LoadAsync(raw, ct);
        var key = CacheKeyOf(file.Sha256, geography);
        await _gate.WaitAsync(ct);
        try
        {
            if (_cached is { } cached && cached.Key == key)
            {
                RawRequestLog.Current?.AddShared(cached.Requests);
                return (file, cached.Result);
            }

            if (await ReadStoredAsync(raw, key, ct) is { } stored)
            {
                issues.Info(IssueCodes.CacheReused,
                    $"Flood analysis read from the disk cache: computed {stored.Stored.ComputedAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC in {stored.Stored.Result.Elapsed.TotalSeconds:F0} s from the same zip, " +
                    $"UAT polygons ({stored.Requests.Count} files), geography, tile spec and analysis code (key {key[..12]}); --refresh computes it again (ADR-0038).");
                RawRequestLog.Current?.AddShared(stored.Requests);
                _cached = (key, stored.Stored.Result, stored.Requests);
                return (file, stored.Stored.Result);
            }

            var mark = RawRequestLog.Current?.Count ?? 0;
            var uatIssues = new IssueLog();
            var polygons = await uatBoundaries.LoadAsync(geography, uatIssues, ct);
            if (uatIssues.HasErrors)
            {
                throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
            }

            issues.Info("geo.boundaries", $"{polygons.Count} UAT polygons at full resolution (their own problems are reported under boundaries-lau).", UatBoundaryBuilder.ServiceUrl);
            var computedAt = DateTimeOffset.UtcNow;
            var result = await Task.Run(() => Run(file.Path, polygons, Spec, ct, message => logger.LogInformation("Flood zones: {Message}", message)), ct);
            var requests = RawRequestLog.Current?.Since(mark) ?? [];
            _cached = (key, result, requests);
            if (cache is not null)
            {
                var inputs = requests.Select(r => new InputFile(r.SourceId, r.Url, r.File.Sha256, r.Body)).DistinctBy(f => (f.Source, f.Url, f.Body)).ToList();
                cache.Write(CacheArea, key, stream => FloodResultFile.Write(stream, result, computedAt, inputs));
                issues.Info(IssueCodes.CacheReused, $"Flood analysis written to the disk cache (key {key[..12]}) for the next builds (ADR-0038).");
            }

            return (file, result);
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>The stored analysis of <paramref name="key"/> when its UAT polygon files are still the cached ones; else null.</summary>
    private async Task<(StoredFloodResult Stored, IReadOnlyList<RawRequest> Requests)?> ReadStoredAsync(IRawStore raw, string key, CancellationToken ct)
    {
        if (cache?.OpenRead(CacheArea, key) is not { } stream)
        {
            return null;
        }

        StoredFloodResult stored;
        try
        {
            using (stream)
            {
                stored = FloodResultFile.Read(stream);
            }
        }
        catch (InvalidDataException ex)
        {
            logger.LogWarning("Flood analysis disk cache not used: {Reason}", ex.Message);
            return null;
        }

        var requests = new List<RawRequest>();
        foreach (var input in stored.Inputs)
        {
            var cached = await raw.TryGetCachedAsync(input.Source, input.Url, input.Body, ct);
            if (cached is null || cached.Sha256 != input.Sha256)
            {
                logger.LogInformation("Flood analysis disk cache not used: {Url} is no longer the cached file it was computed from.", input.Url);
                return null;
            }

            requests.Add(new RawRequest(input.Source, input.Url, input.Body, cached));
        }

        return (stored, requests);
    }

    public void Dispose() => _gate.Dispose();

    /// <summary>The whole computation over a zipped geodatabase; public for tests on a small real sample.</summary>
    public static FloodZoneResult Run(
        string zipPath, IReadOnlyDictionary<string, Geometry> uats, FloodTileSpec spec, CancellationToken ct, Action<string>? progress = null)
    {
        var timer = Stopwatch.StartNew();
        long peak = 0;
        void Progress(string step)
        {
            var workingSet = Environment.WorkingSet;
            peak = Math.Max(peak, workingSet);
            progress?.Invoke($"{step} ({timer.Elapsed.TotalSeconds:F0} s, managed heap {GC.GetTotalMemory(false) / (1024 * 1024)} MB, working set {workingSet / (1024 * 1024)} MB)");
        }

        var factory = new GeometryFactory(new PrecisionModel(), 4258);

        // A band's areas are kept as packed x/y doubles (16 bytes a point instead of about 50 for coordinate objects).
        var packed = new GeometryFactory(new PrecisionModel(), 4258, PackedCoordinateSequenceFactory.DoubleFactory);
        FloodZonesCatalog catalog;
        var stats = new FloodScanStats();
        var cellPoints = new Dictionary<(long X, long Y), long>();
        var low = new List<(byte Depth, Polygon World)>();
        var bounds = new Envelope();
        var lowTolerance = FloodTiler.Unit(spec.PartitionZoom - 1);

        // Pass 1: counts, dates, points per partition cell, and every area simplified for the zooms below the partition.
        using (var gdb = FileGdbArchive.Open(zipPath))
        {
            catalog = FloodZonesSource.ReadCatalog(gdb);
            foreach (var area in FloodZonesSource.Scan(gdb, catalog, stats))
            {
                ct.ThrowIfCancellationRequested();
                var (points, box) = area.Shape.ReadHeader();
                bounds.ExpandToInclude(box!);
                foreach (var cell in CellsOf(box!, spec.PartitionZoom))
                {
                    cellPoints[cell] = cellPoints.GetValueOrDefault(cell) + points;
                }

                foreach (var polygon in Decode(area.Shape, factory))
                {
                    if (FloodTiler.Simplify(FloodTiler.ToWorld(polygon), lowTolerance) is { } simplified)
                    {
                        low.Add((area.Depth, simplified));
                    }
                }
            }
        }

        Progress($"pass 1: {stats.AreasByDepth.Sum():N0} flood areas, {low.Count:N0} kept for zooms 0–{spec.PartitionZoom - 1} with {low.Sum(l => (long)l.World.NumPoints):N0} points, {cellPoints.Count} cells");
        var tiles = new ConcurrentDictionary<(int Z, int X, int Y), byte[]>();
        var layer = FloodTileProperties.Layer;
        var properties = FloodTileProperties.For(stats);

        // Zooms below the partition, from the simplified areas.
        Parallel.For(0, spec.PartitionZoom, new ParallelOptions { CancellationToken = ct }, z =>
        {
            var accumulator = new FloodTileAccumulator(z);
            var tolerance = FloodTiler.Unit(z);
            foreach (var (depth, polygon) in low)
            {
                if (FloodTiler.Simplify(polygon, tolerance) is { } simplified)
                {
                    accumulator.Add(depth, simplified);
                }
            }

            foreach (var (tile, bytes) in accumulator.Encode(layer, properties))
            {
                tiles[tile] = bytes;
            }
        });

        var outlines = Outlines(low, factory);
        low.Clear();
        Progress($"zooms 0–{spec.PartitionZoom - 1}: {tiles.Count} tiles");

        // Bands of cells (column by column), and the UATs whose centre falls in each band's cells.
        var bands = Bands(cellPoints, spec.BandPoints);
        var bandOfCell = bands.SelectMany((cells, i) => cells.Select(c => (c, i))).ToDictionary(p => p.c, p => p.i);
        var uatsByBand = bands.Select(_ => new List<string>()).ToList();
        foreach (var (id, uat) in uats.OrderBy(u => u.Key, StringComparer.Ordinal))
        {
            var centre = uat.EnvelopeInternal.Centre;
            var cell = CellsOf(new Envelope(centre), spec.PartitionZoom).First();
            uatsByBand[bands.Count == 0 ? 0 : bandOfCell.GetValueOrDefault(cell, 0)].Add(id);
        }

        var uatAreas = new ConcurrentDictionary<string, FloodUatAreas>(StringComparer.Ordinal);
        if (bands.Count == 0)
        {
            foreach (var (id, uat) in uats)
            {
                uatAreas[id] = new FloodUatAreas(uat.Area, new FloodMeasure(new double[FloodZonesSource.Depths.Count + 1], 0, false, 0), Weight(uat));
            }
        }

        for (var b = 0; b < bands.Count; b++)
        {
            ct.ThrowIfCancellationRequested();

            // The previous band's areas are garbage now: give their memory back before this band reads its own.
            GCSettings.LargeObjectHeapCompactionMode = GCLargeObjectHeapCompactionMode.CompactOnce;
            GC.Collect();
            var cells = bands[b];
            var cellBoxes = cells.Select(c => FloodTiler.LonLatBox(spec.PartitionZoom, c.X, c.Y, FloodTiler.Buffer)).ToList();
            var bandUats = uatsByBand[b].Select(id => (Id: id, Geometry: uats[id])).ToList();
            var wantedIndex = new STRtree<object>();
            foreach (var box in cellBoxes.Concat(bandUats.Select(u => u.Geometry.EnvelopeInternal)))
            {
                wantedIndex.Insert(box, box);
            }

            wantedIndex.Build();
            var areas = new STRtree<(byte Depth, Polygon Polygon)>();
            using (var gdb = FileGdbArchive.Open(zipPath))
            {
                foreach (var area in FloodZonesSource.Scan(gdb, catalog, null, box => wantedIndex.Query(box).Count > 0))
                {
                    foreach (var polygon in Decode(area.Shape, packed))
                    {
                        _ = polygon.EnvelopeInternal;
                        areas.Insert(polygon.EnvelopeInternal, (area.Depth, polygon));
                    }
                }
            }

            areas.Build();
            Progress($"band {b + 1}/{bands.Count}: {cells.Count} cells, {areas.Count:N0} polygons read");
            BuildCellTiles(cells, areas, spec, layer, properties, tiles, ct);
            // At most four UATs at a time: a UAT on the Danube intersects a 1.5 M-point area, hundreds of MB of overlay work.
            Parallel.ForEach(bandUats, new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = MeasureThreads }, u =>
            {
                var candidates = areas.Query(u.Geometry.EnvelopeInternal).Select(a => (a.Depth, (Geometry)a.Polygon));
                uatAreas[u.Id] = new FloodUatAreas(u.Geometry.Area, FloodShare.Measure(u.Geometry, candidates), Weight(u.Geometry));
            });
            Progress($"band {b + 1}/{bands.Count}: {tiles.Count} tiles so far, {bandUats.Count} UATs measured");
        }

        return new FloodZoneResult(
            catalog, stats, new Dictionary<(int Z, int X, int Y), byte[]>(tiles),
            bounds.IsNull ? [0, 0, 0, 0] : [bounds.MinX, bounds.MinY, bounds.MaxX, bounds.MaxY],
            outlines, new Dictionary<string, FloodUatAreas>(uatAreas, StringComparer.Ordinal), bands.Count + 1, timer.Elapsed,
            Math.Max(peak, Environment.WorkingSet));
    }

    /// <summary>Latitude correction of a UAT's square degrees (cos φ at its centre), as for the protected-area share.</summary>
    private static double Weight(Geometry uat) => Math.Cos(uat.EnvelopeInternal.Centre.Y * Math.PI / 180);

    /// <summary>Tiles of the partition zoom and above, cell by cell, each zoom of a cell in parallel.</summary>
    private static void BuildCellTiles(
        List<(long X, long Y)> cells, STRtree<(byte Depth, Polygon Polygon)> areas, FloodTileSpec spec, string layer,
        Func<byte, IReadOnlyList<KeyValuePair<string, object>>> properties, ConcurrentDictionary<(int Z, int X, int Y), byte[]> tiles,
        CancellationToken ct)
    {
        var p = spec.PartitionZoom;
        foreach (var (cx, cy) in cells)
        {
            var box = FloodTiler.LonLatBox(p, cx, cy, FloodTiler.Buffer);
            var pieces = new List<(byte Depth, Polygon World)>();
            foreach (var (depth, polygon) in areas.Query(box))
            {
                if (FloodTiler.ClipToBox(polygon, box) is { } piece)
                {
                    pieces.Add((depth, FloodTiler.ToWorld(piece)));
                }
            }

            Parallel.For(p, spec.MaxZoom + 1, new ParallelOptions { CancellationToken = ct }, z =>
            {
                var accumulator = new FloodTileAccumulator(z);
                var tolerance = FloodTiler.Unit(z);
                foreach (var (depth, polygon) in pieces)
                {
                    if (FloodTiler.Simplify(polygon, tolerance) is { } simplified)
                    {
                        accumulator.Add(depth, simplified, p, cx, cy);
                    }
                }

                foreach (var (tile, bytes) in accumulator.Encode(layer, properties))
                {
                    tiles[tile] = bytes;
                }
            });
        }
    }

    /// <summary>One generalised multipolygon per depth class (longitude/latitude), for the downloadable GeoJSON.</summary>
    private static Dictionary<byte, Geometry> Outlines(List<(byte Depth, Polygon World)> low, GeometryFactory factory)
    {
        var tolerance = FloodTiler.Unit(FloodTileProperties.OutlineZoom);
        var result = new Dictionary<byte, Geometry>();
        foreach (var group in low.GroupBy(l => l.Depth).OrderBy(g => g.Key))
        {
            var polygons = group
                .Select(l => FloodTiler.Simplify(l.World, tolerance))
                .Where(p => p is not null)
                .Select(p => ToLonLat(p!, factory))
                .ToArray();
            if (polygons.Length > 0)
            {
                result[group.Key] = factory.CreateMultiPolygon(polygons);
            }
        }

        return result;
    }

    private static Polygon ToLonLat(Polygon world, GeometryFactory factory)
    {
        LinearRing Ring(Coordinate[] ring) =>
            factory.CreateLinearRing(ring.Select(c => new Coordinate(TileMath.Longitude(c.X), TileMath.Latitude(c.Y))).ToArray());
        return factory.CreatePolygon(Ring(world.ExteriorRing.Coordinates), world.InteriorRings.Select(r => Ring(r.Coordinates)).ToArray());
    }

    private static IEnumerable<Polygon> Decode(GdbShape shape, GeometryFactory factory) =>
        shape.ToPolygonal(factory) is { } geometry ? FloodShare.PolygonsOf(geometry) : [];

    /// <summary>The partition cells a longitude/latitude box touches (plus the cell buffer).</summary>
    private static IEnumerable<(long X, long Y)> CellsOf(Envelope box, int z)
    {
        var n = 1L << z;
        var margin = FloodTiler.Buffer * FloodTiler.Unit(z);
        long Cell(double world) => Math.Clamp((long)Math.Floor(world * n), 0, n - 1);
        var x0 = Cell(TileMath.WorldX(box.MinX) - margin);
        var x1 = Cell(TileMath.WorldX(box.MaxX) + margin);
        var y0 = Cell(TileMath.WorldY(box.MaxY) - margin);
        var y1 = Cell(TileMath.WorldY(box.MinY) + margin);
        for (var x = x0; x <= x1; x++)
        {
            for (var y = y0; y <= y1; y++)
            {
                yield return (x, y);
            }
        }
    }

    /// <summary>Cells in column order, grouped while their points stay within the budget (a heavier cell is a band alone).</summary>
    private static List<List<(long X, long Y)>> Bands(Dictionary<(long X, long Y), long> cellPoints, long budget)
    {
        var bands = new List<List<(long X, long Y)>>();
        var current = new List<(long X, long Y)>();
        long sum = 0;
        foreach (var (cell, points) in cellPoints.OrderBy(c => c.Key.X).ThenBy(c => c.Key.Y))
        {
            if (current.Count > 0 && sum + points > budget)
            {
                bands.Add(current);
                current = [];
                sum = 0;
            }

            current.Add(cell);
            sum += points;
        }

        if (current.Count > 0)
        {
            bands.Add(current);
        }

        return bands;
    }
}
