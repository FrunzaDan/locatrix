using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Clusters;

/// <summary>
/// Clusters (ADR-0086): which places touch, and how alike neighbouring places are for every indicator the links step tests.
/// </summary>
public sealed class ClustersModule : IPipelineModule
{
    public string Name => "Clusters";

    public string Folder => "Products/Clusters";

    public IReadOnlyList<string> Uses { get; } = ["Products/Links", "Products/Places"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new ClustersStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<ClustersStep>());
    }
}
