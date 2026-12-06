using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Usgs;

/// <summary>
/// USGS ComCat: the earthquakes overlay.
/// </summary>
public sealed class UsgsModule : IPipelineModule
{
    public string Name => "Usgs";

    public string Folder => "Sources/Usgs";

    public IReadOnlyList<string> Uses { get; } = ["Products/PointCounts", "Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder>(sp => new EarthquakesOverlayBuilder(sp.GetRequiredService<LowestLevelPlacing>(), CountryIds.DefaultCountry(sp)));
    }
}
