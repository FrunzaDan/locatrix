using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Wikidata;

/// <summary>
/// Wikidata: the monuments overlay.
/// </summary>
public sealed class WikidataModule : IPipelineModule
{
    public string Name => "Wikidata";

    public string Folder => "Sources/Wikidata";

    public IReadOnlyList<string> Uses { get; } = ["Products/PointCounts", "Sources/Osm"];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<IOverlayBuilder>(sp => ActivatorUtilities.CreateInstance<WikidataMonumentsOverlayBuilder>(sp, CountryIds.DefaultCountry(sp)));
    }
}
