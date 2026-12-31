using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Peers;

/// <summary>Places like yours (ADR-0147): one step over the written view <c>similar-places</c> of each country.</summary>
public sealed class PeersModule : IPipelineModule
{
    public string Name => "Peers";

    public string Folder => "Products/Peers";

    public IReadOnlyList<string> Uses { get; } = ["Products/Content", "Products/Twins"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new PeersStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<PeersStep>());
    }
}
