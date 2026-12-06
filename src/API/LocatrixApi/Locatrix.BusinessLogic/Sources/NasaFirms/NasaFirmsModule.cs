using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.NasaFirms;

/// <summary>
/// NASA FIRMS: the fire detections overlay.
/// </summary>
public sealed class NasaFirmsModule : IPipelineModule
{
    public string Name => "NasaFirms";

    public string Folder => "Sources/NasaFirms";

    public IReadOnlyList<string> Uses { get; } = ["Products/PointCounts", "Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder>(sp => new FirmsOverlayBuilder(sp.GetRequiredService<LowestLevelPlacing>(), CountryIds.DefaultCountry(sp)));
    }
}
