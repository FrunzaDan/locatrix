using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// Declarative tables and point layers (ADR-0061): the <c>table</c> and <c>points</c> spec kinds, read from a URL or a CKAN
/// resource through <see cref="TabularInput"/>; no builders of its own.
/// </summary>
public sealed class TabularModule : IPipelineModule
{
    public string Name => "Tabular";

    public string Folder => "Sources/Tabular";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Ckan"];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new PointsKind(), new TableKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
    }
}
