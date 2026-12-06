using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>
/// The emergency inspectorate (IGSU): the flood zones overlay and share per UAT, from one analysis cached on disk.
/// </summary>
public sealed class IgsuModule : IPipelineModule
{
    public string Name => "Igsu";

    public string Folder => "Countries/RO/Sources/Igsu";

    public IReadOnlyList<string> Uses { get; } = ["Countries/RO/Sources/Mmap"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<FloodZoneAnalysis>();
        services.AddSingleton<FloodValidity>();
        services.AddSingleton<IDatasetBuilder, FloodZoneShareBuilder>();
        services.AddSingleton<IOverlayBuilder, FloodZonesOverlayBuilder>();
    }
}
