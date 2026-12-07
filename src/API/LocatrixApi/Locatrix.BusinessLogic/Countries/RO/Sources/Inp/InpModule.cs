using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Inp;

/// <summary>
/// The heritage institute (INP): museums and places of worship per UAT, and the archaeological sites of the national repertory (RAN) with coordinates.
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
        services.AddSingleton<IDatasetBuilder, RanSitesPerUatBuilder>();
        services.AddSingleton<IOverlayBuilder, RanSitesOverlayBuilder>();
    }
}
