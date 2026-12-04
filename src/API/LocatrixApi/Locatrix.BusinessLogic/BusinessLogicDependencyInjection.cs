using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Locatrix.BusinessLogic.Specs;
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
        // Country packs (ADR-0032): the geography, boundaries and catalog content of each country; register new countries here.
        services.AddSingleton<CountyBoundaryBuilder>();
        services.AddSingleton<RegionBoundaryBuilder>();
        services.AddSingleton<UatBoundaryBuilder>();
        services.AddSingleton<ICountryPack, RomaniaPack>();
        services.AddSingleton<ArtifactPublisher>();
        // Putting the pipeline together checks the ratio specs' inputs against every builder's dataset and indicator ids
        // (ADR-0031 amendment): a bad input stops the build here, naming its spec file, before any download.
        services.AddSingleton(sp =>
        {
            var runner = ActivatorUtilities.CreateInstance<PipelineRunner>(sp);
            RatioInputCheck.Check(DatasetSpecs.Embedded, runner.BuildableIndicators());
            // The two-source checks (ADR-0042) are read with the step; their sides are checked the same way.
            Checks.ChecksLoader.CheckInputs(sp.GetRequiredService<Pipeline.ChecksStep>().Declarations, runner.BuildableIndicators());
            return runner;
        });
        services.AddSingleton<Places.PlaceFilesBuilder>();
        // Two-source checks (ADR-0042): reads every pack's checks.json when the pipeline is put together.
        services.AddSingleton(sp => new Pipeline.ChecksStep(
            sp.GetRequiredService<Abstractions.IArtifactStore>(), sp.GetRequiredService<ArtifactPublisher>(), sp.GetServices<ICountryPack>()));
        services.AddSingleton<Overlays.FloodZones.FloodZoneAnalysis>();
        services.AddSingleton<Overlays.FloodValidity>();
        services.AddSingleton(TimeProvider.System);

        // Datasets of a known kind (TEMPO locality matrix, Eurostat regional table, ratio) are spec files, one builder per
        // file (ADR-0031): Countries/<CC>/Specs/<category>/<dataset-id>.json. Loading them checks every file, so a bad
        // spec stops the build here, before any download.
        var specs = DatasetSpecs.Embedded;
        foreach (var spec in specs.Eurostat)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new EurostatRegionalBuilder(spec));
        }

        foreach (var spec in specs.Tempo)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new TempoLocalityBuilder(sp.GetRequiredService<TempoClient>(), spec));
        }

        // Other dataset builders: register new bespoke datasets here.
        services.AddSingleton<IDatasetBuilder, AnofmUnemploymentBuilder>();
        services.AddSingleton<IDatasetBuilder, TempoUatPopulationBuilder>();
        services.AddSingleton<IDatasetBuilder>(sp => TempoUatPopulationAgeBuilder.AgeGroupsBothSexes(sp.GetRequiredService<TempoClient>()));
        services.AddSingleton<IDatasetBuilder, SchoolNetworkBuilder>();
        services.AddSingleton<IDatasetBuilder, ProtectedAreaShareBuilder>();
        services.AddSingleton<IDatasetBuilder, PopulationGridBuilder>();
        services.AddSingleton<IDatasetBuilder, UatAreaBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusAgeBuilder>();
        services.AddSingleton<IDatasetBuilder, CensusDwellingsBuilder>();
        foreach (var table in CensusTables.All)
        {
            services.AddSingleton<IDatasetBuilder>(new CensusTableBuilder(table));
        }

        services.AddSingleton<OsmPoiSource>();
        services.AddSingleton<UatPlacing>();
        // OpenStreetMap counts per UAT are spec files of kind osm-count (ADR-0036), one builder per file.
        foreach (var spec in specs.OsmCounts)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new OsmCountBuilder(sp.GetRequiredService<OsmPoiSource>(), spec));
        }

        services.AddSingleton<IDatasetBuilder, OsmHealthDistanceBuilder>();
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
        services.AddSingleton<IDatasetBuilder, AnmcsAccreditationBuilder>();
        services.AddSingleton<IDatasetBuilder, CnasContractedProvidersBuilder>();
        foreach (var spec in specs.Ratios)
        {
            services.AddSingleton<IDerivedDatasetBuilder>(new RatioDatasetBuilder(spec));
        }

        // Map overlays (ADR-0013): register new overlays here.
        services.AddSingleton<IOverlayBuilder, ProtectedAreasOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, WeatherStationsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AirQualityStationsOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, EarthquakesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, OsmPharmacies>();
        services.AddSingleton<IOverlayBuilder, OsmTransportStops>();
        foreach (var layer in OsmFacilities.Layers)
        {
            services.AddSingleton<IOverlayBuilder>(sp => new OsmFacilities(sp.GetRequiredService<OsmPoiSource>(), layer));
        }

        services.AddSingleton<IOverlayBuilder, FloodZonesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, PopulationGridOverlayBuilder>();

        return services;
    }
}
