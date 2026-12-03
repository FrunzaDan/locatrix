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
        services.AddSingleton<Overlays.FloodZones.FloodZoneAnalysis>();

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
        services.AddSingleton<IDatasetBuilder, PopulationGridBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusAgeBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.DwellingStock(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.VitalEvents(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.MedicalStaff(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder, CensusDwellingsBuilder>();
        services.AddSingleton<OsmPoiSource>();
        services.AddSingleton<IDatasetBuilder, OsmPharmacyCountBuilder>();
        services.AddSingleton<IDatasetBuilder, FloodZoneShareBuilder>();
        services.AddSingleton<LocalBudgetSource>();
        foreach (var spec in LocalBudgetBuilder.Specs)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new LocalBudgetBuilder(sp.GetRequiredService<LocalBudgetSource>(), spec));
        }

        services.AddSingleton<IDatasetBuilder, RegisteredVehiclesBuilder>();
        services.AddSingleton<IDatasetBuilder, HospitalBedsCountyBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasOutpatientDoctorsBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => ExamResultsBuilder.NationalEvaluation(sp.GetRequiredService<Abstractions.IRawStore>()));
        services.AddSingleton<IDatasetBuilder>(sp => ExamResultsBuilder.Baccalaureate(sp.GetRequiredService<Abstractions.IRawStore>()));
        services.AddSingleton<IDatasetBuilder, PassengerCarsByAgeBuilder>();
        services.AddSingleton<IDatasetBuilder, HealthUnitsHistoryBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasFamilyDoctorsBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasOutpatientIncomeBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.WaterNetwork(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.SewerNetwork(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.HealthUnits(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder>(sp => TempoLocalityBuilder.HospitalBeds(sp.GetRequiredService<TempoClient>()));
        foreach (var derived in DerivedDatasets.All)
        {
            services.AddSingleton(derived);
        }

        // Map overlays (ADR-0013): register new overlays here.
        services.AddSingleton<IOverlayBuilder, ProtectedAreasOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, WeatherStationsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AirQualityStationsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, EarthquakesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, OsmPharmacies>();
        services.AddSingleton<IOverlayBuilder, OsmTransportStops>();
        services.AddSingleton<IOverlayBuilder, FloodZonesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, PopulationGridOverlayBuilder>();

        return services;
    }
}
