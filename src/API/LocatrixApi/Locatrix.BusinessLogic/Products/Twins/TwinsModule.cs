using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Twins;

/// <summary>
/// Twins (ADR-0066): places that started alike, one step over the basis each country pack declares.
/// </summary>
public sealed class TwinsModule : IPipelineModule
{
    public string Name => "Twins";

    public string Folder => "Products/Twins";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new TwinsStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<TwinsStep>());
    }
}
