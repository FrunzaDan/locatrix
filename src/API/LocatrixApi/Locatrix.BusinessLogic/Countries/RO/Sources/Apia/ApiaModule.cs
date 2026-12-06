using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Apia;

/// <summary>
/// The agricultural payments agency (APIA): reference blocks and declared parcels per UAT.
/// </summary>
public sealed class ApiaModule : IPipelineModule
{
    public string Name => "Apia";

    public string Folder => "Countries/RO/Sources/Apia";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, ApiaReferenceBlocksBuilder>();
        services.AddSingleton<IDatasetBuilder, ApiaDeclaredParcelsBuilder>();
    }
}
