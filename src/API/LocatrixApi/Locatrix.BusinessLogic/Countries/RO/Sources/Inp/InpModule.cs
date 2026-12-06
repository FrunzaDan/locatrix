using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// The heritage institute (INP): museums and places of worship per UAT.
/// </summary>
public sealed class InpModule : IPipelineModule
{
    public string Name => "Inp";

    public string Folder => "Countries/RO/Sources/Inp";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IDatasetBuilder, InpMuseumsBuilder>();
        services.AddSingleton<IDatasetBuilder, InpWorshipBuilder>();
    }
}
