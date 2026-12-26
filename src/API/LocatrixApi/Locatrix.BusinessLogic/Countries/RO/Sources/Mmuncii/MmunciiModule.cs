using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;

/// <summary>The Ministry of Labour: licensed social services per UAT and county, children in placement per county.</summary>
public sealed class MmunciiModule : IPipelineModule
{
    public string Name => "Mmuncii";

    public string Folder => "Countries/RO/Sources/Mmuncii";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, SocialServicesBuilder>();
        services.AddSingleton<IDatasetBuilder, SocialServicesCountyBuilder>();
        services.AddSingleton<IDatasetBuilder, ChildrenInPlacementBuilder>();
    }
}
