using System.Collections.Concurrent;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;
using NetTopologySuite.Operation.Union;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;

/// <summary>
/// Share of each municipality's (UAT's) area that lies inside protected natural areas, computed by Locatrix by
/// overlaying the ministry's protected-area polygons on ANCPI's UAT polygons (both full resolution). Overlapping
/// sites are merged first, so an area is counted once. County and national values divide summed areas.
/// </summary>
public sealed class ProtectedAreaShareBuilder(UatBoundaryBuilder uats) : IDatasetBuilder, IRomaniaSpecific, IRareStep
{
    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition AnyShare = new(
        "protected_area_share", "Area in protected natural areas",
        "Share of the area inside at least one protected natural area: Natura 2000 site, national designation (park, reserve, natural monument), Ramsar or UNESCO site.",
        "% of area", Aggregation.None, 1, Derived,
        "area inside at least one protected natural area ÷ total area × 100, from the polygons");

    public static readonly IndicatorDefinition Natura2000Share = new(
        "natura2000_share", "Area in Natura 2000 sites",
        "Share of the area inside at least one Natura 2000 site (habitats or birds directive).",
        "% of area", Aggregation.None, 1, Derived,
        "area inside at least one Natura 2000 site ÷ total area × 100, from the polygons");

    public string DatasetId => "ro-protected-area-share";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [AnyShare, Natura2000Share];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var source = await ProtectedAreasSource.LoadAsync(context.Raw, context.Issues, n => context.RowsRead = n, ct);

        var uatIssues = new IssueLog();
        var polygons = await uats.LoadAsync(context.Geography, uatIssues, ct);
        if (uatIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
        }

        context.Issues.Info("geo.boundaries", $"{polygons.Count} UAT polygons at full resolution (their own problems are reported under boundaries-lau).", UatBoundaryBuilder.ServiceUrl);

        var period = PeriodOf(source.SourceUpdatedAt) ?? throw new InvalidDataException("The protected-area layer carries no date.");
        var shares = Compute(polygons, source.Sites);
        var observations = new List<Observation>();
        foreach (var (indicator, filter) in new[] { (AnyShare, (Func<ProtectedSite, bool>?)null), (Natura2000Share, IsNatura2000) })
        {
            observations.AddRange(Aggregate(indicator.Id, period, shares, filter is null ? s => s.Any : s => s.Natura2000, context.Geography, context.Issues));
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Protected natural areas: share of area",
            "Share of every municipality's (UAT's), county's and the country's area inside protected natural areas, overall and for Natura 2000 sites. Computed by Locatrix by overlaying the Ministry of Environment's protected-area polygons on ANCPI's UAT polygons.",
            Categories.Environment,
            ["environment", "protected areas", "natura 2000", "uat"],
            [SourceRegistry.ProtectedAreas.Id, SourceRegistry.AncpiUat.Id, SirutaRegister.Source.Id],
            TemporalResolution.Snapshot,
            "When the ministry updates the protected-area layer",
            DraftIndicators,
            [source.SourceUrl, UatBoundaryBuilder.ServiceUrl],
            source.RetrievedAt,
            source.SourceUpdatedAt,
            [
                $"Protected areas as of {source.SourceUpdatedAt?[..Math.Min(10, source.SourceUpdatedAt.Length)] ?? "the download date"}; the period {period} is the year of that version.",
                "Overlapping sites are merged before measuring, so every hectare is counted once.",
                "Areas are measured on longitude/latitude polygons corrected for latitude (cos φ); the error on a share is far below 0.1 percentage points.",
                "County and national values divide the summed protected area by the summed UAT area (a ratio of sums).",
                "Marine parts of sites are outside every UAT and are not counted.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Areas of one UAT in "latitude-corrected square degrees" (proportional to km²).</summary>
    public sealed record UatAreas(double Total, double Any, double Natura2000);

    private static bool IsNatura2000(ProtectedSite s) => s.Group.StartsWith("natura2000", StringComparison.Ordinal);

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

    /// <summary>
    /// UAT shares, and county/national shares as ratios of summed areas. A county gets a value only when every one of
    /// its UATs has a polygon, the country only when every county has a value; gaps are reported.
    /// </summary>
    public static List<Observation> Aggregate(
        string indicatorId, string period, IReadOnlyDictionary<string, UatAreas> areas, Func<UatAreas, double> part,
        GeographyReference geography, IssueLog issues)
    {
        double Share(double numerator, double total) => Math.Round(numerator / total * 100, 4, MidpointRounding.AwayFromZero);

        var result = areas
            .Where(p => p.Value.Total > 0)
            .OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => new Observation(indicatorId, p.Key, period, Share(part(p.Value), p.Value.Total)))
            .ToList();

        var counties = new List<(string Id, double Part, double Total)>();
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3).OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            var members = geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == county.Id).ToList();
            var measured = members.Where(u => areas.TryGetValue(u.Id, out var a) && a.Total > 0).Select(u => areas[u.Id]).ToList();
            if (members.Count == 0 || measured.Count != members.Count)
            {
                issues.Warning(Domain.Build.IssueCodes.SourceMissingPeriod,
                    $"{indicatorId}: county {county.Id} has {measured.Count} of {members.Count} UAT polygons; no county value.");
                continue;
            }

            counties.Add((county.Id, measured.Sum(part), measured.Sum(a => a.Total)));
        }

        result.AddRange(counties.Select(c => new Observation(indicatorId, c.Id, period, Share(c.Part, c.Total))));
        if (counties.Count == geography.AtLevel(GeoLevels.Nuts3).Count())
        {
            result.Add(new Observation(indicatorId, geography.CountryCode, period, Share(counties.Sum(c => c.Part), counties.Sum(c => c.Total))));
        }

        return result;
    }

    public static string? PeriodOf(string? date) =>
        date is { Length: >= 4 } && int.TryParse(date[..4], NumberStyles.None, CultureInfo.InvariantCulture, out var year)
            ? year.ToString(CultureInfo.InvariantCulture)
            : null;
}
