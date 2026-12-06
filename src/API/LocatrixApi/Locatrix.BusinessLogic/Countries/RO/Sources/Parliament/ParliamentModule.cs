using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;

/// <summary>
/// The Parliament: the elected officials' record (ADR-0048) from the Chamber of Deputies and the Senate.
/// </summary>
public sealed class ParliamentModule : IPipelineModule
{
    public string Name => "Parliament";

    public string Folder => "Countries/RO/Sources/Parliament";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IRepresentationSource, CdepRepresentationSource>(_ => new CdepRepresentationSource());
        services.AddSingleton<IRepresentationSource, SenateRepresentationSource>();
        services.AddSingleton<RepresentationStep>();
        services.AddSingleton<IPipelineStep>(sp => sp.GetRequiredService<RepresentationStep>());
    }
}
