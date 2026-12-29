using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Sources;

/// <summary>
/// The data providers with verified licence information (ADR-0060), looked up by id. Each is a <c>&lt;id&gt;.source.json</c>
/// file read by <see cref="SourceFiles"/>: its licence, how it was checked and the attribution text the UI must show whenever
/// data from the source is displayed. A new source is a new file; a property here is only a name for callers.
/// </summary>
public static class SourceRegistry
{
    /// <summary>CKAN's licence id for OGL-ROU-1.0 on data.gov.ro (shown there as "OGL-ROU-1.0").</summary>
    public const string CkanOglRou10 = "uk-ogl";

    /// <summary>CKAN's licence id for CC BY 4.0 on data.gov.ro.</summary>
    public const string CkanCcBy40 = "CC-BY-4.0";

    private static readonly Lazy<IReadOnlyDictionary<string, SourceInfo>> LazyById = new(() =>
        SourceFiles.Embedded.ToDictionary(s => s.Id, StringComparer.Ordinal));

    /// <summary>
    /// Every source: the files', then those the modules declare in their spec files (<see cref="IPipelineModule.SpecSources"/>:
    /// the static GTFS feeds), in module order.
    /// </summary>
    public static IReadOnlyList<SourceInfo> All =>
        [.. SourceFiles.Embedded, .. PipelineModules.All.SelectMany(m => m.SpecSources(DatasetSpecs.Embedded))];

    /// <summary>The source of a file; throws when there is none (a typo in an id).</summary>
    public static SourceInfo ById(string id) =>
        LazyById.Value.TryGetValue(id, out var source) ? source : throw new KeyNotFoundException($"No source file has the id \"{id}\".");

    public static SourceInfo AepCcBy => ById("aep");
    public static SourceInfo AepOgl => ById("aep-ogl");
    public static SourceInfo AepPrezenta => ById("aep-prezenta");
    public static SourceInfo AnarHydrography => ById("anar-hydrography");
    public static SourceInfo AnarUwwtd => ById("anar-uwwtd");
    public static SourceInfo AnarWaterStatus => ById("anar-water-status");
    public static SourceInfo AncpiCadastre => ById("ancpi-cadastre");
    public static SourceInfo AncpiCadastreOgl => ById("ancpi-cadastre-ogl");
    public static SourceInfo AncpiUat => ById("ancpi-uat");
    public static SourceInfo AnlYoungRenters => ById("anl-young-renters");
    public static SourceInfo AnmClimate => ById("anm-climate");
    public static SourceInfo AnmcsAccreditation => ById("anmcs-accreditation");
    public static SourceInfo AnmcsAccreditationOgl => ById("anmcs-accreditation-ogl");
    public static SourceInfo Anofm => ById("anofm");
    public static SourceInfo AnofmOgl => ById("anofm-ogl");
    public static SourceInfo AnpmAirQuality => ById("anpm-air-quality");
    public static SourceInfo AnpmAirQualityMeasurements => ById("anpm-air-quality-measurements");
    public static SourceInfo Apia => ById("apia");
    public static SourceInfo AfirProjects => ById("afir-pndr-projects");
    public static SourceInfo AnpmCombustionPlants => ById("anpm-large-combustion-plants");
    public static SourceInfo AnpmEtsEmissions => ById("anpm-ets-emissions");
    public static SourceInfo AnpmLandfills => ById("anpm-landfills");
    public static SourceInfo AnpmPolluters => ById("anpm-polluters");
    public static SourceInfo AnpmSeveso => ById("anpm-seveso");
    public static SourceInfo CdepDeputies => ById("cdep-deputies");
    public static SourceInfo CnasDoctors => ById("cnas-doctors");
    public static SourceInfo CnasProviders => ById("cnas-providers");
    public static SourceInfo DrpcivVehicles => ById("drpciv-vehicles");
    public static SourceInfo EcEtsRegistry => ById("ec-ets-registry");
    public static SourceInfo EduClasses => ById("edu-classes");
    public static SourceInfo EduTeachers => ById("edu-teachers");
    public static SourceInfo Eurostat => ById("eurostat");
    public static SourceInfo ExamResults => ById("edu-exam-results");
    public static SourceInfo ExamResultsOgl => ById("edu-exam-results-ogl");
    public static SourceInfo GiscoCensusGrid => ById("gisco-census-grid");
    public static SourceInfo GiscoEducation => ById("gisco-education");
    public static SourceInfo HdxAncpi => ById("hdx-ancpi");
    public static SourceInfo IgsuRiskZones => ById("igsu-risk-zones");
    public static SourceInfo IndustrialParks => ById("mdlpa-industrial-parks");
    public static SourceInfo InpMuseums => ById("inp-museums");
    public static SourceInfo InpWorship => ById("inp-worship");
    public static SourceInfo InsCensus => ById("ins-census-2021");
    public static SourceInfo InsCensus2011 => ById("ins-census-2011");
    public static SourceInfo InsTempo => ById("ins-tempo");
    public static SourceInfo InspHospitals => ById("insp-hospitals");
    public static SourceInfo MdlpaLocalBudgets => ById("mdlpa-local-budgets");
    public static SourceInfo MdlpaLocalBudgetsOgl => ById("mdlpa-local-budgets-ogl");
    public static SourceInfo MdlpaProgrammes => ById("mdlpa-programmes");
    public static SourceInfo MdlpaProgrammesOgl => ById("mdlpa-programmes-ogl");
    public static SourceInfo MfPublicEntities => ById("mf-public-entities");
    public static SourceInfo MipeProjects => ById("mipe-projects");
    public static SourceInfo MsHospitals => ById("ms-hospitals");
    public static SourceInfo MsHospitalsOgl => ById("ms-hospitals-ogl");
    public static SourceInfo MdlpaPugRegister => ById("mdlpa-pug-register");
    public static SourceInfo MjNgoRegister => ById("mj-ngo-register");
    public static SourceInfo MmunciiBulletin => ById("mmuncii-bulletin");
    public static SourceInfo MmunciiSocialServices => ById("mmuncii-social-services");
    public static SourceInfo MmapNoiseMaps => ById("mmap-noise-maps");
    public static SourceInfo NasaFirms => ById("nasa-firms");
    public static SourceInfo OpenStreetMap => ById("osm");
    public static SourceInfo PnrrChargers => ById("pnrr-ev-chargers");
    public static SourceInfo SalignyGas => ById("mdlpa-saligny-gas");
    public static SourceInfo ProtectedAreas => ById("mmap-protected-areas");
    public static SourceInfo RailStationPositions => ById("gtfs-exporter-stations");
    public static SourceInfo RailTimetables => ById("infofer-timetables");
    public static SourceInfo RailTimetablesCcBy => ById("infofer-timetables-ccby");
    public static SourceInfo RoAdapt => ById("roadapt");
    public static SourceInfo SchoolNetwork => ById("edu-school-network");
    public static SourceInfo SchoolPositions => ById("edu-school-positions");
    public static SourceInfo SeapContracts => ById("seap-contracts");
    public static SourceInfo SenatSenators => ById("senat-senators");
    public static SourceInfo UsgsComcat => ById("usgs-comcat");
    public static SourceInfo Wikidata => ById("wikidata");
}
