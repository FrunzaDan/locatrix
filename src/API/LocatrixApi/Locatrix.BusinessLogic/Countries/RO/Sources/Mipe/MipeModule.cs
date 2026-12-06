using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;

/// <summary>
/// The EU funds ministry (MIPE): projects per UAT and the POIM county totals.
/// </summary>
public sealed class MipeModule : IPipelineModule
{
    public string Name => "Mipe";

    public string Folder => "Countries/RO/Sources/Mipe";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, MipeProjectsBuilder>();
        services.AddSingleton<IDatasetBuilder, MipePoimCountyBuilder>();
    }
}
