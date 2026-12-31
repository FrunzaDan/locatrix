using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>The environment ministry's strategic noise maps: main roads outside cities, main railways and Otopeni airport.</summary>
public sealed class MmapNoiseModule : IPipelineModule
{
    public string Name => "MmapNoise";

    public string Folder => "Countries/RO/Sources/MmapNoise";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder>(sp => new NoiseOverlayBuilder(NoiseMetric.WholeDay, sp.GetService<IComputeCache>()));
        services.AddSingleton<IOverlayBuilder>(sp => new NoiseOverlayBuilder(NoiseMetric.Night, sp.GetService<IComputeCache>()));
        services.AddSingleton<IDatasetBuilder, NoiseAreaBuilder>();
    }
}
