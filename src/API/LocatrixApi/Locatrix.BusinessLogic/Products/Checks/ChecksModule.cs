using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Checks;

/// <summary>
/// The two-source checks (ADR-0042): one step over the published datasets each pack's checks file names.
/// </summary>
public sealed class ChecksModule : IPipelineModule
{
    public string Name => "Checks";

    public string Folder => "Products/Checks";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton(sp => new ChecksStep(
            sp.GetRequiredService<IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<ChecksStep>());
    }
}
