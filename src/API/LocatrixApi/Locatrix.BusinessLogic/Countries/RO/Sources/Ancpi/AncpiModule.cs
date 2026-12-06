using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;

/// <summary>
/// The cadastre agency (ANCPI): the UAT areas and the cadastre progress per UAT.
/// </summary>
public sealed class AncpiModule : IPipelineModule
{
    public string Name => "Ancpi";

    public string Folder => "Countries/RO/Sources/Ancpi";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Anofm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, UatAreaBuilder>();
        services.AddSingleton<IDatasetBuilder, AncpiCadastreBuilder>();
    }
}
