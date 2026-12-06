using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;

/// <summary>
/// The vehicle registration authority (DRPCIV): registered vehicles and passenger cars by age.
/// </summary>
public sealed class DrpcivModule : IPipelineModule
{
    public string Name => "Drpciv";

    public string Folder => "Countries/RO/Sources/Drpciv";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, RegisteredVehiclesBuilder>();
        services.AddSingleton<IDatasetBuilder, PassengerCarsByAgeBuilder>();
    }
}
