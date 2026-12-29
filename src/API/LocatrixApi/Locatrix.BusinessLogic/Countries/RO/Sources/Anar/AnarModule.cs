using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// The National Administration Romanian Waters (ANAR): the rivers, lakes, dams and dykes, the status of rivers,
/// lakes and groundwater, the drinking water intakes, the flood zones by likelihood, and the money still needed for sewers.
/// </summary>
public sealed class AnarModule : IPipelineModule
{
    public string Name => "Anar";

    public string Folder => "Countries/RO/Sources/Anar";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Cestrin", "Countries/RO/Sources/Igsu", "Products/PointCounts", "Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder, AnarRiversOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarLakesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarDamsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarDykesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, RiverStatusOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, LakeStatusOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, GroundwaterStatusOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, WaterIntakesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarFloodZonesOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, WastewaterInvestmentBuilder>();
        services.AddSingleton<IDatasetBuilder, RiverStatusKmBuilder>();
        services.AddSingleton<IDatasetBuilder, DykesKmBuilder>();
    }
}
