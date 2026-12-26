using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anl;

/// <summary>The National Housing Agency (ANL): homes built for young renters, per UAT.</summary>
public sealed class AnlModule : IPipelineModule
{
    public string Name => "Anl";

    public string Folder => "Countries/RO/Sources/Anl";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs) =>
        services.AddSingleton<IDatasetBuilder, YoungRentersHomesBuilder>();
}
