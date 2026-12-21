using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.IO;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;

/// <summary>One vector tile, uncompressed.</summary>
public sealed record CutTile(int Z, int X, int Y, byte[] Mvt);

/// <summary>
/// What the overlay draws, made from the full-resolution sites: each site simplified for the GeoJSON file (WKB, in the
/// features' order) and the vector tiles. Over a minute to make, so it is kept on disk between builds
/// (<see cref="ReducedCache"/>, ADR-0071). The archive's metadata (title, attribution) is not in it: it is written anew.
/// </summary>
public sealed record ProtectedAreaCut(IReadOnlyList<byte[]> Outlines, IReadOnlyList<CutTile> Tiles)
{
    /// <summary>
    /// The cut's version in its cache key (ADR-0071): bump it in the same change as anything that may change an outline or
    /// a tile (and add the new pinned hash in <c>ProtectedAreaCacheTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The cut's own code, relative to the solution folder.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Mmap/ProtectedAreaCut.cs",
        "Locatrix.BusinessLogic/Core/Overlays/OverlayTiling.cs",
        "Locatrix.BusinessLogic/Core/Tiles/MvtEncoder.cs",
        "Locatrix.BusinessLogic/Core/Tiles/TileMath.cs",
        "Locatrix.BusinessLogic/Core/Tiles/VectorTiler.cs",
    ];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, ["NetTopologySuite"]);

    /// <summary>
    /// The cache key: the code, the tolerance, the tiles' layer name and zooms, and every feature in order with its id,
    /// name, properties and full-resolution geometry (all that a tile holds).
    /// </summary>
    public static string CacheKey(OverlayDraft draft, IReadOnlyList<OverlayFeature> features, double toleranceDegrees)
    {
        ArgumentNullException.ThrowIfNull(draft);
        ArgumentNullException.ThrowIfNull(features);
        var wkb = new WKBWriter();
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var f in features)
        {
            sha.AppendData(JsonSerializer.SerializeToUtf8Bytes(new { f.Id, f.Name, f.Properties }));
            sha.AppendData(wkb.Write(f.DetailGeometry ?? f.Geometry));
        }

        return ReducedCache.Key(CodeHash,
        [
            string.Create(CultureInfo.InvariantCulture, $"tolerance {toleranceDegrees:R}"),
            string.Create(CultureInfo.InvariantCulture, $"tiles {OverlayTiling.LayerName(draft)} {draft.Tiles?.MinZoom} {draft.Tiles?.MaxZoom}"),
            $"features {Convert.ToHexStringLower(sha.GetHashAndReset())}",
        ]);
    }

    public static ProtectedAreaCut Compute(OverlayDraft draft, IReadOnlyList<OverlayFeature> features, double toleranceDegrees)
    {
        ArgumentNullException.ThrowIfNull(features);
        var wkb = new WKBWriter();
        return new ProtectedAreaCut(
            [.. features.Select(f => wkb.Write(Simplify(f.DetailGeometry ?? f.Geometry, toleranceDegrees)))],
            [.. OverlayTiling.Cut(draft, features).OrderBy(t => t.Key).Select(t => new CutTile(t.Key.Z, t.Key.X, t.Key.Y, t.Value))]);
    }

    /// <summary>The features with their simplified geometry, and the tile archive with the draft's metadata.</summary>
    public OverlayBuildOutput Output(OverlayDraft draft, IReadOnlyList<OverlayFeature> features)
    {
        var wkb = new WKBReader();
        return new OverlayBuildOutput(
            draft,
            [.. features.Zip(Outlines, (f, outline) => f with { Geometry = wkb.Read(outline) })],
            OverlayTiling.Archive(draft, Tiles.ToDictionary(t => (t.Z, t.X, t.Y), t => t.Mvt), OverlayTiling.Bounds(features)));
    }

    private static Geometry Simplify(Geometry geometry, double toleranceDegrees)
    {
        var simplified = TopologyPreservingSimplifier.Simplify(geometry, toleranceDegrees);
        if (!simplified.IsValid)
        {
            simplified = GeometryFixer.Fix(simplified);
        }

        return simplified is Polygon or MultiPolygon ? simplified : geometry;
    }
}
