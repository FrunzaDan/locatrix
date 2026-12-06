using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Content;

/// <summary>
/// Country content as published data (ADR-0063): one step over each pack's content folder, checked against the build's
/// datasets and published as <c>content/&lt;CC&gt;.json</c> and its examples file.
/// </summary>
public sealed class ContentModule : IPipelineModule
{
    public string Name => "Content";

    public string Folder => "Products/Content";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new ContentStep(sp.GetRequiredService<IArtifactStore>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<ContentStep>());
    }
}
