using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anofm;

/// <summary>
/// The employment agency (ANOFM): registered unemployment.
/// </summary>
public sealed class AnofmModule : IPipelineModule
{
    public string Name => "Anofm";

    public string Folder => "Countries/RO/Sources/Anofm";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, AnofmUnemploymentBuilder>();
    }
}
