using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// The National Administration Romanian Waters (ANAR): the rivers, lakes and dams overlays, and the money still needed for sewers.
/// </summary>
public sealed class AnarModule : IPipelineModule
{
    public string Name => "Anar";

    public string Folder => "Countries/RO/Sources/Anar";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder, AnarRiversOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarLakesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarDamsOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, WastewaterInvestmentBuilder>();
    }
}
