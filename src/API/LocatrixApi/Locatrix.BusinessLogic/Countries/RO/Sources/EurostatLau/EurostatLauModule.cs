using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.EurostatLau;

/// <summary>Romania's sheet of Eurostat's list of local administrative units: the functional urban areas.</summary>
public sealed class EurostatLauModule : IPipelineModule
{
    public string Name => "EurostatLau";

    public string Folder => "Countries/RO/Sources/EurostatLau";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Tabular"];

    public void Register(IServiceCollection services, DatasetSpecs specs) =>
        services.AddSingleton<IDatasetBuilder, FunctionalUrbanAreasBuilder>();
}
