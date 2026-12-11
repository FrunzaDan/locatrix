using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Logos;

/// <summary>The publishers' icons and logos (ADR-0085): one step over every source, published in <c>logos/</c>.</summary>
public sealed class LogosModule : IPipelineModule
{
    public string Name => "Logos";

    public string Folder => "Products/Logos";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IPipelineStep>(sp => new LogosStep(sp.GetRequiredService<IArtifactStore>()));
    }
}
