using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>
/// SITUR, the tourism authority's registers: counts per place of classified accommodation, food service units, agencies, information centres, guides, ski slopes and resorts (agent S).
/// One <see cref="SiturDatasetBuilder"/> per dataset of <see cref="SiturDatasets.All"/> (ADR-0076).
/// </summary>
public sealed class SiturModule : IPipelineModule
{
    public string Name => "Situr";

    public string Folder => "Countries/RO/Sources/Situr";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        foreach (var dataset in SiturDatasets.All)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new SiturDatasetBuilder(dataset));
        }
    }
}
