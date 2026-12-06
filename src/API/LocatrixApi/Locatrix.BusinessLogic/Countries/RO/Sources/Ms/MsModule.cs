using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ms;

/// <summary>
/// The health ministry (MS): hospital beds per county and the health units' history.
/// </summary>
public sealed class MsModule : IPipelineModule
{
    public string Name => "Ms";

    public string Folder => "Countries/RO/Sources/Ms";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, HospitalBedsCountyBuilder>();
        services.AddSingleton<IDatasetBuilder, HealthUnitsHistoryBuilder>();
    }
}
