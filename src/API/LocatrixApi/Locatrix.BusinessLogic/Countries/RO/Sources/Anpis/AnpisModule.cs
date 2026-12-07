using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;

/// <summary>
/// The payments and social inspection agency (ANPIS): minimum guaranteed income per county, monthly and yearly.
/// </summary>
public sealed class AnpisModule : IPipelineModule
{
    public string Name => "Anpis";

    public string Folder => "Countries/RO/Sources/Anpis";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, AnpisVmgMonthlyBuilder>();
        services.AddSingleton<IDatasetBuilder, AnpisVmgYearlyBuilder>();
    }
}
