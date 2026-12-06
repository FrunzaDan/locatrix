using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;

/// <summary>
/// The health insurance house (CNAS): doctors, outpatient income and contracted providers.
/// </summary>
public sealed class CnasModule : IPipelineModule
{
    public string Name => "Cnas";

    public string Folder => "Countries/RO/Sources/Cnas";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, CnasOutpatientDoctorsBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasFamilyDoctorsBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasOutpatientIncomeBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasContractedProvidersBuilder>();
    }
}
