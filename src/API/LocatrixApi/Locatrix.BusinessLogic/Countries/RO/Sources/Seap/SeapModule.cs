using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Seap;

/// <summary>
/// The public procurement system (SEAP): contracts per contracting authority's UAT.
/// </summary>
public sealed class SeapModule : IPipelineModule
{
    public string Name => "Seap";

    public string Folder => "Countries/RO/Sources/Seap";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder>(sp => new SeapContractsBuilder(sp.GetService<IComputeCache>()));
    }
}
