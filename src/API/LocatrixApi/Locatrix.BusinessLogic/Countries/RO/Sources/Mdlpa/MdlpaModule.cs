using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>
/// The development ministry (MDLPA): programme allocations and payments, the PNRR chargers and the industrial parks.
/// </summary>
public sealed class MdlpaModule : IPipelineModule
{
    public string Name => "Mdlpa";

    public string Folder => "Countries/RO/Sources/Mdlpa";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, PnrrChargersBuilder>();
        services.AddSingleton<IDatasetBuilder, IndustrialParksBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaSalignyAllocationsBuilder>();
        services.AddSingleton<IDatasetBuilder, SalignyGasBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaPndlAllocationsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaSalignyPaymentsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaPndlPaymentsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaPnrrPaymentsBuilder>();
        services.AddSingleton<IDatasetBuilder, PugStatusBuilder>();
    }
}
