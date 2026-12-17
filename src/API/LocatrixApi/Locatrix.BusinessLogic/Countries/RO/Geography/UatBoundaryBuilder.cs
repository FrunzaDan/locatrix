using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Coverage;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.IO.Converters;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// Builds municipality (UAT) polygons from ANCPI's "AU Unități administrative" feature service (RELUAT project,
/// CC BY 4.0; Documentation/Research/05-gods-eye.md §4.1). Features carry the SIRUTA code in <c>nationalCode</c>. Polygons
/// coded as localities (the six Bucharest sectors) are merged into their UAT. The coverage is fetched at full
/// resolution (server-side simplification would break shared borders), checked, and simplified as a whole.
/// </summary>
public sealed class UatBoundaryBuilder(IRawStore raw) : IBoundarySource, ILowestLevelPolygons, IDisposable
{
    public const string ServiceUrl =
        "https://services-eu1.arcgis.com/tt6hwS9xmcvnRjQC/arcgis/rest/services/AUAdministrativeUnitRomania/FeatureServer/1";

    private const string RawSource = "ancpi";

    /// <summary>
    /// Polygons are read packed (<see cref="PackedGeometry"/>, 16 bytes a point instead of 40): 4.5 M points kept for the run
    /// (2026-12: ~70 MB instead of ~174 MB), and every polygon made from them (repairs, merges, cuts) is packed as well.
    /// </summary>
    private static readonly JsonSerializerOptions GeoJsonOptions = new() { Converters = { new GeoJsonConverterFactory(PackedGeometry.Factory(4326)) } };

    /// <summary>The polygons as parsed, repaired and merged, shared by the steps of a run that read them (one parse per run).</summary>
    private readonly RunMemo<Dictionary<string, Geometry>> _polygons = new();

    /// <summary>Features per request. Full-resolution pages are large (~32 KB per feature) and slow to generate.</summary>
    public int PageSize { get; init; } = 400;

    /// <summary>Simplification tolerance in degrees (~80–110 m), fine for municipality choropleths.</summary>
    public double ToleranceDegrees { get; init; } = 0.001;

    /// <summary>Output precision: 4 decimals ≈ 10 m, well below the simplification tolerance.</summary>
    public int Decimals { get; init; } = 4;

    /// <summary>
    /// Zooms of the vector tiles (ADR-0016, 2026-12-02 amendment). From 4 the whole country fits a phone screen; at 10 a
    /// tile unit is about 7 m on the ground in Romania and MapLibre over-zooms beyond it. Null: no tiles.
    /// </summary>
    public (int Min, int Max)? TileZooms { get; init; } = (0, 10);

    /// <summary>Tile simplification per zoom, in tile units (4096 per tile; 2 units ≈ a quarter of a pixel).</summary>
    public double TileToleranceUnits { get; init; } = 2;

    public string Level => GeoLevels.Lau;

    public string SourceUrl => ServiceUrl;

    /// <summary>The polygons are ANCPI's; their ids come from SIRUTA.</summary>
    public IReadOnlyList<string> SourceIds => [SourceRegistry.AncpiUat.Id, SirutaRegister.Source.Id];

    public bool FramesCountry => false;

    public async Task<BoundaryArtifact> BuildAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        var merged = await LoadAsync(geography, issues, ct);
        var entities = merged.Keys.OrderBy(id => id, StringComparer.Ordinal).Select(id => geography.Matcher.ById(id)!).ToList();
        var geometries = entities.Select(e => merged[e.Id]).ToArray();

        var invalidEdges = CoverageValidator.Validate(geometries).Count(g => g is not null);
        if (invalidEdges > 0)
        {
            issues.Warning("geo.coverage",
                $"{invalidEdges} UAT polygons have borders that do not match their neighbours exactly; simplification may leave small gaps there.",
                ServiceUrl);
        }

        var simplified = CoverageSimplifier.Simplify(geometries, ToleranceDegrees);
        var envelope = new Envelope();
        foreach (var g in simplified)
        {
            envelope.ExpandToInclude(g.EnvelopeInternal);
        }

        var bytes = BoundaryGeoJson.Write(entities.Select((e, i) => (e, simplified[i])), Decimals);
        issues.Info("geo.boundaries", $"{entities.Count} UAT polygons, {bytes.Length / 1024} KB after simplification.", ServiceUrl);

        // The tiles start from the full-resolution coverage: the GeoJSON's 100 m simplification is too coarse up close.
        BoundaryTileArchive? tiles = null;
        if (TileZooms is var (minZoom, maxZoom))
        {
            tiles = BoundaryTiling.Build(GeoLevels.Lau, "Municipalities (UAT)", entities.Zip(geometries).ToList(),
                minZoom, maxZoom, TileToleranceUnits, SourceRegistry.AncpiUat.Attribution);
            issues.Info("geo.tiles", BoundaryTiling.Describe(tiles), ServiceUrl);
        }

        return new BoundaryArtifact(GeoLevels.Lau, bytes, BoundaryGeoJson.Bbox(envelope), entities.Count, ServiceUrl, SourceRegistry.AncpiUat.Id, tiles);
    }

    /// <summary>
    /// The full-resolution UAT polygons by UAT id (repaired and merged; from the raw cache after the first download). The
    /// source files are requested on every call, so each step that reads the polygons records them (ADR-0038); the parse is
    /// done once per run for the same files and geography (<see cref="RunMemo{T}"/>), its issues given again to each
    /// caller. The dictionary is the caller's own; the polygons are shared and must not be changed.
    /// </summary>
    public async Task<Dictionary<string, Geometry>> LoadAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var countFile = await raw.GetAsync(RawSource, $"{ServiceUrl}/query?where=1%3D1&returnCountOnly=true&f=json", ct);
        var total = ParseCount(countFile.ReadAllBytes());

        var pages = new List<RawFile>();
        for (var offset = 0; offset < total; offset += PageSize)
        {
            var url = string.Create(CultureInfo.InvariantCulture,
                $"{ServiceUrl}/query?where=1%3D1&outFields=nationalCode&outSR=4326&f=geojson&geometryPrecision=6&orderByFields=OBJECTID&resultOffset={offset}&resultRecordCount={PageSize}");
            pages.Add(await raw.GetAsync(RawSource, url, ct));
        }

        var key = string.Join('|', [BoundaryInputs.GeographyHash(geography), countFile.Sha256, .. pages.Select(p => p.Sha256)]);
        var merged = await _polygons.GetAsync(key, issues, (log, _) => Task.FromResult(Parse(pages, total, geography, log)), ct);
        return new Dictionary<string, Geometry>(merged, StringComparer.Ordinal);
    }

    /// <summary>How many times this builder parsed the polygons (not reused).</summary>
    public int PolygonLoads => _polygons.Loads;

    public void Dispose() => _polygons.Dispose();

    private static Dictionary<string, Geometry> Parse(IReadOnlyList<RawFile> pages, int total, GeographyReference geography, IssueLog issues)
    {
        var features = new List<(string Code, Geometry Geometry)>(total);
        foreach (var page in pages)
        {
            features.AddRange(ParsePage(page.ReadAllBytes()));
        }

        if (features.Count != total)
        {
            issues.Error(IssueCodes.SourceSchemaChanged, $"The service reports {total} features but {features.Count} were returned.", ServiceUrl);
        }

        return MatchAndMerge(RepairInvalid(features, issues), geography, issues);
    }

    /// <summary>
    /// Maps each polygon's SIRUTA code to its UAT and merges polygons that belong to the same UAT. Unknown codes and
    /// UATs without a polygon are reported; more than 1 % of UATs missing is an error.
    /// </summary>
    public static Dictionary<string, Geometry> MatchAndMerge(
        IReadOnlyList<(string Code, Geometry Geometry)> features, GeographyReference geography, IssueLog issues)
    {
        var parts = new Dictionary<string, List<Geometry>>(StringComparer.Ordinal);
        foreach (var (code, geometry) in features)
        {
            var uat = geography.MunicipalityOf(code);
            if (uat is null)
            {
                issues.Warning(IssueCodes.GeoUnmatched, $"Polygon with SIRUTA code '{code}' matches no UAT in the SIRUTA edition.", ServiceUrl);
                continue;
            }

            if (!parts.TryGetValue(uat.Id, out var list))
            {
                parts[uat.Id] = list = [];
            }

            list.Add(geometry);
        }

        var merged = new Dictionary<string, Geometry>(StringComparer.Ordinal);
        foreach (var (id, list) in parts)
        {
            if (list.Count == 1)
            {
                merged[id] = list[0];
                continue;
            }

            merged[id] = CoverageUnion.Union(list.ToArray());
            issues.Info("geo.merged", $"{list.Count} polygons merged into {id} ({geography.Matcher.ById(id)?.Name}).", ServiceUrl);
        }

        var expected = geography.AtLevel(GeoLevels.Lau).Select(e => e.Id).ToList();
        var missing = expected.Where(id => !merged.ContainsKey(id)).ToList();
        if (missing.Count > 0)
        {
            var message = $"{missing.Count} UATs have no polygon: {string.Join(", ", missing.Take(20))}{(missing.Count > 20 ? ", …" : "")}";
            if (missing.Count > expected.Count / 100)
            {
                issues.Error(IssueCodes.GeoUnmatched, message, ServiceUrl);
            }
            else
            {
                issues.Warning(IssueCodes.GeoUnmatched, message, ServiceUrl);
            }
        }

        return merged;
    }

    /// <summary>
    /// Repairs polygons that are not valid (self-intersecting rings and similar), which the coverage operations
    /// cannot process, and reports which ones were changed.
    /// </summary>
    public static IReadOnlyList<(string Code, Geometry Geometry)> RepairInvalid(
        IReadOnlyList<(string Code, Geometry Geometry)> features, IssueLog issues)
    {
        var repaired = new List<string>();
        var result = features.Select(f =>
        {
            if (f.Geometry.IsValid)
            {
                return f;
            }

            repaired.Add(f.Code);
            return (f.Code, GeometryFixer.Fix(f.Geometry));
        }).ToList();

        if (repaired.Count > 0)
        {
            issues.Warning("geo.invalid",
                $"{repaired.Count} polygons were not valid geometries (e.g. self-intersecting borders) and were repaired before use; SIRUTA codes: {string.Join(", ", repaired.Take(30))}{(repaired.Count > 30 ? ", …" : "")}.",
                ServiceUrl);
        }

        return result;
    }

    public static int ParseCount(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        return doc.RootElement.TryGetProperty("count", out var count)
            ? count.GetInt32()
            : throw new InvalidDataException("Feature count missing in the service response.");
    }

    /// <summary>Reads (nationalCode, polygon) pairs from one GeoJSON page; an error response fails loudly.</summary>
    public static IEnumerable<(string Code, Geometry Geometry)> ParsePage(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        if (doc.RootElement.TryGetProperty("error", out var error))
        {
            throw new InvalidDataException($"Feature service error: {error.GetRawText()}");
        }

        var result = new List<(string, Geometry)>();
        foreach (var feature in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            var code = feature.GetProperty("properties").GetProperty("nationalCode").GetString()
                       ?? throw new InvalidDataException("Feature without nationalCode.");
            var geometry = feature.GetProperty("geometry").Deserialize<Geometry>(GeoJsonOptions)
                           ?? throw new InvalidDataException($"Feature {code} has no geometry.");
            result.Add((code.Trim(), geometry));
        }

        return result;
    }
}
