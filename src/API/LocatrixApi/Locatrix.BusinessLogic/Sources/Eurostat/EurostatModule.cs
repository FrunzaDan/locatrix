using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Eurostat;

/// <summary>
/// Eurostat's regional tables (spec kind).
/// </summary>
public sealed class EurostatModule : IPipelineModule
{
    public string Name => "Eurostat";

    public string Folder => "Sources/Eurostat";

    public IReadOnlyList<string> Uses { get; } = [];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new EurostatRegionalKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
    }
}
