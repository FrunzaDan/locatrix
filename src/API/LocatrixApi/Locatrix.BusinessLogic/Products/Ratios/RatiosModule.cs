using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.Ratios;

/// <summary>
/// Ratios of published datasets (ADR-0012, spec kind).
/// </summary>
public sealed class RatiosModule : IPipelineModule
{
    public string Name => "Ratios";

    public string Folder => "Products/Ratios";

    public IReadOnlyList<string> Uses { get; } = [];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new RatioKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
    }

    /// <summary>Every ratio spec's inputs name a buildable dataset and indicator (<see cref="RatioInputCheck"/>).</summary>
    public void CheckInputs(DatasetSpecs specs, IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable) =>
        RatioInputCheck.Check(specs, buildable);
}
