using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// The local budgets published by the development ministry (spec kind).
/// </summary>
public sealed class LocalBudgetsModule : IPipelineModule
{
    public string Name => "LocalBudgets";

    public string Folder => "Countries/RO/Sources/Mdlpa/LocalBudgets";

    public IReadOnlyList<string> Uses { get; } = [];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new LocalBudgetKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
    }
}
