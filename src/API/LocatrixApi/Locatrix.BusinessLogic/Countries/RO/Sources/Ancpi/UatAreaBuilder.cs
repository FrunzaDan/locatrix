using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;

/// <summary>
/// The area of every municipality (UAT) in km², computed by Locatrix from ANCPI's full-resolution UAT polygons (the
/// boundaries the app shows) projected to the equal-area ETRS89-LAEA (EPSG:3035, <see cref="Laea3035"/>, ADR-0022);
/// county and national values are sums of the UAT areas. The period is the year ANCPI last edited the polygons. The
/// national sum is compared with INS's land fund (TEMPO AGR101B) in the build report. ADR-0012 amendment.
/// </summary>
public sealed class UatAreaBuilder(UatBoundaryBuilder uats) : IDatasetBuilder, IRomaniaSpecific
{
    private const string RawSource = "ancpi";

    /// <summary>
    /// INS's land fund, all land by use and ownership, Romania, 2014 (TEMPO AGR101B: 23,839,071 ha; read 2026-12-04). INS
    /// keeps the series at 2014 until ANCPI finishes the national cadastre (matrix notes).
    /// </summary>
    public const double InsLandFundKm2 = 238_390.71;

    public const string InsLandFundUrl = "http://statistici.insse.ro:8077/tempo-ins/matrix/AGR101B";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Area = new(
        "area_km2", "Area",
        "Area inside the place's boundary polygon from ANCPI, computed by Locatrix on the equal-area ETRS89-LAEA projection (EPSG:3035); county and national values are sums of the UAT areas. Not INS's official surface area (INS's land fund, TEMPO AGR101B, is kept at 2014).",
        "km²", Aggregation.Sum, 2, Derived,
        "area of the ANCPI UAT polygon projected to EPSG:3035", Concept: IndicatorConcept.AreaKm2);

    public string DatasetId => "ro-uat-area";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Area];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var metadata = await context.Raw.GetAsync(RawSource, $"{UatBoundaryBuilder.ServiceUrl}?f=json", ct);
        var edited = DataLastEdited(metadata.ReadAllBytes());
        var count = await context.Raw.GetAsync(RawSource, $"{UatBoundaryBuilder.ServiceUrl}/query?where=1%3D1&returnCountOnly=true&f=json", ct);
        var period = (edited ?? count.RetrievedAt).Year.ToString("D4", CultureInfo.InvariantCulture);
        if (edited is null)
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged,
                $"The layer metadata gives no data edit date (editingInfo.dataLastEditDate); the period {period} is the year the polygons were downloaded.",
                UatBoundaryBuilder.ServiceUrl);
        }
        else if (edited > count.RetrievedAt)
        {
            context.Issues.Warning("source.newer_edition",
                $"ANCPI edited the polygons on {edited:yyyy-MM-dd}, after the cached copy was downloaded ({count.RetrievedAt:yyyy-MM-dd}); run with --refresh to use the new edition.",
                UatBoundaryBuilder.ServiceUrl);
        }

        var uatIssues = new IssueLog();
        var polygons = await uats.LoadAsync(context.Geography, uatIssues, ct);
        if (uatIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
        }

        context.RowsRead = polygons.Count;
        context.Issues.Info("geo.boundaries",
            $"{polygons.Count} UAT polygons at full resolution, projected to EPSG:3035 (their own problems are reported under boundaries-lau).",
            UatBoundaryBuilder.ServiceUrl);

        var areas = polygons.ToDictionary(p => p.Key, p => AreaKm2(p.Value), StringComparer.Ordinal);
        var observations = Observations(areas, context.Geography, period, context.Issues);
        if (observations.FirstOrDefault(o => o.GeoId == context.Geography.CountryCode) is { } country)
        {
            var difference = (country.Value - InsLandFundKm2) / InsLandFundKm2 * 100;
            context.Issues.Info("value.official_check",
                string.Create(CultureInfo.InvariantCulture,
                    $"National sum {country.Value:N2} km²; INS's land fund for 2014 (AGR101B) is {InsLandFundKm2:N2} km²: a difference of {country.Value - InsLandFundKm2:N2} km² ({difference:+0.00;-0.00} %)."),
                InsLandFundUrl);
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Area per municipality (UAT)",
            "Area of every municipality, town and commune (UAT) in km², with county and national sums, computed by Locatrix from ANCPI's UAT boundary polygons on an equal-area projection.",
            Categories.Land,
            ["area", "geography", "boundaries", "uat"],
            [SourceRegistry.AncpiUat.Id, SirutaRegister.Source.Id],
            TemporalResolution.Snapshot,
            "When ANCPI updates the UAT polygons",
            DraftIndicators,
            [UatBoundaryBuilder.ServiceUrl],
            count.RetrievedAt,
            edited?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            [
                "ANCPI's UAT polygons (feature service \"AU Unități administrative\", full resolution, served as WGS 84 with 6 decimals) are projected to ETRS89-LAEA (EPSG:3035), an equal-area projection, and measured there; the six Bucharest sectors are merged into Bucharest. Polygons ANCPI publishes as invalid geometries are repaired first (listed under boundaries-lau).",
                "The period is the year ANCPI last edited the polygons (the layer's data edit date); areas describe today's boundaries, also when read with the population of earlier years.",
                "County and national values are sums of the UAT areas (computed by Locatrix); a county gets a value only when every one of its UATs has a polygon.",
                "For comparison, INS's land fund (TEMPO AGR101B, all land by use, 2014: the last year INS publishes until the national cadastre is finished) totals 23,839,071 ha (238,390.71 km²) for Romania; the build report gives the difference from the national sum.",
                "Neither better nor worse: an area has no direction.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The area of a longitude/latitude polygon in km², measured on EPSG:3035 (equal-area).</summary>
    public static double AreaKm2(Geometry lonLat) => Laea3035.Project(lonLat).Area / 1e6;

    /// <summary>
    /// The UAT areas, then each county's sum (only when every UAT of the county has an area) and the country's (only when
    /// every county has one); gaps are reported. Values in km², rounded to 4 decimals.
    /// </summary>
    public static List<Observation> Observations(IReadOnlyDictionary<string, double> areas, GeographyReference geography, string period, IssueLog issues)
    {
        var observations = areas.OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => new Observation(Area.Id, p.Key, period, Round(p.Value)))
            .ToList();
        var counties = new List<double>();
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3).OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            var members = geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == county.Id).ToList();
            var measured = members.Where(u => areas.ContainsKey(u.Id)).Select(u => areas[u.Id]).ToList();
            if (members.Count == 0 || measured.Count != members.Count)
            {
                issues.Warning(IssueCodes.SourceMissingPeriod, $"County {county.Id} has {measured.Count} of {members.Count} UAT polygons; no county area.");
                continue;
            }

            counties.Add(measured.Sum());
            observations.Add(new Observation(Area.Id, county.Id, period, Round(measured.Sum())));
        }

        if (counties.Count == geography.AtLevel(GeoLevels.Nuts3).Count())
        {
            observations.Add(new Observation(Area.Id, geography.CountryCode, period, Round(counties.Sum())));
        }

        return observations;
    }

    /// <summary>The layer's <c>editingInfo.dataLastEditDate</c> (Unix milliseconds) as a UTC time; null when absent.</summary>
    public static DateTimeOffset? DataLastEdited(byte[] layerJson)
    {
        using var doc = JsonDocument.Parse(layerJson);
        return doc.RootElement.TryGetProperty("editingInfo", out var info)
               && info.TryGetProperty("dataLastEditDate", out var date)
               && date.TryGetInt64(out var ms)
            ? DateTimeOffset.FromUnixTimeMilliseconds(ms)
            : null;
    }

    private static double Round(double value) => Math.Round(value, 4, MidpointRounding.AwayFromZero);
}
