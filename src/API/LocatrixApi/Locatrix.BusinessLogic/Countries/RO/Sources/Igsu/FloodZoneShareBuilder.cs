using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>
/// Share of each municipality's (UAT's) area inside IGSU's 10-year flood zones, overall and by water-depth class,
/// computed by Locatrix at full resolution from the same pass over the file as the flood overlay (ADR-0017). County and
/// national values divide summed areas, as for the protected-area share.
/// </summary>
public sealed class FloodZoneShareBuilder(FloodZoneAnalysis analysis, FloodValidity validity) : IDatasetBuilder, IRomaniaSpecific, IRareStep, IValidityChecked
{
    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition AnyShare = new(
        "flood_zone_share", "Area in the 10-year flood zone",
        "Share of the area that IGSU expects to be flooded by a 10-year flood (any water depth).",
        "% of area", Aggregation.None, 2, Derived,
        "area inside IGSU's 10-year flood zones ÷ total area × 100, from the polygons", IndicatorDirection.LowerIsBetter);

    public static IReadOnlyList<IndicatorDefinition> DepthShares { get; } = FloodZonesSource.Depths
        .Select(d => new IndicatorDefinition(
            $"flood_{d.Value}_depth_share", $"Area in the 10-year flood zone, {d.Label.ToLowerInvariant()}",
            $"Share of the area that IGSU expects to be flooded by a 10-year flood with {d.Label.ToLowerInvariant()} (IGSU's class).",
            "% of area", Aggregation.None, 2, Derived,
            $"area of IGSU's {d.Value}-depth 10-year flood zones ÷ total area × 100, from the polygons", IndicatorDirection.LowerIsBetter))
        .ToList();

    public string DatasetId => "ro-flood-zone-share";

    public Task<SourceValidity?> ValidUntilAsync(IRawStore raw, GeographyReference geography, CancellationToken ct) =>
        validity.ValidUntilAsync(raw, geography, ct);

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [AnyShare, .. DepthShares];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var (file, result) = await analysis.GetAsync(context.Raw, context.Geography, context.Issues, ct);
        context.RowsRead = result.Catalog.HazardRows;
        var facts = FloodZonesReport.Report(result, context.Issues);

        var merged = result.Uats.Where(u => u.Value.Measure.Merged).Select(u => u.Key).Order(StringComparer.Ordinal).ToList();
        context.Issues.Info("value.overlaps",
            merged.Count == 0
                ? $"No flood areas overlap inside any of the {result.Uats.Count} UATs (checked per UAT): areas were summed."
                : $"Flood areas may overlap in {merged.Count} of {result.Uats.Count} UATs; their areas were merged before measuring: {string.Join(", ", merged.Take(20))}{(merged.Count > 20 ? ", …" : "")}.");
        var repaired = result.Uats.Sum(u => u.Value.Measure.Repaired);
        if (repaired > 0)
        {
            context.Issues.Warning("geo.invalid", $"{repaired} flood polygon pieces could not be cut by a UAT as stored and were repaired first.");
        }

        var observations = new List<Observation>();
        void Add(IndicatorDefinition indicator, Func<FloodMeasure, double> part)
        {
            var areas = result.Uats.ToDictionary(
                u => u.Key,
                u => new ProtectedAreaShareBuilder.UatAreas(u.Value.Total * u.Value.Weight, part(u.Value.Measure) * u.Value.Weight, 0),
                StringComparer.Ordinal);
            observations.AddRange(ProtectedAreaShareBuilder.Aggregate(indicator.Id, facts.DataYear, areas, a => a.Any, context.Geography, context.Issues));
        }

        Add(AnyShare, m => m.Any);
        for (var i = 0; i < DepthShares.Count; i++)
        {
            var code = FloodZonesSource.Depths[i].Code;
            Add(DepthShares[i], m => m.ByDepth[code]);
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Flood zones (10-year flood): share of area",
            "Share of every municipality's (UAT's), county's and the country's area inside the flood zones IGSU expects for a 10-year flood, overall and by water depth. Computed by Locatrix by overlaying IGSU's flood areas on ANCPI's UAT polygons.",
            Categories.Hazards,
            ["environment", "flood", "risk", "uat"],
            [SourceRegistry.IgsuRiskZones.Id, SourceRegistry.AncpiUat.Id, SirutaRegister.Source.Id],
            TemporalResolution.Snapshot,
            "When IGSU publishes a new edition of the natural risk zones",
            DraftIndicators,
            [file.Url, UatBoundaryUrl],
            file.RetrievedAt,
            file.SourceUpdatedAt,
            [
                $"IGSU's 10-year flood areas, valid from {facts.ValidFrom} until {facts.ValidUntil} (as stated in the file); the period {facts.DataYear} is the year their validity starts.",
                "Water depth is IGSU's class (low, medium, high); the file gives no depth thresholds.",
                $"Every flood polygon ({facts.Areas:N0}) is intersected with every UAT at full resolution. The depth classes form a partition, so the pieces are summed; Locatrix checks that per UAT (no crossing boundaries, no piece inside another) and merges the pieces first where the check fails.",
                "Areas are measured on longitude/latitude polygons corrected for latitude (cos φ), as for the protected-area share; the flood source is ETRS89, the UAT polygons WGS 84 (under a metre apart).",
                "County and national values divide the summed flood area by the summed UAT area (a ratio of sums). Flood areas outside every UAT (beyond the border) are not counted.",
                "Lower is better: a smaller share of the area is exposed to a frequent (10-year) flood. The share says nothing about the people or buildings exposed.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    private const string UatBoundaryUrl = UatBoundaryBuilder.ServiceUrl;
}
