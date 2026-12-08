using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.SearchIndex;

/// <summary>
/// The search index (ADR-0075): the named features of every country's point overlays, one step over the published
/// overlay files.
/// </summary>
public sealed class SearchIndexModule : IPipelineModule
{
    public string Name => "SearchIndex";

    public string Folder => "Products/SearchIndex";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IPipelineStep>(sp => new SearchIndexStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetServices<ICountryPack>()));
    }
}
