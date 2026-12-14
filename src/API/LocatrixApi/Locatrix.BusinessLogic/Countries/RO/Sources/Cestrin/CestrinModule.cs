using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;

/// <summary>
/// CESTRIN (CNAIR's road technical centre): the road construction programme as a line overlay with km per place (agent R), and the roadside parking and service points (agent P, `points` spec files).
/// </summary>
public sealed class CestrinModule : IPipelineModule
{
    public string Name => "Cestrin";

    public string Folder => "Countries/RO/Sources/Cestrin";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder, RoadProgrammeOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, RoadProgrammeKmBuilder>();
        services.AddSingleton<IDatasetBuilder, RoadOpenedKmBuilder>();
    }
}
