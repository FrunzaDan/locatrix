using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Sources;

/// <summary>
/// Data providers with verified licence information (Documentation/Research/01-data-sources.md). The attribution text is
/// what the UI must show whenever data from the source is displayed.
/// </summary>
public static class SourceRegistry
{
    /// <summary>CKAN's licence id for OGL-ROU-1.0 on data.gov.ro (shown there as "OGL-ROU-1.0").</summary>
    public const string CkanOglRou10 = "uk-ogl";

    /// <summary>CKAN's licence id for CC BY 4.0 on data.gov.ro.</summary>
    public const string CkanCcBy40 = "CC-BY-4.0";

    private const string OglRou10Id = "OGL-ROU-1.0";

    private static readonly Licence CcBy40 =
        new("CC-BY-4.0", "Creative Commons Attribution 4.0", "https://creativecommons.org/licenses/by/4.0/", CommercialUse.Allowed);

    public static readonly SourceInfo Eurostat = new(
        "eurostat", "Eurostat", "European Commission — Eurostat", "https://ec.europa.eu/eurostat",
        new Licence("eurostat-reuse", "Eurostat reuse policy (commercial reuse with acknowledgement)",
            "https://ec.europa.eu/eurostat/help/copyright-notice", CommercialUse.Allowed),
        "Source: Eurostat");

    /// <summary>
    /// Public statistics, reusable for commercial and non-commercial purposes (Law 179/2022, art. 2) with the source
    /// quoted precisely: INS, www.insse.ro, TEMPO-Online, plus the matrix and year, which the app shows with every dataset
    /// (INS re-use page). Commercial use set to allowed on 2026-12-02 by the owner's decision; INS's written reply to the
    /// reuse request is still awaited (Documentation/Research/06-ins-reuse-request.md, risk R-03).
    /// </summary>
    public static readonly SourceInfo InsTempo = new(
        "ins-tempo", "INS TEMPO-Online", "Institutul Național de Statistică (INS)", "https://statistici.insse.ro/tempoins/",
        new Licence("ins-attribution", "INS — public statistics, reuse (commercial included) with precise source attribution",
            "https://insse.ro/cms/en/content/re-use-ess-statistics", CommercialUse.Allowed),
        "Source: INS (www.insse.ro), TEMPO-Online");

    /// <summary>
    /// Final results of the 2021 Population and Housing Census (RPL2021), tables published by INS on recensamantromania.ro.
    /// The site states no licence; INS's reuse terms for the statistics it produces apply (insse.ro re-use page, Law
    /// 179/2022), with the source quoted as in the tables ("Sursa: INS, Recensământul populației și locuințelor din anul
    /// 2021, date definitive"). Commercial use allowed on the owner's decision of 2026-12-02, which extends the TEMPO
    /// decision (Documentation/Research/06-ins-reuse-request.md) to the census tables.
    /// </summary>
    public static readonly SourceInfo InsCensus = new(
        "ins-census-2021", "Population and Housing Census 2021 (RPL2021), final results", "Institutul Național de Statistică (INS)",
        "https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/",
        new Licence("ins-reuse", "INS — public statistics, reuse (commercial included) with precise source attribution",
            "https://insse.ro/cms/en/content/re-use-ess-statistics", CommercialUse.Allowed),
        "Source: INS (www.insse.ro), Population and Housing Census 2021 (RPL2021), final results");

    public static readonly SourceInfo InsSiruta = new(
        "ins-siruta", "SIRUTA register", "Institutul Național de Statistică (INS) via data.gov.ro", "https://data.gov.ro/dataset?q=siruta",
        CcBy40, "SIRUTA: INS, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// ANOFM's monthly packages on data.gov.ro under CC BY 4.0 (June 2020 onwards when checked on 2026-12-02). The older
    /// ones are under OGL-ROU-1.0: <see cref="AnofmOgl"/>. The builder reads each package's licence from CKAN.
    /// </summary>
    public static readonly SourceInfo Anofm = new(
        "anofm", "ANOFM — registered unemployment", "Agenția Națională pentru Ocuparea Forței de Muncă via data.gov.ro",
        "https://data.gov.ro/organization/agentia-nationala-pentru-ocuparea-fortei-de-munca",
        CcBy40, "Source: ANOFM, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// ANOFM's packages published under OGL-ROU-1.0 (CKAN licence id <c>uk-ogl</c>, verified 2026-12-02 by package_search:
    /// 17 packages, August–December 2018 in <c>somajul-inregistrat</c> and every month from January 2019 to May 2020).
    /// Commercial use allowed ("în scop comercial sau necomercial"). The packages give no attribution text, so section C1
    /// of the licence asks for the sentence "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0".
    /// Full text: https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf (review in Documentation/Research/06).
    /// </summary>
    public static readonly SourceInfo AnofmOgl = new(
        "anofm-ogl", "ANOFM — registered unemployment, packages under OGL-ROU-1.0",
        "Agenția Națională pentru Ocuparea Forței de Muncă via data.gov.ro",
        "https://data.gov.ro/organization/agentia-nationala-pentru-ocuparea-fortei-de-munca",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: ANOFM, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    public static readonly SourceInfo HdxAncpi = new(
        "hdx-ancpi", "Administrative boundaries (COD-AB)", "ANCPI, published by OCHA on HDX",
        "https://data.humdata.org/dataset/cod-ab-rou",
        new Licence("CC-BY-IGO", "Creative Commons Attribution for Intergovernmental Organisations",
            "https://creativecommons.org/licenses/by/3.0/igo/legalcode", CommercialUse.Allowed),
        "Boundaries: ANCPI via OCHA HDX (CC BY-IGO)");

    public static readonly SourceInfo AncpiUat = new(
        "ancpi-uat", "Administrative units (UAT boundaries, RELUAT)", "Agenția Națională de Cadastru și Publicitate Imobiliară (ANCPI)",
        "https://data.gov.ro/dataset/unitati-administrativ-teritoriale-api",
        CcBy40, "Municipality boundaries: ANCPI (CC BY 4.0)");

    public static readonly SourceInfo SchoolNetwork = new(
        "edu-school-network", "School network (rețeaua școlară)", "Ministerul Educației via data.gov.ro",
        "https://data.gov.ro/organization/ministerul-educatiei",
        CcBy40, "Source: Ministry of Education, school network, via data.gov.ro (CC BY 4.0)");

    public static readonly SourceInfo ProtectedAreas = new(
        "mmap-protected-areas", "Protected natural areas (arii naturale protejate)",
        "Ministerul Mediului, Apelor și Pădurilor via data.gov.ro", "https://data.gov.ro/dataset/arii-naturale-protejate-romania",
        CcBy40, "Protected areas: Ministry of Environment, Waters and Forests, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The 2021 census population grid (1 km): INS's figures as published by Eurostat/GISCO. "EU copyright rules apply,
    /// while the licence would be under CC-BY 4.0"; INS's metadata: no conditions apply to access and use (Research/05 §4.4).
    /// </summary>
    public static readonly SourceInfo GiscoCensusGrid = new(
        "gisco-census-grid", "Census 2021 population grid (1 km)",
        "Eurostat (GISCO), data from Institutul Național de Statistică (INS)", "https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids",
        CcBy40, "Source: Eurostat, Census 2021 population grid (1 km), © European Union, CC BY 4.0; processed by Locatrix");

    public static readonly SourceInfo AnmClimate = new(
        "anm-climate", "Daily climate data from weather stations", "Administrația Națională de Meteorologie (ANM)",
        "https://data.gov.ro/dataset/climatologie-statii",
        CcBy40, "Weather: Administrația Națională de Meteorologie (ANM), CC BY 4.0");

    public static readonly SourceInfo AnpmAirQuality = new(
        "anpm-air-quality", "Air-quality monitoring network (assessment methods, dataflow D)",
        "Agenția Națională pentru Protecția Mediului (ANPM) via data.gov.ro", "https://data.gov.ro/dataset/calitate-aer-metode-de-evaluare",
        CcBy40, "Air-quality stations: ANPM, via data.gov.ro (CC BY 4.0)");

    public static readonly SourceInfo AnpmAirQualityMeasurements = new(
        "anpm-air-quality-measurements", "Air-quality measurements (validated primary data, dataflow E1a)",
        "Agenția Națională pentru Protecția Mediului (ANPM) via data.gov.ro",
        "https://data.gov.ro/dataset/calitate-aer-date-de-evaluare-primare-validate-si-date-de-evaluare-primare-actualizate",
        CcBy40, "Air-quality measurements: ANPM, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// IGSU's natural risk zones (RORISK schemas extended to INSPIRE), one Esri FileGDB read by Locatrix's own reader
    /// (ADR-0017). Licence CC BY 4.0 as stated on the data.gov.ro package, checked on every build.
    /// </summary>
    public static readonly SourceInfo IgsuRiskZones = new(
        "igsu-risk-zones", "Natural risk zones (zone de risc natural)",
        "Inspectoratul General pentru Situații de Urgență (IGSU) via data.gov.ro", "https://data.gov.ro/dataset/zone-de-risc-natural",
        CcBy40, "Flood zones: IGSU, natural risk zones, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// USGS-authored data is in the U.S. public domain. ComCat also holds events whose preferred origin comes from other
    /// catalogues (e.g. ISC-GEM, CC BY-SA 3.0); those are not published (see EarthquakesOverlayBuilder).
    /// </summary>
    public static readonly SourceInfo UsgsComcat = new(
        "usgs-comcat", "USGS earthquake catalogue (ComCat)", "U.S. Geological Survey", "https://earthquake.usgs.gov/earthquakes/search/",
        new Licence("us-public-domain", "U.S. Public Domain (USGS-authored data)",
            "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits", CommercialUse.Allowed),
        "Earthquakes: U.S. Geological Survey");

    /// <summary>
    /// OpenStreetMap data, read from Geofabrik's daily Romania extract (download.geofabrik.de; the extract carries no user
    /// names or ids). Licensed ODbL 1.0: everything Locatrix derives from it is published as separate ODbL artifacts,
    /// never mixed into the CC BY datasets (ADR-0018). Attribution per the OSMF attribution guideline, linking the
    /// copyright page (the source URL).
    /// </summary>
    public static readonly SourceInfo OpenStreetMap = new(
        "osm", "OpenStreetMap (Geofabrik extract)", "OpenStreetMap contributors; extract by Geofabrik GmbH",
        "https://www.openstreetmap.org/copyright",
        new Licence("ODbL-1.0", "Open Database License 1.0", "https://opendatacommons.org/licenses/odbl/1-0/", CommercialUse.Allowed),
        "© OpenStreetMap contributors");

    /// <summary>
    /// MDLPA's yearly "Situația privind execuția veniturilor și cheltuielilor bugetelor locale pe unități
    /// administrativ-teritoriale" (Annex 24) in the data.gov.ro package politici-fiscale-si-bugetare-locale (organisation
    /// mdrap), licence CC BY 4.0 as stated on the package (checked on every build; verified 2026-12-03).
    /// </summary>
    public static readonly SourceInfo MdlpaLocalBudgets = new(
        "mdlpa-local-budgets", "Local budget execution per administrative unit (execuția bugetelor locale)",
        "Ministerul Dezvoltării, Lucrărilor Publice și Administrației (MDLPA) via data.gov.ro",
        "https://data.gov.ro/dataset/politici-fiscale-si-bugetare-locale",
        CcBy40, "Local budgets: MDLPA, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// DRPCIV's registered vehicle fleet ("parc auto") on data.gov.ro, package <c>parc-auto-romania</c>: one package under
    /// OGL-ROU-1.0 (CKAN <c>uk-ogl</c>, verified 2026-12-03 with package_show; the builder re-checks it on every build).
    /// Commercial use allowed; the package gives no attribution text, so section C1 of the licence asks for the sentence
    /// "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0" (as for <see cref="AnofmOgl"/>).
    /// </summary>
    public static readonly SourceInfo DrpcivVehicles = new(
        "drpciv-vehicles", "Registered vehicle fleet (parc auto)",
        "Direcția Regim Permise de Conducere și Înmatriculare a Vehiculelor (DRPCIV) via data.gov.ro",
        "https://data.gov.ro/dataset/parc-auto-romania",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: DRPCIV, registered vehicle fleet, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// The Ministry of Health's hospitals and hospital beds by county (package <c>spitale-unitati-paturi</c>, table compiled by
    /// its statistics centre), CC BY 4.0 (verified 2026-12-03; re-checked on every build).
    /// </summary>
    public static readonly SourceInfo MsHospitals = new(
        "ms-hospitals", "Hospitals (units and beds) by county", "Ministerul Sănătății via data.gov.ro",
        "https://data.gov.ro/dataset/spitale-unitati-paturi",
        CcBy40, "Source: Ministry of Health (Ministerul Sănătății), hospitals and beds, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The Ministry of Health's older hospital files on data.gov.ro, under OGL-ROU-1.0 (CKAN <c>uk-ogl</c>, verified
    /// 2026-12-03; re-checked on every build): the 2014 county table (package
    /// <c>unitati-sanitare-si-paturi-in-unitati-sanitare</c>), the lists of units with beds of 2015 and 2018 (packages
    /// <c>nitati-sanitare-si-paturi-in-unitati-sanitare</c>, <c>lista-unitatilor-cu-paturi-publice</c>) and the yearbook
    /// tables of hospitals and beds by county 1970–2014 (package <c>resurse-unitatipaturi</c>, compiled from INS and
    /// CNSISP-INSP). Attribution sentence of section C1 of the licence, as for <see cref="DrpcivVehicles"/>.
    /// </summary>
    public static readonly SourceInfo MsHospitalsOgl = new(
        "ms-hospitals-ogl", "Hospitals and beds by county (older files)", "Ministerul Sănătății via data.gov.ro",
        "https://data.gov.ro/organization/ms",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: Ministry of Health (Ministerul Sănătății), hospitals and beds, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// CNAS's quarterly counts of clinical-specialty doctors under contract in outpatient specialty care, per county health
    /// insurance house (package <c>date-statistice-cnas</c>), CC BY 4.0 (verified 2026-12-03; re-checked on every build).
    /// </summary>
    public static readonly SourceInfo CnasDoctors = new(
        "cnas-doctors", "Outpatient specialist doctors under contract, per health insurance house",
        "Casa Națională de Asigurări de Sănătate (CNAS) via data.gov.ro", "https://data.gov.ro/dataset/date-statistice-cnas",
        CcBy40, "Source: CNAS (Casa Națională de Asigurări de Sănătate), via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// Results of the national exams (Evaluarea Națională after grade 8, Bacalaureat sessions 1 and 2) published yearly by
    /// the Ministry of Education on data.gov.ro: one pseudonymised record per candidate. This entry covers the packages
    /// under CC BY 4.0 (2018–2026 and some earlier ones); those under OGL-ROU-1.0 are <see cref="ExamResultsOgl"/>. The
    /// builder reads each package's licence from CKAN. Only aggregates are published, with values from fewer than 10
    /// candidates withheld (ADR-0020).
    /// </summary>
    public static readonly SourceInfo ExamResults = new(
        "edu-exam-results", "National exam results (Evaluarea Națională, Bacalaureat)", "Ministerul Educației via data.gov.ro",
        "https://data.gov.ro/organization/ministerul-educatiei",
        CcBy40, "Source: Ministry of Education, Evaluarea Națională and Bacalaureat results, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The Ministry of Education's exam results and school networks published under OGL-ROU-1.0 (<c>uk-ogl</c> on
    /// data.gov.ro, checked per package on 2026-12-03): Evaluarea Națională 2014–2017 and 2019, Bacalaureat session 1
    /// 2014–2017 and 2019 and session 2 2014–2017, and the school networks 2013-2014 to 2019-2020. The licence asks for the sentence
    /// "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0" (as for <see cref="AnofmOgl"/>).
    /// </summary>
    public static readonly SourceInfo ExamResultsOgl = new(
        "edu-exam-results-ogl", "National exam results and school networks, packages under OGL-ROU-1.0", "Ministerul Educației via data.gov.ro",
        "https://data.gov.ro/organization/ministerul-educatiei",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: Ministry of Education, Evaluarea Națională and Bacalaureat results and school networks, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// MDRAP's (now MDLPA's) archive of the same table for 1999–2014 on data.gov.ro, package
    /// <c>situatia-venituri-si-cheltuieli-uat-uri-1999-2014</c> (organisation mdrap): one XLS workbook per year, under
    /// OGL-ROU-1.0 (CKAN <c>uk-ogl</c>, verified 2026-12-03 with package_show; re-checked on every build). Commercial use
    /// allowed; the package gives no attribution text, so section C1 of the licence asks for the sentence "Conține
    /// informații publice în baza Licenței pentru Guvernare Deschisă v1.0" (as for <see cref="AnofmOgl"/>).
    /// </summary>
    public static readonly SourceInfo MdlpaLocalBudgetsOgl = new(
        "mdlpa-local-budgets-ogl", "Local budget execution per administrative unit, 1999–2014 (execuția bugetelor locale)",
        "Ministerul Dezvoltării Regionale și Administrației Publice (MDRAP, now MDLPA) via data.gov.ro",
        "https://data.gov.ro/dataset/situatia-venituri-si-cheltuieli-uat-uri-1999-2014",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Local budgets 1999–2014: MDRAP (now MDLPA), via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// ANMCS's yearly lists of hospitals and their accreditation status (packages <c>acreditarea-unitatilor-sanitare-YYYY</c>,
    /// organisation <c>autoritatea-nationala-de-managament-al-calitatii-in-sanatate</c>), CC BY 4.0 for 2020–2025 (verified
    /// 2026-12-04; the builder reads each package's licence from CKAN). The 2018 list is <see cref="AnmcsAccreditationOgl"/>.
    /// </summary>
    public static readonly SourceInfo AnmcsAccreditation = new(
        "anmcs-accreditation", "Hospital accreditation (ANMCS)",
        "Autoritatea Națională de Management al Calității în Sănătate (ANMCS) via data.gov.ro",
        "https://data.gov.ro/organization/autoritatea-nationala-de-managament-al-calitatii-in-sanatate",
        CcBy40, "Source: ANMCS (Autoritatea Națională de Management al Calității în Sănătate), hospital accreditation, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// ANMCS's December 2018 list (package <c>acreditarea-unitatilor-sanitare</c>), under OGL-ROU-1.0 (CKAN <c>uk-ogl</c>,
    /// verified 2026-12-04). Attribution sentence of section C1 of the licence, as for <see cref="DrpcivVehicles"/>.
    /// </summary>
    public static readonly SourceInfo AnmcsAccreditationOgl = new(
        "anmcs-accreditation-ogl", "Hospital accreditation (ANMCS), 2018 list",
        "Autoritatea Națională de Management al Calității în Sănătate (ANMCS) via data.gov.ro",
        "https://data.gov.ro/dataset/acreditarea-unitatilor-sanitare",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: ANMCS (Autoritatea Națională de Management al Calității în Sănătate), hospital accreditation, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// CNAS's lists of the providers under contract with the health insurance houses on 31 March (packages
    /// <c>lista-furnizori</c> and <c>denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete</c>), CC BY 4.0
    /// (verified 2026-12-04; re-checked on every build). Only counts are published, never names.
    /// </summary>
    public static readonly SourceInfo CnasProviders = new(
        "cnas-providers", "Providers under contract with the health insurance houses (CNAS)",
        "Casa Națională de Asigurări de Sănătate (CNAS) via data.gov.ro", "https://data.gov.ro/dataset/lista-furnizori",
        CcBy40, "Source: CNAS (Casa Națională de Asigurări de Sănătate), lists of contracted providers, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// INSP's county tables on data.gov.ro (package <c>unitati-cu-paturi</c>, organisation
    /// <c>institutul-national-de-sanatate-publica</c>), CC BY 4.0 (verified 2026-12-04; re-checked on every build): the Ministry
    /// of Health's hospital table "Spitale (unitati-paturi)" for 31 December 2020, 2021 and 2022, compiled by INSP's statistics
    /// centre (CNSISP).
    /// </summary>
    public static readonly SourceInfo InspHospitals = new(
        "insp-hospitals", "Hospitals (units and beds) by county, 2020–2022 (INSP)",
        "Institutul Național de Sănătate Publică (INSP) via data.gov.ro", "https://data.gov.ro/dataset/unitati-cu-paturi",
        CcBy40, "Source: INSP (Institutul Național de Sănătate Publică), hospitals and beds, via data.gov.ro (CC BY 4.0)");

    public static IReadOnlyList<SourceInfo> All =>
        [Eurostat, InsTempo, InsCensus, InsSiruta, Anofm, AnofmOgl, HdxAncpi, AncpiUat, SchoolNetwork, ProtectedAreas, GiscoCensusGrid, AnmClimate, AnpmAirQuality, AnpmAirQualityMeasurements, UsgsComcat, OpenStreetMap, IgsuRiskZones, MdlpaLocalBudgets, DrpcivVehicles, MsHospitals, CnasDoctors, ExamResults, MsHospitalsOgl, ExamResultsOgl, MdlpaLocalBudgetsOgl, AnmcsAccreditation, AnmcsAccreditationOgl, CnasProviders, InspHospitals];
}
