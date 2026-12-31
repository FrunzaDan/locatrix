using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic.Products.CityDistances;

/// <summary>
/// How far each place is from the nearest large city (ADR-0146), from the published place centres and census residents.
/// </summary>
public sealed class CityDistancesModule : IPipelineModule
{
    public string Name => "CityDistances";

    public string Folder => "Products/CityDistances";

    /// <summary>GISCO's module writes the place centres.</summary>
    public IReadOnlyList<string> Uses { get; } = ["Sources/Gisco"];

    public void Register(IServiceCollection services, DatasetSpecs specs) =>
        services.AddSingleton<IDerivedDatasetBuilder>(sp =>
            new LargeCityDistanceBuilder(CountryPacks.Of(sp.GetServices<ICountryPack>(), CountryIds.DefaultCountry(sp))));
}
