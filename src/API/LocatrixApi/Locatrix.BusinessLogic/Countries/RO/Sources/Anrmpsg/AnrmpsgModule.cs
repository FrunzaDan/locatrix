using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anrmpsg;

/// <summary>The mining, petroleum and CO2 storage regulator (ANRMPSG): the perimeters licensed for extraction.</summary>
public sealed class AnrmpsgModule : IPipelineModule
{
    public string Name => "Anrmpsg";

    public string Folder => "Countries/RO/Sources/Anrmpsg";

    public IReadOnlyList<string> Uses { get; } = [];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder, MiningPerimetersOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, MiningAreaBuilder>();
    }
}
