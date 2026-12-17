using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Relations;

/// <summary>
/// Relations (ADR-0090): every indicator the links step tests, its latest values over one list of places per level, for
/// the web app's Relations tab.
/// </summary>
public sealed class RelationsModule : IPipelineModule
{
    public string Name => "Relations";

    public string Folder => "Products/Relations";

    public IReadOnlyList<string> Uses { get; } = ["Products/Links", "Products/Ratios"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new RelationsStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<RelationsStep>());
    }
}
