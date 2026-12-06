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
        // wave 19 L: links found by the build (ADR-0058): every allowed pair of published indicators, per level.
        services.AddSingleton(sp => new Pipeline.LinksStep(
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

        // wave 14 N: TEMPO matrices by [category,] county are spec files of kind tempo-county, one builder per file.
        foreach (var spec in specs.TempoCounty)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new TempoCountyBuilder(sp.GetRequiredService<TempoClient>(), spec));
        }

        // wave 14 P: its dataset and overlay builders below
        services.AddSingleton<IOverlayBuilder, FirmsOverlayBuilder>();
        // Points of a published overlay counted per UAT and year (point-count spec files, ADR-0045): the overlay and the
        // properties each spec names are checked against the overlay builders here, before any download.
        foreach (var spec in specs.PointCounts)
        {
            services.AddSingleton<IDerivedDatasetBuilder>(sp => new PointCountBuilder(spec, sp.GetServices<IOverlayBuilder>()));
        }

        // wave 14 R: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, AncpiCadastreBuilder>();

        // wave 14 H: its dataset and overlay builders below
        services.AddSingleton<IOverlayBuilder, WikidataMonumentsOverlayBuilder>();
        services.AddSingleton<IDatasetBuilder, InpMuseumsBuilder>();
        services.AddSingleton<IDatasetBuilder, InpWorshipBuilder>();

        // wave 14 E: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, TeachersByGradeBuilder>();
        services.AddSingleton<IDatasetBuilder, PnrrChargersBuilder>();

        // wave 14 L: its dataset and overlay builders below
        services.AddSingleton<IOverlayBuilder, AnarRiversOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarLakesOverlayBuilder>();
        services.AddSingleton<IOverlayBuilder, AnarDamsOverlayBuilder>();

        // wave 14 W: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, RailPerUatBuilder>();
        services.AddSingleton<IOverlayBuilder, RailStationsOverlayBuilder>();

        // wave 15 K: its dataset and overlay builders below

        // wave 15 Q: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, SeapContractsBuilder>();

        // wave 15 F: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, MdlpaSalignyAllocationsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaPndlAllocationsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaSalignyPaymentsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaPndlPaymentsBuilder>();
        services.AddSingleton<IDatasetBuilder, MdlpaPnrrPaymentsBuilder>();

        // wave 15 E: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, MipeProjectsBuilder>();

        // wave 15 R: its dataset and overlay builders below
        foreach (var parameter in RoAdaptParameters.All)
        {
            services.AddSingleton<IDatasetBuilder>(new RoAdaptClimateBuilder(parameter));
        }

        // wave 15 L: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, ApiaReferenceBlocksBuilder>();
        services.AddSingleton<IDatasetBuilder, ApiaDeclaredParcelsBuilder>();

        // wave 15 V: its dataset and overlay builders below
        foreach (var electionType in AepElections.Turnout.Keys)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new AepTurnoutBuilder(electionType));
        }

        services.AddSingleton<IDatasetBuilder, AepMayorPartyBuilder>();

        // wave 15 C: its dataset and overlay builders below
        foreach (var table in CensusIdentityTables.All)
        {
            services.AddSingleton<IDatasetBuilder>(new CensusTableBuilder(table));
        }

        // wave 15 M: its dataset and overlay builders below
        services.AddSingleton<Representation.IRepresentationSource, Representation.CdepRepresentationSource>(_ => new Representation.CdepRepresentationSource());
        services.AddSingleton<Representation.RepresentationStep>();

        // wave 16 T: its dataset and overlay builders below
        // Scheduled trains (ADR-0051): each country's timetable source; the step writes timetables/<CC>.json.
        services.AddSingleton<Timetables.ITimetableSource, Timetables.RailTimetableSource>();
        services.AddSingleton<Timetables.TimetablesStep>();

        // wave 16 Y: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, MipePoimCountyBuilder>();

        // wave 16 A: its dataset and overlay builders below
        foreach (var electionType in AepElections.AgeSex.Keys)
        {
            services.AddSingleton<IDatasetBuilder>(_ => new AepVotersAgeSexBuilder(electionType));
        }

        // wave 16 D: its dataset and overlay builders below
        services.AddSingleton<Representation.IRepresentationSource, Representation.SenateRepresentationSource>();

        // wave 17 G: its dataset and overlay builders below
        // City public transport from static GTFS feeds (gtfs-static spec files, ADR-0054), one builder per file.
        foreach (var spec in specs.GtfsStatic)
        {
            services.AddSingleton<IDatasetBuilder>(sp => new GtfsStaticBuilder(spec, sp.GetRequiredService<UatPlacing>(), sp.GetRequiredService<TimeProvider>()));
        }

        // wave 17 B: its dataset and overlay builders below
        services.AddSingleton<IDatasetBuilder, CensusBuildingAgeBuilder>();

        // wave 17 E: its dataset and overlay builders below

        // wave 17 K: its dataset and overlay builders below
        // Checks declared in spec files (ADR-0055): the pipeline runs them after each spec builder; failures are issues.
        services.AddSingleton(_ => SpecChecks.Embedded);

        return services;
    }
}
