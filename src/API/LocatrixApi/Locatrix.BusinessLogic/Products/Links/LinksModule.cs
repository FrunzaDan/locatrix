using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// The links found by the build (ADR-0058): one step over every allowed pair of published indicators.
/// </summary>
public sealed class LinksModule : IPipelineModule
{
    public string Name => "Links";

    public string Folder => "Products/Links";

    public IReadOnlyList<string> Uses { get; } = ["Products/Ratios"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new LinksStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<LinksStep>());
    }
}
