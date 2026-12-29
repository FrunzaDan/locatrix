using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// <c>ro-river-status-km</c>: km of river by ecological status inside every UAT, county and the country
/// (<see cref="LinesInPlaces"/> over the water bodies of <see cref="WaterStatus"/>). The share in good status is the ratio
/// spec <c>ro-river-status-share</c>.
/// </summary>
public sealed class RiverStatusKmBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific, IRareStep
{
    public const string AssessedId = "river_km_assessed";
    public const string GoodId = "river_km_good";
    public const string ModerateId = "river_km_moderate";
    public const string PoorId = "river_km_poor";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>
    /// Simplification while reading, in metres: the 222 MB of points would not fit in memory whole. It shortens the rivers a
    /// little; the build report has the source's own total beside the measured one.
    /// </summary>
    public const double ReadToleranceMetres = 0.5;

    private static readonly IReadOnlyDictionary<string, IReadOnlyList<string>> StatusesOf = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal)
    {
        [AssessedId] = [WaterStatus.High, WaterStatus.Good, WaterStatus.Moderate, WaterStatus.Poor, WaterStatus.Bad],
        [GoodId] = [WaterStatus.High, WaterStatus.Good],
        [ModerateId] = [WaterStatus.Moderate],
        [PoorId] = [WaterStatus.Poor, WaterStatus.Bad],
    };

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        new(AssessedId, "Rivers with a known ecological status",
            "How many km of river in the place have an ecological status in Romania's report to the European Commission. Small streams are counted with the river they flow into, where the report has them.",
            "km", Aggregation.Sum, 1, Derived),
        new(GoodId, "Rivers in good ecological status",
            "How many km of river in the place are in good ecological status or better: the life in the water is close to what it would be without people. This is what EU law asks for.",
            "km", Aggregation.Sum, 1, Derived),
        new(ModerateId, "Rivers in moderate ecological status",
            "How many km of river in the place are in moderate ecological status, one class below what EU law asks for.",
            "km", Aggregation.Sum, 1, Derived, Direction: IndicatorDirection.LowerIsBetter),
        new(PoorId, "Rivers in poor or bad ecological status",
            "How many km of river in the place are in the two worst classes of ecological status, poor and bad: much of the life the water should have is missing.",
            "km", Aggregation.Sum, 1, Derived, Direction: IndicatorDirection.LowerIsBetter),
    ];

    public string DatasetId => "ro-river-status-km";

    public IReadOnlyCollection<string> IndicatorIds => [AssessedId, GoodId, ModerateId, PoorId];

    public DatasetChecks Checks => LengthChecks.Of(DatasetId, [.. IndicatorIds], 1);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var table = await WaterStatus.SurfaceAsync(context.Raw, context.Issues, ct);
        var layer = await AnarHydrography.LoadAsync(
            context.Raw, context.Issues, WaterStatus.ZonesPackage, RiverStatusOverlayBuilder.FileName, RiverStatusOverlayBuilder.ShapeName, ReadToleranceMetres, ct);
        context.RowsRead = layer.Records.Count;
        var bodies = WaterStatus.Join(layer, table, context.Issues).Where(b => b.Status.Ecological is not null).ToList();
        var (polygons, source) = await PlacePolygons.LoadAllAsync(context, ct);
        var measured = LinesInPlaces.Measure(bodies.Select(b => (b.Status.Code, b.Status.Ecological!, b.Shape.Geometry!)), polygons, ct);
        LengthChecks.Report(context.Issues, measured, layer with { Records = [.. bodies.Select(b => b.Shape)] }, "river water bodies");
        var updated = WaterStatusLayers.Latest(layer.SourceUpdatedAt, table.SourceUpdatedAt);
        var draft = new DatasetDraft(
            DatasetId,
            "Rivers by ecological status: km per place",
            "How many km of river are in good, moderate, poor or bad ecological status in every municipality, town and commune, in every county and in the country. Computed by Clar from the water authority's report under the EU's Water Framework Directive (ANAR) and ANCPI's boundaries.",
            Categories.Environment, ["rivers", "water", "ecological status", "pollution", "uat", "county"],
            [SourceRegistry.AnarWaterStatus.Id, .. source.SourceIds], TemporalResolution.Snapshot, "Every six years, with the report to the European Commission",
            Indicators, [table.SourceUrl, layer.SourceUrl, source.SourceUrl], layer.RetrievedAt, updated is { Length: >= 10 } u ? u[..10] : null,
            [
                WaterStatusLayers.AboutStatus,
                WaterStatusLayers.AboutYears,
                WaterStatusLayers.AboutConfidence,
                "The status is given for a whole stretch of river, or for a small river with its tributaries. A place gets the status of the stretch that crosses it, even if the problem is in another place upstream.",
                "Each river's line is cut at the boundaries of the places it crosses and measured by Clar. A river on the boundary between two places counts where its line is drawn; the parts beyond the country's border are left out, which is much of the Danube and the Prut. County and national values are the sums of their places.",
                "A place with 0 km has no river in the report. Lakes, reservoirs and coastal waters are not counted here.",
                "The national share of rivers in good status is lower by km than by number of water bodies, as the report counts them, because the stretches below good status are longer on average.",
            ]);
        return new DatasetBuildOutput(draft, measured.Observations(StatusesOf, context, WaterStatus.Period));
    }
}
