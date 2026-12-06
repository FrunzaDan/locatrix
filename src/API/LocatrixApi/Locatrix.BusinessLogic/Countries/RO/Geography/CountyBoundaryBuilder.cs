using System.IO.Compression;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Coverage;
using NetTopologySuite.Features;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO.Converters;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// Builds county (NUTS 3) polygons from the ANCPI-derived HDX COD-AB dataset (ADR-0004): matches every polygon to a
/// canonical county by name, simplifies the whole coverage at once (no gaps/overlaps between neighbours), and writes
/// compact RFC 7946 GeoJSON (EPSG:4326, 5 decimals ≈ 1 m).
/// </summary>
public sealed class CountyBoundaryBuilder(IRawStore raw) : IBoundarySource
{
    private const string HdxPackage = "cod-ab-rou";
    private const string CountyLayerFile = "rou_admin2.geojson";
    private static readonly JsonSerializerOptions GeoJsonOptions = new() { Converters = { new GeoJsonConverterFactory() } };

    /// <summary>Simplification tolerance in degrees (~300 m), adequate for national/regional choropleths.</summary>
    public double ToleranceDegrees { get; init; } = 0.003;

    public string Level => GeoLevels.Nuts3;

    /// <summary>The county coverage gives the country's bounding box.</summary>
    public bool FramesCountry => true;

    public async Task<BoundaryArtifact> BuildAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        var coverage = await LoadCoverageAsync(geography, issues, ct);
        var envelope = new Envelope();
        foreach (var g in coverage.Geometries)
        {
            envelope.ExpandToInclude(g.EnvelopeInternal);
        }

        var bytes = BoundaryGeoJson.Write(coverage.Counties.Select((c, i) => (c, coverage.Geometries[i])));
        issues.Info("geo.boundaries", $"{coverage.Counties.Count} county polygons, {bytes.Length / 1024} KB after simplification.", coverage.SourceUrl);

        return new BoundaryArtifact(GeoLevels.Nuts3, bytes, BoundaryGeoJson.Bbox(envelope), coverage.Counties.Count, coverage.SourceUrl, SourceRegistry.HdxAncpi.Id);
    }

    /// <summary>
    /// The county polygons as published: matched to the counties by name (every problem reported to
    /// <paramref name="issues"/>) and simplified as one coverage, so neighbours share their edges exactly. The
    /// development regions (<see cref="RegionBoundaryBuilder"/>) are dissolved from the same coverage.
    /// </summary>
    public async Task<CountyCoverage> LoadCoverageAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var ckan = new CkanClient(raw, "hdx", "https://data.humdata.org");
        var package = await ckan.PackageShowAsync(HdxPackage, ct);
        var resource = package.Resources.FirstOrDefault(r => r.Url.EndsWith(".geojson.zip", StringComparison.OrdinalIgnoreCase))
                       ?? throw new InvalidDataException($"HDX package {HdxPackage} has no GeoJSON zip resource.");

        var file = await raw.GetAsync("hdx", resource.Url, ct);
        using var zip = new ZipArchive(new MemoryStream(file.ReadAllBytes()), ZipArchiveMode.Read);
        var entry = zip.GetEntry(CountyLayerFile) ?? throw new InvalidDataException($"{CountyLayerFile} missing in {resource.Url}");

        FeatureCollection source;
        await using (var stream = entry.Open())
        {
            source = await JsonSerializer.DeserializeAsync<FeatureCollection>(stream, GeoJsonOptions, ct)
                     ?? throw new InvalidDataException("Empty boundary file.");
        }

        var matched = new List<(GeoEntity Entity, Geometry Geometry)>();
        foreach (var feature in source)
        {
            var name = feature.Attributes["adm2_name"]?.ToString() ?? "";
            var match = geography.Matcher.MatchName(GeoLevels.Nuts3, name);
            if (!match.IsMatch)
            {
                issues.Error(IssueCodes.GeoUnmatched, $"Boundary '{name}' does not match a county.", HdxPackage);
                continue;
            }

            matched.Add((match.Entity!, feature.Geometry));
        }

        var expected = geography.AtLevel(GeoLevels.Nuts3).Select(e => e.Id).ToHashSet();
        var missing = expected.Except(matched.Select(m => m.Entity.Id)).ToList();
        if (missing.Count > 0)
        {
            issues.Error(IssueCodes.GeoUnmatched, $"Counties without boundaries: {string.Join(", ", missing)}");
        }

        if (matched.GroupBy(m => m.Entity.Id).Any(g => g.Count() > 1))
        {
            issues.Error(IssueCodes.DuplicateObservation, "More than one boundary matched the same county.");
        }

        var simplified = CoverageSimplifier.Simplify(matched.Select(m => m.Geometry).ToArray(), ToleranceDegrees);
        return new CountyCoverage([.. matched.Select(m => m.Entity)], simplified, resource.Url);
    }
}

/// <summary>The simplified county polygons, in the same order as their counties, and the file they came from.</summary>
public sealed record CountyCoverage(IReadOnlyList<GeoEntity> Counties, IReadOnlyList<Geometry> Geometries, string SourceUrl);
