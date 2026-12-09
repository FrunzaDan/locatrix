using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>
/// ONRC, the trade register: firms counted per place (registrations per year, state, age, foreign parents), never a
/// firm (ADR-0077, agent R of wave 24). One <see cref="OnrcDatasetBuilder"/> per dataset of <see cref="OnrcDatasets.All"/>, and one
/// <see cref="OnrcHistoryBuilder"/> per dataset of <see cref="OnrcHistoryDatasets.All"/> (closures from the snapshots, agent H).
/// </summary>
public sealed class OnrcModule : IPipelineModule
{
    public string Name => "Onrc";

    public string Folder => "Countries/RO/Sources/Onrc";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        foreach (var dataset in OnrcDatasets.All)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new OnrcDatasetBuilder(dataset, sp.GetService<IComputeCache>()));
        }

        // Agent H (wave 24): closures per year and the register's stock from the yearly snapshots.
        foreach (var dataset in OnrcHistoryDatasets.All)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new OnrcHistoryBuilder(dataset, sp.GetService<IComputeCache>()));
        }
    }
}
