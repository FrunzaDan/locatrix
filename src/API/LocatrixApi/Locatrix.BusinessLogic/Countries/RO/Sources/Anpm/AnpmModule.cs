using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>
/// The environment protection agency (ANPM): the air quality stations overlay, the large
/// combustion plants and the CO2 of the sites in the EU emissions trading system.
/// </summary>
public sealed class AnpmModule : IPipelineModule
{
    public string Name => "Anpm";

    public string Folder => "Countries/RO/Sources/Anpm";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder, AirQualityStationsOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, CombustionPlantsBuilder>();
        services.AddSingleton<IDatasetBuilder, EtsEmissionsBuilder>();
    }
}
