using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.PointCounts;

/// <summary>
/// Point counts of published overlays (ADR-0045, spec kind).
/// </summary>
public sealed class PointCountsModule : IPipelineModule
{
    public string Name => "PointCounts";

    public string Folder => "Products/PointCounts";

    public IReadOnlyList<string> Uses { get; } = ["Products/Ratios", "Sources/Osm"];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new PointCountKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
    }
}
