using System.Diagnostics;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>
/// What a noise overlay draws, made from the source's bands: the areas with their simplified geometry (for the GeoJSON
/// file), the vector tiles and the box around them, with the rows read and the source's problems. One to two minutes to
/// make, so it is kept on disk between builds (<see cref="NoiseMapFile"/>, ADR-0071), one entry per overlay. Notes, title
/// and attribution are not in it: the archive's metadata is written anew.
/// </summary>
/// <param name="Features">Without detail geometry: the tiles are cut from it already.</param>
public sealed record NoiseMapCut(
    int Rows,
    IReadOnlyList<BuildIssue> Issues,
    IReadOnlyList<OverlayFeature> Features,
    IReadOnlyDictionary<(int Z, int X, int Y), byte[]> Tiles,
    double[] Bounds)
{
    /// <summary>
    /// The cut's version in its cache key (ADR-0071): bump it in the same change as anything that may change an area or a
    /// tile (and add the new pinned hash in <c>NoiseMapCacheTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>Pieces smaller than this (m²) are crumbs of the merging, not drawn.</summary>
    public const double SmallestPiece = 1000;

    /// <summary>The code between the GeoPackages and the cut, relative to the solution folder.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/MmapNoise/NoiseMapCut.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/MmapNoise/NoiseMapFile.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/MmapNoise/NoiseSource.cs",
        "Locatrix.BusinessLogic/Core/Formats/GeoPackageReader.cs",
        "Locatrix.BusinessLogic/Core/Geography/Laea3035.cs",
        "Locatrix.BusinessLogic/Core/Geography/PackedGeometry.cs",
        "Locatrix.BusinessLogic/Core/Geography/PlacePolygons.cs",
        "Locatrix.BusinessLogic/Core/Overlays/OverlayTiling.cs",
        "Locatrix.BusinessLogic/Core/Tiles/MvtEncoder.cs",
        "Locatrix.BusinessLogic/Core/Tiles/TileMath.cs",
        "Locatrix.BusinessLogic/Core/Tiles/VectorTiler.cs",
        "Locatrix.Domain/Build/BuildReport.cs", // the codes and severities of the stored issues
    ];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, ["Microsoft.Data.Sqlite", "NetTopologySuite"]);

    /// <summary>
    /// The cache key: the code, the metric with its classes and their labels (in every tile), the tolerance, the tiles'
    /// layer name and zooms, and each file's origin, address (named in the issues) and SHA-256, in order.
    /// </summary>
    public static string CacheKey(OverlayDraft draft, NoiseFiles files, NoiseMetric metric, double toleranceDegrees)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(metric);
        return ReducedCache.Key(CodeHash,
        [
            string.Create(CultureInfo.InvariantCulture, $"metric {metric.Suffix} {metric.From}"),
            .. metric.Categories.Select(c => $"class {c.Value} {c.Label}"),
            string.Create(CultureInfo.InvariantCulture, $"tolerance {toleranceDegrees:R}"),
            string.Create(CultureInfo.InvariantCulture, $"tiles {OverlayTiling.LayerName(draft)} {draft.Tiles?.MinZoom} {draft.Tiles?.MaxZoom}"),
            .. files.Files.Select(f => $"{f.Origin} {f.Url} {f.Raw.Sha256}"),
        ]);
    }

    /// <summary>
    /// The cut of these files: from the disk cache when it holds it, else made and stored. The source's problems go to
    /// <paramref name="issues"/> either way, then where the cut came from; an entry that cannot be read is made again (reported).
    /// </summary>
    public static NoiseMapCut GetOrCompute(
        IComputeCache? cache, OverlayDraft draft, NoiseFiles files, NoiseMetric metric, double toleranceDegrees, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(issues);
        var key = CacheKey(draft, files, metric, toleranceDegrees);
        if (cache?.OpenRead(draft.Id, key) is { } stream)
        {
            try
            {
                using (stream)
                {
                    var (stored, computedAt, took) = NoiseMapFile.Read(stream);
                    issues.Replay(stored.Issues);
                    issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
                        $"Noise areas and tiles read from the disk cache (key {key[..12]}): made {computedAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC in {took.TotalSeconds:F0} s (ADR-0071)."), draft.Id);
                    return stored;
                }
            }
            catch (InvalidDataException ex)
            {
                issues.Warning(IssueCodes.CacheReused, $"The disk cache entry {key[..12]} could not be read ({ex.Message}); the noise areas and tiles are made again.", draft.Id);
            }
        }

        var timer = Stopwatch.StartNew();
        var found = new IssueLog();
        NoiseMapCut cut;
        try
        {
            cut = Compute(draft, files, metric, toleranceDegrees, found, ct);
        }
        finally
        {
            issues.Replay(found.Issues); // also when a later file or band cannot be read
        }

        var elapsed = timer.Elapsed;
        if (cache is not null)
        {
            cache.Write(draft.Id, key, s => NoiseMapFile.Write(s, cut, DateTimeOffset.UtcNow, elapsed));
            issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
                $"Noise areas and tiles made in {elapsed.TotalSeconds:F0} s and written to the disk cache (key {key[..12]}) for the next builds (ADR-0071)."), draft.Id);
        }

        return cut;
    }

    /// <summary>The cut made from the files; the source's problems go to <paramref name="issues"/> (a log of its own) and into the cut.</summary>
    public static NoiseMapCut Compute(OverlayDraft draft, NoiseFiles files, NoiseMetric metric, double toleranceDegrees, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(files);
        var pieces = new List<NoisePiece>();
        var rows = files.Files.Sum(f => NoiseSource.Read(f.Raw.Path, f.Origin, metric, pieces, issues, f.Url, ct));
        var features = Draw(pieces, metric, toleranceDegrees, ct);
        var tiles = OverlayTiling.Cut(draft, features);
        return new NoiseMapCut(rows, [.. issues.Issues], [.. features.Select(f => f with { DetailGeometry = null })], tiles, OverlayTiling.Bounds(features));
    }

    /// <summary>The areas and the tile archive with the draft's metadata. Without areas no archive: the publisher reports it.</summary>
    public OverlayBuildOutput Output(OverlayDraft draft) =>
        new(draft, Features, Features.Count == 0 ? null : OverlayTiling.Archive(draft, Tiles, Bounds));

    /// <summary>An area to draw; also how a stored one is read back, so both have the same properties in the same order.</summary>
    internal static OverlayFeature Feature(string id, string name, Geometry geometry, string level, string origin, double areaKm2, Geometry? detail = null) =>
        new(id, name, geometry, new Dictionary<string, object?> { ["level"] = level, ["origin"] = origin, ["areaKm2"] = areaKm2 }, detail);

    /// <summary>The areas to draw: per origin and class, what is in that class and in no louder one, piece by piece. Public for tests.</summary>
    public static List<OverlayFeature> Draw(IReadOnlyList<NoisePiece> pieces, NoiseMetric metric, double toleranceDegrees, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(pieces);
        ArgumentNullException.ThrowIfNull(metric);
        var labels = metric.Categories.ToDictionary(c => c.Value, c => c.Label, StringComparer.Ordinal);
        var features = new List<OverlayFeature>();
        foreach (var origin in pieces.GroupBy(p => p.Origin).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            Geometry? louder = null;
            var quietest = origin.Min(p => p.From);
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
                if (quietest < from) // else no quieter class is left to cut it out of
                {
                    louder = louder is null ? merged : PlacePolygons.Merge([.. PlacePolygons.Areas(louder), .. PlacePolygons.Areas(merged)]);
                }

                var n = 0;
                foreach (var area in PlacePolygons.Areas(only).Where(p => p.Area >= SmallestPiece).OrderByDescending(p => p.Area).ThenBy(p => p.EnvelopeInternal.MinX).ThenBy(p => p.EnvelopeInternal.MinY))
                {
                    var shape = Laea3035.Unproject(area);
                    var level = NoiseMetric.ClassId(from);
                    features.Add(Feature($"{origin.Key}-{from}-{++n}", labels[level], Simplify(shape, toleranceDegrees), level, origin.Key,
                        Math.Round(area.Area / 1_000_000, 3, MidpointRounding.AwayFromZero), shape));
                }
            }
        }

        // Quiet classes first, so the loud ones are drawn on top.
        return [.. features.OrderBy(f => (string)f.Properties["level"]!, StringComparer.Ordinal)];
    }

    private static Geometry Simplify(Geometry shape, double toleranceDegrees) =>
        toleranceDegrees > 0 && TopologyPreservingSimplifier.Simplify(shape, toleranceDegrees) is Polygon { IsEmpty: false, IsValid: true } simple ? simple : shape;
}
