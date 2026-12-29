using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>
/// The environment protection agency (ANPM): the air quality stations overlay, the large
/// combustion plants, the CO2 of the sites in the EU emissions trading system, the Seveso sites, the large polluters of the
/// E-PRTR register and the municipal landfills.
/// </summary>
public sealed class AnpmModule : IPipelineModule
{
    public string Name => "Anpm";

    public string Folder => "Countries/RO/Sources/Anpm";

    public IReadOnlyList<string> Uses { get; } = ["Products/PointCounts", "Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder, AirQualityStationsOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, CombustionPlantsBuilder>();
        services.AddSingleton<IDatasetBuilder, EtsEmissionsBuilder>();
        services.AddSingleton<IDatasetBuilder, SevesoSitesBuilder>();
        services.AddSingleton<IDatasetBuilder, PolluterSitesBuilder>();
        services.AddSingleton<IDatasetBuilder>(new PolluterAmountsBuilder(PolluterAmountTable.IntoAir));
        services.AddSingleton<IDatasetBuilder>(new PolluterAmountsBuilder(PolluterAmountTable.IntoWater));
        services.AddSingleton<IDatasetBuilder>(new PolluterAmountsBuilder(PolluterAmountTable.Waste));
        services.AddSingleton<IOverlayBuilder, LandfillsOverlayBuilder>();
    }
}
