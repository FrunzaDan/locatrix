using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>
/// GISCO's census population grid: the grid dataset and overlay.
/// </summary>
public sealed class GiscoModule : IPipelineModule
{
    public string Name => "Gisco";

    public string Folder => "Sources/Gisco";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder>(sp => new PopulationGridBuilder(CountryIds.DefaultCountry(sp)));
        services.AddSingleton<IOverlayBuilder>(sp => new PopulationGridOverlayBuilder(CountryIds.DefaultCountry(sp)));
    }
}
