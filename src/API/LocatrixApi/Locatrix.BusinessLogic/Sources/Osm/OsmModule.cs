using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// OpenStreetMap: one extract shared by the count datasets (spec kind), the distance to health care and the facility overlays.
/// </summary>
public sealed class OsmModule : IPipelineModule
{
    public string Name => "Osm";

    public string Folder => "Sources/Osm";

    public IReadOnlyList<string> Uses { get; } = ["Sources/Gisco"];

    public IReadOnlyList<ISpecKind> Kinds { get; } = [new OsmCountKind()];

    public void Register(IServiceCollection services, DatasetSpecs specs)
    {
        services.AddSingleton<OsmPoiSource>();
        SpecKindRegistry.AddBuilders(services, Kinds, specs);
        services.AddSingleton<IDatasetBuilder>(sp => new OsmHealthDistanceBuilder(
            sp.GetRequiredService<OsmPoiSource>(), CountryIds.DefaultCountry(sp), [.. sp.GetServices<IFacilityRegister>()]));
        services.AddSingleton<IOverlayBuilder>(sp => new OsmPharmacies(sp.GetRequiredService<OsmPoiSource>(), CountryIds.DefaultCountry(sp)));
        services.AddSingleton<IOverlayBuilder>(sp => ActivatorUtilities.CreateInstance<OsmTransportStops>(sp, CountryIds.DefaultCountry(sp)));
        foreach (var layer in OsmFacilities.Layers)
        {
            services.AddSingleton<IOverlayBuilder>(sp => new OsmFacilities(sp.GetRequiredService<OsmPoiSource>(), layer, CountryIds.DefaultCountry(sp)));
        }
    }
}
