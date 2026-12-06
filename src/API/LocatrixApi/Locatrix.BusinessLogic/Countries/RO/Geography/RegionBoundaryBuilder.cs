using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Operation.Union;
using NetTopologySuite.Operation.Valid;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// Development region (NUTS 2) polygons dissolved from the published county coverage (ADR-0035): the same HDX COD-AB file,
/// matched and simplified as for the counties (<see cref="CountyBoundaryBuilder.LoadCoverageAsync"/>), then each region's
/// counties joined with a coverage union. The simplified counties share their edges exactly, so the union leaves no
/// slivers and a region's outline is its counties' outer edge, vertex for vertex. No new source, no new licence.
/// </summary>
public sealed class RegionBoundaryBuilder(CountyBoundaryBuilder counties) : IBoundarySource
{
    public string Level => GeoLevels.Nuts2;

    /// <summary>The counties give the country's bounding box; the regions cover the same area.</summary>
    public bool FramesCountry => false;

    public async Task<BoundaryArtifact> BuildAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var regions = geography.AtLevel(GeoLevels.Nuts2).ToList();
        if (regions.Count == 0)
        {
            throw new InvalidDataException("The geography has no development regions (NUTS 2); see the geography step.");
        }

        var coverage = await counties.LoadCoverageAsync(geography, issues, ct);
        var dissolved = Dissolve(regions, coverage, issues);
        var envelope = new Envelope();
        foreach (var (_, geometry) in dissolved)
        {
            envelope.ExpandToInclude(geometry.EnvelopeInternal);
        }

        var bytes = BoundaryGeoJson.Write(dissolved);
        issues.Info("geo.boundaries",
            $"{dissolved.Count} development region polygons dissolved from {coverage.Counties.Count} simplified county polygons, {bytes.Length / 1024} KB.",
            coverage.SourceUrl);
        return new BoundaryArtifact(GeoLevels.Nuts2, bytes, BoundaryGeoJson.Bbox(envelope), dissolved.Count, coverage.SourceUrl, SourceRegistry.HdxAncpi.Id);
    }

    /// <summary>
    /// Each region's counties (by NUTS code, <see cref="DevelopmentRegions.RegionOf"/>) joined into one polygon. The fast
    /// coverage union keeps a source polygon's defects: some HDX county rings touch themselves (an "inverted hole",
    /// e.g. Cluj and Alba in the 2026 file), which leaves the region invalid. Such a region is joined again with the
    /// overlay union after <see cref="GeometryFixer"/> mends the defective counties (an inverted hole becomes a hole; no
    /// edge moves, so the area is unchanged), and the source defect is reported. A region
    /// without county polygons, or one still invalid, is an error: the level is then not published.
    /// </summary>
    public static IReadOnlyList<(GeoEntity Region, Geometry Geometry)> Dissolve(
        IReadOnlyList<GeoEntity> regions, CountyCoverage coverage, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(regions);
        ArgumentNullException.ThrowIfNull(coverage);
        ArgumentNullException.ThrowIfNull(issues);
        var byRegion = coverage.Counties
            .Select((county, i) => (Region: DevelopmentRegions.RegionOf(county.Codes.Code(GeoCodeSchemes.Nuts) ?? county.Id), County: county, Geometry: coverage.Geometries[i]))
            .GroupBy(c => c.Region, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Select(c => (c.County, c.Geometry)).ToArray(), StringComparer.Ordinal);

        var result = new List<(GeoEntity, Geometry)>(regions.Count);
        foreach (var region in regions)
        {
            if (!byRegion.TryGetValue(region.Codes.Code(GeoCodeSchemes.Nuts) ?? region.Id, out var parts))
            {
                issues.Error(IssueCodes.GeoUnmatched, $"Development region {region.Id} {region.Name} has no county polygon.");
                continue;
            }

            var geometries = parts.Select(p => p.Geometry).ToArray();
            var union = NetTopologySuite.Coverage.CoverageUnion.Union(geometries);
            if (!union.IsValid)
            {
                var reason = new IsValidOp(union).ValidationError?.Message;
                union = UnaryUnionOp.Union(geometries.Select(g => g.IsValid ? g : GeometryFixer.Fix(g)).ToArray());
                var defective = parts.Where(p => !p.Geometry.IsValid).Select(p => p.County.Name).ToList();
                issues.Info("geo.boundaries",
                    $"Development region {region.Id} {region.Name}: {defective.Count} of its {parts.Length} source county polygons are not valid "
                    + $"({(defective.Count > 0 ? string.Join(", ", defective) : "none")}; the coverage union read: {reason}); repaired and joined with the overlay union instead.");
            }

            if (union is not (Polygon or MultiPolygon) || !union.IsValid)
            {
                issues.Error(IssueCodes.ValueInvalid,
                    $"Development region {region.Id} {region.Name}: the union of its {parts.Length} counties is not a valid polygon ({union.GeometryType}).");
                continue;
            }

            result.Add((region, union));
        }

        return result;
    }
}
