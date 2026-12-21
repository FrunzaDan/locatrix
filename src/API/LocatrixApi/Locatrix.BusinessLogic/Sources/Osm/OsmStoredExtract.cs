using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using NetTopologySuite;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// The elements <see cref="OsmPoiExtract"/> found in an extract, in the form kept on disk between builds
/// (<see cref="ReducedCache"/>, ADR-0071): every double, tag and polygon as read, and the elements that could not be
/// placed, so each build reports them again. Which municipality a point lies in is not stored: it is found on every build.
/// </summary>
public sealed record OsmStoredExtract(
    OsmPbfHeader Header, IReadOnlyList<OsmStoredPoi> Pois, IReadOnlyList<OsmUnplaced> Unplaced, long NodesRead, long WaysRead, long RelationsRead)
{
    /// <summary>
    /// The extraction's version in its cache key (ADR-0071): bump it in the same change as anything outside this folder
    /// that may change what is found (and add the new pinned hash in <c>OsmStoredExtractTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>
    /// The whole folder, not only the reader: some filters are code (<see cref="OsmPharmacies.Matches(OsmTags)"/>,
    /// <see cref="OsmTransportStops.Matches(OsmTags)"/>), and a new one anywhere here must never meet an old entry.
    /// </summary>
    public static readonly IReadOnlyList<string> CodePaths = ["Locatrix.BusinessLogic/Sources/Osm/"];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, ["NetTopologySuite"]);

    private static readonly NtsGeometryServices Geometries = new(new PrecisionModel(), 4326);

    /// <summary>The disk cache's area: one entry per country.</summary>
    public static string CacheArea(string countryCode)
    {
        ArgumentNullException.ThrowIfNull(countryCode);
        return $"{countryCode.ToLowerInvariant()}-osm-extract";
    }

    /// <summary>The cache key: the code, the extract and every condition of every filter.</summary>
    public static string CacheKey(string extractSha256, IReadOnlyList<OsmTagFilter> filters)
    {
        ArgumentNullException.ThrowIfNull(filters);
        return ReducedCache.Key(CodeHash, [extractSha256, .. filters.Select(f => $"filter {JsonSerializer.Serialize(new { f.Match, f.Except })}")]);
    }

    public static OsmStoredExtract Of(OsmPoiResult result)
    {
        ArgumentNullException.ThrowIfNull(result);
        var wkb = new WKBWriter();
        return new OsmStoredExtract(
            result.Header,
            [.. result.Pois.Select(p => new OsmStoredPoi(p.Type, p.Id, p.Location.X, p.Location.Y, p.Shape, p.Tags, p.Area is null ? null : wkb.Write(p.Area)))],
            result.Unplaced, result.NodesRead, result.WaysRead, result.RelationsRead);
    }

    public OsmPoiResult ToResult()
    {
        var factory = Geometries.CreateGeometryFactory();
        var wkb = new WKBReader(Geometries);
        return new OsmPoiResult(
            Header,
            [.. Pois.Select(p => new OsmPoi(p.Type, p.Id, factory.CreatePoint(new Coordinate(p.X, p.Y)), p.Shape, p.Tags, p.Area is null ? null : wkb.Read(p.Area)))],
            Unplaced, NodesRead, WaysRead, RelationsRead);
    }
}

/// <summary>An <see cref="OsmPoi"/> with its point as two numbers and its area as WKB.</summary>
public sealed record OsmStoredPoi(OsmElementType Type, long Id, double X, double Y, OsmShape Shape, IReadOnlyDictionary<string, string> Tags, byte[]? Area);
