using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Standouts;

/// <summary>
/// Stand-outs (ADR-0087): places far from what their size and wealth predict, one step over the links step's indicators.
/// </summary>
public sealed class StandoutsModule : IPipelineModule
{
    public string Name => "Standouts";

    public string Folder => "Products/Standouts";

    public IReadOnlyList<string> Uses { get; } = ["Products/Links"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new StandoutsStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<StandoutsStep>());
    }
}
