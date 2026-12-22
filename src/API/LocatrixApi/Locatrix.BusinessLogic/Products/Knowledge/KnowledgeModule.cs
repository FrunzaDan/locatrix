using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Knowledge;

/// <summary>How the published indicators connect (ADR-0100): one step over what the other products found.</summary>
public sealed class KnowledgeModule : IPipelineModule
{
    public string Name => "Knowledge";

    public string Folder => "Products/Knowledge";

    public IReadOnlyList<string> Uses { get; } = ["Products/Checks", "Products/Content", "Products/Links", "Products/Ratios"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new KnowledgeStep(sp.GetRequiredService<IArtifactStore>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<KnowledgeStep>());
    }
}
