using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.IO;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;
using NetTopologySuite.Operation.Union;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;

/// <summary>Areas of one UAT in "latitude-corrected square degrees" (proportional to km²).</summary>
public sealed record UatAreas(double Total, double Any, double Natura2000);

/// <summary>
/// The protected area inside each UAT, from both layers at full resolution: about a minute, so the areas are kept on disk
/// between builds (<see cref="ReducedCache"/>, ADR-0071). The key holds this file, the package and the inputs as they are
/// (<see cref="CacheKey"/>), not the code that read them.
/// </summary>
public static class ProtectedAreaOverlap
{
    /// <summary>
    /// The measure's version in its cache key (ADR-0071): bump it in the same change as anything that may change an area
    /// (and add the new pinned hash in <c>ProtectedAreaCacheTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The measure's own code, relative to the solution folder.</summary>
    public static readonly IReadOnlyList<string> CodePaths = ["Locatrix.BusinessLogic/Countries/RO/Sources/Mmap/ProtectedAreaOverlap.cs"];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, ["NetTopologySuite"]);

    /// <summary>
    /// The cache key: the code, the geography and everything <see cref="Compute"/> reads, by content: each UAT's id and
    /// polygon, and each site's group and polygon in the sites' order (the order pieces are merged in follows it).
    /// </summary>
    public static string CacheKey(IReadOnlyDictionary<string, Geometry> uats, IReadOnlyList<ProtectedSite> sites, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(uats);
        ArgumentNullException.ThrowIfNull(sites);
        var wkb = new WKBWriter();
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        void Add(string text, Geometry geometry)
        {
            sha.AppendData(Encoding.UTF8.GetBytes(text + "\n"));
            sha.AppendData(wkb.Write(geometry));
        }

        foreach (var (id, polygon) in uats.OrderBy(u => u.Key, StringComparer.Ordinal))
        {
            Add(id, polygon);
        }

        var uatsHash = Convert.ToHexStringLower(sha.GetHashAndReset());
        foreach (var site in sites)
        {
            Add(site.Group, site.Geometry);
        }

        return ReducedCache.Key(CodeHash, [$"geography {BoundaryInputs.GeographyHash(geography)}", $"uats {uatsHash}", $"sites {Convert.ToHexStringLower(sha.GetHashAndReset())}"]);
    }

    public static bool IsNatura2000(ProtectedSite s) => s.Group.StartsWith("natura2000", StringComparison.Ordinal);

    public static Dictionary<string, UatAreas> Compute(IReadOnlyDictionary<string, Geometry> uats, IReadOnlyList<ProtectedSite> sites)
    {
        var tree = new STRtree<ProtectedSite>();
        foreach (var site in sites)
        {
            tree.Insert(site.Geometry.EnvelopeInternal, site);
        }

        tree.Build();
        var result = new ConcurrentDictionary<string, UatAreas>(StringComparer.Ordinal);
        Parallel.ForEach(uats, pair =>
        {
            var (id, uat) = pair;
            var weight = Math.Cos(uat.EnvelopeInternal.Centre.Y * Math.PI / 180);
            var candidates = tree.Query(uat.EnvelopeInternal);
            var pieces = candidates
                .Select(s => (Site: s, Piece: OverlayNGRobust.Overlay(uat, s.Geometry, SpatialFunction.Intersection)))
                .Where(p => !p.Piece.IsEmpty && p.Piece.Area > 0)
                .ToList();

            double UnionArea(IEnumerable<Geometry> parts)
            {
                var list = parts.ToList();
                return list.Count switch
                {
                    0 => 0,
                    1 => list[0].Area,
                    _ => UnaryUnionOp.Union(list).Area,
                };
            }

            result[id] = new UatAreas(
                uat.Area * weight,
                Math.Min(uat.Area, UnionArea(pieces.Select(p => p.Piece))) * weight,
                Math.Min(uat.Area, UnionArea(pieces.Where(p => IsNatura2000(p.Site)).Select(p => p.Piece))) * weight);
        });

        return new Dictionary<string, UatAreas>(result, StringComparer.Ordinal);
    }
}
