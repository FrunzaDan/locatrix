using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Afir;

/// <summary>
/// The rural investment agency (AFIR): the projects of the rural development programme per UAT.
/// </summary>
public sealed class AfirModule : IPipelineModule
{
    public string Name => "Afir";

    public string Folder => "Countries/RO/Sources/Afir";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs) =>
        services.AddSingleton<IDatasetBuilder, AfirProjectsBuilder>();
}
