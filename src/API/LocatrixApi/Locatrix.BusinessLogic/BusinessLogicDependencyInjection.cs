using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.BusinessLogic;

public static class BusinessLogicDependencyInjection
{
    /// <summary>
    /// The pipeline and every builder. Needs the <c>Abstractions</c> implemented (DataAccess: <c>AddDataAccess()</c>).
    /// </summary>
    public static IServiceCollection AddBusinessLogic(this IServiceCollection services)
    {
        services.AddSingleton<TempoClient>();
        services.AddSingleton<BoundaryBuilder>();
        services.AddSingleton<UatBoundaryBuilder>();
        services.AddSingleton<ArtifactPublisher>();
        services.AddSingleton<PipelineRunner>();

        // Dataset builders: register new datasets here.
        services.AddSingleton<IDatasetBuilder>(_ => EurostatRegionalBuilder.Population());
        services.AddSingleton<IDatasetBuilder>(_ => EurostatRegionalBuilder.Gdp());
        services.AddSingleton<IDatasetBuilder, AnofmUnemploymentBuilder>();
        services.AddSingleton<IDatasetBuilder, TempoUatPopulationBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.DwellingsCompleted(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.Tourism(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.SchoolPopulation(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder, SchoolNetworkBuilder>();
        services.AddSingleton<IDatasetBuilder, ProtectedAreaShareBuilder>();
        foreach (var derived in DerivedDatasets.All)
        {
            services.AddSingleton(derived);
        }

        // Map overlays (ADR-0013): register new overlays here.
        services.AddSingleton<IOverlayBuilder, ProtectedAreasOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, WeatherStationsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AirQualityStationsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, EarthquakesOverlayBuilder>();

        return services;
    }
}
