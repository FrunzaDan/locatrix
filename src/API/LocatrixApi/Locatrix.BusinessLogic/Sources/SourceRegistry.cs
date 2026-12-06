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

    /// <summary>
    /// The Ministry of Education's teacher counts by didactic grade and county on data.gov.ro (packages
    /// <c>numarul-de-cadre-didactice-per-grad-cu-contracte-de-munca-active-la-18-08-2021</c>, <c>cadre_didactice_24-25</c>,
    /// <c>numar-cadre-didactice-preuniversitar-per-grad-didactic-in-anul-scolar-2025-2026</c>; organisation
    /// <c>ministerul-educatiei</c>). Licence as the publisher's pages state it (read 2026-12-04): "LICENȚĂ: Creative Commons
    /// Attribution 4.0" (CKAN <c>CC-BY-4.0</c>, https://creativecommons.org/licenses/by/4.0/); CC BY 4.0 allows commercial
    /// use with attribution. Re-checked on every build.
    /// </summary>
    public static readonly SourceInfo EduTeachers = new(
        "edu-teachers", "Teachers by didactic grade and county (Ministry of Education)",
        "Ministerul Educației via data.gov.ro", "https://data.gov.ro/organization/ministerul-educatiei",
        CcBy40, "Source: Ministerul Educației, teachers by didactic grade and county, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// MDLPA's (then MDRAP) list of the electric-vehicle charging stations funded by PNRR components C5 and C10, grouped
    /// by UAT and county (package <c>statii-reincarcare-vehicule-electrice-finantate-prin-pnrr</c> on data.gov.ro, modified
    /// 2024-07-03). Licence as the publisher's page states it (read 2026-12-04): "LICENȚĂ: Creative Commons Attribution 4.0"
    /// (CKAN <c>CC-BY-4.0</c>); CC BY 4.0 allows commercial use with attribution. Re-checked on every build.
    /// </summary>
    public static readonly SourceInfo PnrrChargers = new(
        "pnrr-ev-chargers", "PNRR-funded electric-vehicle charging stations (MDLPA)",
        "Ministerul Dezvoltării, Lucrărilor Publice și Administrației (MDLPA, formerly MDRAP) via data.gov.ro",
        "https://data.gov.ro/dataset/statii-reincarcare-vehicule-electrice-finantate-prin-pnrr",
        CcBy40, "Source: MDLPA (formerly MDRAP), electric-vehicle charging stations funded by PNRR (C5 and C10), via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// Wikidata, queried through the Wikimedia Query Service (SPARQL, <c>https://query.wikidata.org/sparql</c>). Licence quoted
    /// from https://www.wikidata.org/wiki/Wikidata:Licensing on 2026-12-04: "All structured data from the main, Property,
    /// Lexeme, and EntitySchema namespaces is available under the Creative Commons CC0 License". CC0 allows commercial use
    /// and asks for no attribution; Locatrix credits Wikidata all the same. Community-edited, so a subset of any official
    /// list.
    /// </summary>
    public static readonly SourceInfo Wikidata = new(
        "wikidata", "Wikidata (Romania LMI code, property P1770)", "Wikimedia Foundation / Wikidata community",
        "https://www.wikidata.org/wiki/Property:P1770",
        new Licence("CC0-1.0", "Creative Commons CC0 1.0 Universal (public domain dedication)",
            "https://creativecommons.org/publicdomain/zero/1.0/", CommercialUse.Allowed),
        "Source: Wikidata (CC0), items with a Romania LMI code (P1770) and coordinates");

    /// <summary>
    /// The National Heritage Institute's museum guide on data.gov.ro (package <c>ghidul-muzeelor-din-romania</c>, organisation
    /// <c>institutul-national-al-patrimoniului</c>): CKAN licence <c>uk-ogl</c>, "OGL-ROU-1.0" (verified 2026-12-04 with
    /// package_show; the builder re-checks it on every build). Commercial use allowed; the package gives no attribution text,
    /// so section C1 of the licence asks for "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0".
    /// </summary>
    public static readonly SourceInfo InpMuseums = new(
        "inp-museums", "Museum guide of Romania (Ghidul muzeelor)", "Institutul Național al Patrimoniului (INP) via data.gov.ro",
        "https://data.gov.ro/dataset/ghidul-muzeelor-din-romania",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: INP (Institutul Național al Patrimoniului), museum guide, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// The National Heritage Institute's list of places of worship ("lăcașe de cult") on data.gov.ro (package
    /// <c>lacase-de-cult</c>), CKAN licence <c>uk-ogl</c>, OGL-ROU-1.0 (verified 2026-12-04; re-checked on every build). Same
    /// terms and attribution sentence as <see cref="InpMuseums"/>. A 2014 snapshot.
    /// </summary>
    public static readonly SourceInfo InpWorship = new(
        "inp-worship", "Places of worship (Lăcașe de cult)", "Institutul Național al Patrimoniului (INP) via data.gov.ro",
        "https://data.gov.ro/dataset/lacase-de-cult",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: INP (Institutul Național al Patrimoniului), places of worship, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// ANAR's water cadastre on data.gov.ro (package <c>hidrografie</c>, organisation Administrația Națională Apele Române):
    /// rivers, natural lakes, reservoirs and dams as shapefiles in Stereo70. CKAN licence <c>CC-BY-4.0</c>, "Creative
    /// Commons Attribution 4.0" (verified 2026-12-04 with <c>package_show</c>; re-checked on every build): reuse, also
    /// commercial, with attribution. Wave 14, agent L (ADR-0045).
    /// </summary>
    public static readonly SourceInfo AnarHydrography = new(
        "anar-hydrography", "Water cadastre: rivers, lakes and dams (ANAR)",
        "Administrația Națională „Apele Române” (ANAR) via data.gov.ro", "https://data.gov.ro/dataset/hidrografie",
        CcBy40, "Source: ANAR (Administrația Națională „Apele Române”), water cadastre (hidrografie), via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The yearly passenger timetables ("Mers tren") S.C. Informatică Feroviară S.A. publishes on data.gov.ro, one package
    /// per railway operator (organisation <c>sc-informatica-feroviara-sa</c>; XML, schema <c>trnIfSchema_v4.xsd</c>). Every
    /// package but Ferotrafic's is under OGL-ROU-1.0 (CKAN <c>license_id</c> <c>uk-ogl</c>, shown as "OGL-ROU-1.0"; checked
    /// 2026-12-04 with package_search; re-checked on every build): the licence allows reuse "în scop comercial sau
    /// necomercial" (full text https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf, read 2026-12-02; the portal's
    /// licence page: "Portalul data.gov.ro a integrat Licența pentru o Guvernare Deschisă - OGL ROU 1.0, emisă în 2014 de
    /// Secretariatul General al Guvernului", read 2026-12-04). Attribution sentence of section C1, as for
    /// <see cref="AnofmOgl"/>. Ferotrafic's package is <see cref="RailTimetablesCcBy"/>.
    /// </summary>
    public static readonly SourceInfo RailTimetables = new(
        "infofer-timetables", "Railway passenger timetables (Mers tren), packages under OGL-ROU-1.0",
        "S.C. Informatică Feroviară S.A. via data.gov.ro", "https://data.gov.ro/organization/sc-informatica-feroviara-sa",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: railway timetables of S.C. Informatică Feroviară S.A., via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// Ferotrafic TFI's timetable package (<c>mers-tren-2024-2025-ferotrafic-tfi</c>) of the same organisation, under
    /// CC BY 4.0 (CKAN <c>license_id</c> <c>CC-BY-4.0</c>, "Creative Commons Attribution 4.0", checked 2026-12-04).
    /// </summary>
    public static readonly SourceInfo RailTimetablesCcBy = new(
        "infofer-timetables-ccby", "Railway passenger timetables (Mers tren), packages under CC BY 4.0",
        "S.C. Informatică Feroviară S.A. via data.gov.ro", "https://data.gov.ro/organization/sc-informatica-feroviara-sa",
        CcBy40, "Source: railway timetables of S.C. Informatică Feroviară S.A., via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The station positions of the data.gov.ro GTFS exporter by Vasile Coțovanu (file <c>cfr.webgis.ro/stops.geojson</c>,
    /// the coordinates its <c>gtfs-out/stops.txt</c> is written from), MIT licence: "Permission is hereby granted, free of
    /// charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to
    /// deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge,
    /// publish, distribute, sublicense, and/or sell copies" with "The above copyright notice and this permission notice
    /// shall be included in all copies or substantial portions of the Software" (LICENSE, "Copyright (c) 2007-2025 Vasile
    /// Coțovanu" for that folder; read 2026-12-04). The README asks: "Please link back to this page if you are using this
    /// utility or the generated files in your projects", so the attribution links to the repository. How the positions
    /// were made is not documented.
    /// </summary>
    public static readonly SourceInfo RailStationPositions = new(
        "gtfs-exporter-stations", "Railway station positions (data.gov.ro GTFS exporter, cfr.webgis.ro)", "Vasile Coțovanu",
        "https://github.com/vasile/data.gov.ro-gtfs-exporter",
        new Licence("MIT", "MIT License", "https://github.com/vasile/data.gov.ro-gtfs-exporter/blob/master/cfr.webgis.ro/LICENSE", CommercialUse.Allowed),
        "Station positions: data.gov.ro GTFS exporter (https://github.com/vasile/data.gov.ro-gtfs-exporter), Copyright (c) 2007-2025 Vasile Coțovanu, MIT License");

    /// <summary>
    /// ANCPI's monthly "Volumul datelor imobilelor gestionate la nivel de UAT" (land properties, registered area, UAT area
    /// and apartments per UAT) on data.gov.ro, organisation <c>ancpi</c>: the packages of 2019 on are under CC BY 4.0
    /// (CKAN <c>license_id</c> "CC-BY-4.0", <c>license_title</c> "Creative Commons Attribution 4.0", <c>license_url</c>
    /// https://creativecommons.org/licenses/by/4.0/; the package pages' "schema:license" gives the same URL; checked
    /// 2026-12-04). Commercial use allowed. The 2016–2018 packages are under OGL-ROU-1.0: <see cref="AncpiCadastreOgl"/>.
    /// The builder reads each package's licence from CKAN. ANCPI published no month after February 2024 there (checked
    /// 2026-12-04 by package_search: 14 packages, the latest modified 2024-02-22).
    /// </summary>
    public static readonly SourceInfo AncpiCadastre = new(
        "ancpi-cadastre", "ANCPI — properties registered per UAT (Volumul datelor imobilelor)",
        "Agenția Națională de Cadastru și Publicitate Imobiliară (ANCPI) via data.gov.ro", "https://data.gov.ro/organization/ancpi",
        CcBy40, "Source: ANCPI, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The same series' 2016–2018 packages, under OGL-ROU-1.0 (CKAN licence id <c>uk-ogl</c>, title "OGL-ROU-1.0"; the
    /// package pages link "OGL-ROU-1.0" to https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf; checked 2026-12-04).
    /// Commercial use allowed ("în scop comercial sau necomercial"); section C1 of the licence asks for the sentence
    /// "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0" (as for <see cref="AnofmOgl"/>).
    /// </summary>
    public static readonly SourceInfo AncpiCadastreOgl = new(
        "ancpi-cadastre-ogl", "ANCPI — properties registered per UAT, packages under OGL-ROU-1.0",
        "Agenția Națională de Cadastru și Publicitate Imobiliară (ANCPI) via data.gov.ro", "https://data.gov.ro/organization/ancpi",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: ANCPI, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// NASA FIRMS (LANCE/ESDIS) active-fire detections, the yearly per-country CSV files of VIIRS S-NPP (375 m, 2012+) and
    /// MODIS (1 km, Terra and Aqua, 2001+): firms.modaps.eosdis.nasa.gov/data/country/&lt;instrument&gt;/&lt;year&gt;/… (not a
    /// documented API; ADR-0045). Licence (NASA Earthdata data use guidance,
    /// www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance, quoted in Research 07): "data
    /// provided from a NASA-led mission are licensed as Creative Commons Zero (CC0). While there are no restrictions on the
    /// use of these data, data users are very strongly urged to cite the data". Commercial use allowed (CC0). The
    /// acknowledgement FIRMS asks for is the attribution (wave 14 P, checked 2026-12-04).
    /// </summary>
    public static readonly SourceInfo NasaFirms = new(
        "nasa-firms", "NASA FIRMS active fire detections (VIIRS S-NPP and MODIS, yearly country files)",
        "NASA Fire Information for Resource Management System (FIRMS), LANCE / ESDIS", "https://firms.modaps.eosdis.nasa.gov/",
        new Licence("CC0-1.0", "Creative Commons Zero (CC0 1.0), NASA Earthdata data use guidance",
            "https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance", CommercialUse.Allowed),
        "We acknowledge the use of data and/or imagery from NASA's Fire Information for Resource Management System (FIRMS) (https://earthdata.nasa.gov/firms), part of NASA's Earth Science Data and Information System (ESDIS).");

    /// <summary>
    /// The Ministry of European Investments and Projects' (MIPE) "Lista proiectelor contractate" per 2014–2020 operational
    /// programme (POR, POIM, POC, POCU, POCA, POAD, POAT), one XLSX per programme per quarterly cut-off date, package
    /// <c>proiecte-contractate</c> on data.gov.ro. Licence as the publisher's page states it (read 2026-12-04): CKAN licence
    /// <c>uk-ogl</c>, "OGL-ROU-1.0"; the licence page (https://data.gov.ro/pages/licence) summarises it as "să reutilizeze
    /// informația în scop comercial sau necomercial", on condition of the attribution "Conține informații publice în baza
    /// Licenței pentru Guvernare Deschisă v1.0" and of not suggesting official status. Commercial use allowed; re-checked on
    /// every build. Cumulative lists: only the latest cut-off of each programme is read (ADR-0046).
    /// </summary>
    public static readonly SourceInfo MipeProjects = new(
        "mipe-projects", "EU projects contracted per programme (MIPE, lista proiectelor contractate)",
        "Ministerul Investițiilor și Proiectelor Europene (MIPE) via data.gov.ro", "https://data.gov.ro/dataset/proiecte-contractate",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: MIPE (Ministerul Investițiilor și Proiectelor Europene), lista proiectelor contractate, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// APIA (Agenția de Plăți și Intervenție pentru Agricultură) LPIS layers on data.gov.ro, organisation
    /// <c>agentia-de-plati-si-interventie-pentru-agricultura</c>: reference parcels (physical blocks) 2025 and 2026
    /// (<c>parcele_de_referinta_blocuri_fizice_apia_&lt;year&gt;</c>) and the parcels declared by farmers 2025
    /// (<c>parcele_agricole_agionline_apia_2025</c>), shapefile zips of 1.0–1.6 GB with the SIRUTA code in every attribute
    /// row and no farmer data. Licence quoted from each package on 2026-12-04 (CKAN <c>package_show</c>: license_id
    /// "CC-BY-4.0", license_title "Creative Commons Attribution 4.0"; the package pages' schema:license
    /// "https://creativecommons.org/licenses/by/4.0/"; re-checked on every build): reuse, also commercial, with
    /// attribution. Wave 15, agent L (ADR-0049).
    /// </summary>
    public static readonly SourceInfo Apia = new(
        "apia", "APIA land parcel identification system (LPIS): reference parcels and declared parcels",
        "Agenția de Plăți și Intervenție pentru Agricultură (APIA) via data.gov.ro",
        "https://data.gov.ro/organization/agentia-de-plati-si-interventie-pentru-agricultura",
        CcBy40, "Source: APIA (Agenția de Plăți și Intervenție pentru Agricultură), LPIS reference parcels and parcels declared by farmers, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// RO-ADAPT climate projections per UAT, county and development region (Administrația Națională de Meteorologie and the
    /// RO-ADAPT consortium; https://www.roadapt.ro, yearly CSV tables under <c>/data/table/csv/{uat,jud,reg}/</c>, files of
    /// 2023-09-18). Licence as the publisher's page states it (https://www.roadapt.ro/despre-licenta.php?lang=ro, read
    /// 2026-12-04): "Datele publicate pe platforma RO-ADAPT sunt disponibile pentru utilizare/reutilizare sub termenii
    /// licenței Creative Commons Attribution 4.0"; CC BY 4.0 allows commercial use with attribution. Terms
    /// (despre-termeni.php): a disclaimer of liability only. Wave 15 R.
    /// </summary>
    public static readonly SourceInfo RoAdapt = new(
        "roadapt", "RO-ADAPT climate projections per UAT, county and development region",
        "Administrația Națională de Meteorologie (ANM)", "https://www.roadapt.ro/despre-date.php",
        CcBy40, "Source: RO-ADAPT, Administrația Națională de Meteorologie (ANM), climate projections (EURO-CORDEX, RCP4.5 and RCP8.5), CC BY 4.0");

    /// <summary>
    /// MDLPA's (formerly MDRAP's) programme files on data.gov.ro, organisation <c>mdrap</c>, found by title (package slugs
    /// are arbitrary: "gh", "ff", "yukk"): the Anghel Saligny full list of objectives and allocations, and the payment lists of
    /// Anghel Saligny (2022–), PNDL (from mid-2020) and PNRR (MDLPA components, 2022–). Licence as the publisher's package
    /// pages state it (read 2026-12-04, e.g. https://data.gov.ro/dataset/lista-completa-obiective-investitii-finantate-programul-national-de-investitii-anghel-saligny):
    /// "Creative Commons Attribution 4.0" (CKAN <c>CC-BY-4.0</c>, https://creativecommons.org/licenses/by/4.0/); CC BY 4.0
    /// allows commercial use with attribution. Re-checked per package on every build.
    /// </summary>
    public static readonly SourceInfo MdlpaProgrammes = new(
        "mdlpa-programmes", "Anghel Saligny, PNDL and PNRR allocation and payment lists (MDLPA)",
        "Ministerul Dezvoltării, Lucrărilor Publice și Administrației (MDLPA) via data.gov.ro", "https://data.gov.ro/organization/mdrap",
        CcBy40, "Source: MDLPA, Anghel Saligny, PNDL and PNRR lists of allocations and payments, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The same organisation's older packages under OGL-ROU-1.0 (CKAN <c>uk-ogl</c>, shown as "OGL-ROU-1.0" on the package
    /// pages, read 2026-12-04, e.g. https://data.gov.ro/dataset/lista-obiective-de-investitii-si-sume-alocate-prin-pndl-i-2015-2019-la-01-10-2018):
    /// the PNDL I (2015–2019) and PNDL II (2017–2020) lists of objectives and allocations at 01.10.2018 and the PNDL payment
    /// lists of 2019-11 to 2020-06. Commercial use allowed; the packages give no attribution text, so section C1 of the
    /// licence asks for "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0".
    /// </summary>
    public static readonly SourceInfo MdlpaProgrammesOgl = new(
        "mdlpa-programmes-ogl", "PNDL allocation lists (2018) and payment lists (2019–2020) (MDRAP, now MDLPA)",
        "Ministerul Dezvoltării Regionale și Administrației Publice (MDRAP, now MDLPA) via data.gov.ro", "https://data.gov.ro/organization/mdrap",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "PNDL lists: MDRAP (now MDLPA), via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// The Permanent Electoral Authority's (AEP) election results per polling station on data.gov.ro, packages of 2009–2019
    /// (organisation <c>autoritatea-electorala-permanenta</c>). CKAN licence <c>uk-ogl</c>, shown as "OGL-ROU-1.0"
    /// (package_search, checked 2026-12-04; each builder re-checks its package). OGL-ROU-1.0 allows reuse "în scop comercial
    /// sau necomercial"; the packages give no attribution text, so section C1 of the licence asks for the sentence below.
    /// Candidate names in the files are never read into published values (ADR-0048).
    /// </summary>
    public static readonly SourceInfo AepOgl = new(
        "aep-ogl", "AEP election results per polling station, packages under OGL-ROU-1.0",
        "Autoritatea Electorală Permanentă (AEP) via data.gov.ro", "https://data.gov.ro/organization/autoritatea-electorala-permanenta",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "Source: Autoritatea Electorală Permanentă, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// AEP's 2020 election packages on data.gov.ro (locals of 27 September 2020, parliament of 6 December 2020): CKAN licence
    /// "Creative Commons Attribution 4.0" (<c>CC-BY-4.0</c>, package_search checked 2026-12-04; re-checked on every build).
    /// CC BY 4.0 allows commercial use with attribution.
    /// </summary>
    public static readonly SourceInfo AepCcBy = new(
        "aep", "AEP election results per polling station (2020 packages)",
        "Autoritatea Electorală Permanentă (AEP) via data.gov.ro", "https://data.gov.ro/organization/autoritatea-electorala-permanenta",
        CcBy40, "Source: Autoritatea Electorală Permanentă, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// AEP's turnout and results site prezenta.roaep.ro (elections of 2020–2025: <c>&lt;election&gt;/data/csv/simpv/presence_now.csv</c>
    /// per polling station with SIRUTA, voters per age group and sex included; 2019: <c>&lt;election&gt;/data/presence/csv/presence_now.csv</c>,
    /// the same layout (wave 16); <c>&lt;election&gt;/data/csv/sicpv/pv_final_cnty_p_&lt;county&gt;.csv</c> per UAT). **Licence not
    /// stated**: no licence or terms text on the site or on roaep.ro (checked 2026-12-04, Research 07 discovery §A; checked
    /// again 2026-12-05 for the 2019 and 2020 presence files: the site's pages hold no licence or terms text); used on the
    /// owner's decision O16 with the gap recorded, commercial use unconfirmed. Official results published by a public
    /// authority.
    /// </summary>
    public static readonly SourceInfo AepPrezenta = new(
        "aep-prezenta", "AEP turnout and results site (prezenta.roaep.ro), elections of 2019–2025",
        "Autoritatea Electorală Permanentă (AEP)", "https://prezenta.roaep.ro/",
        new Licence("not-stated", "Licence not stated (no terms on prezenta.roaep.ro)", "https://prezenta.roaep.ro/", CommercialUse.Unconfirmed),
        "Source: Autoritatea Electorală Permanentă, prezenta.roaep.ro (licence not stated)");

    /// <summary>
    /// SEAP/SICAP open data, the quarterly "Contracte" files (contracts awarded through the electronic procurement system,
    /// per contracting authority CUI) in the data.gov.ro packages <c>achizitii-publice-2022</c> … <c>achizitii-publice-2026</c>
    /// (organisation <c>agentia-pentru-agenda-digitala-a-romaniei</c>). Each package: CKAN <c>license_id</c> "CC-BY-4.0",
    /// <c>license_title</c> "Creative Commons Attribution 4.0" (verified 2026-12-04 with package_show for all five; the
    /// builder re-checks every package on every build). Commercial use allowed with attribution. The files name firms and
    /// authorities; Locatrix publishes only sums and counts per place (no firm or person names).
    /// </summary>
    public static readonly SourceInfo SeapContracts = new(
        "seap-contracts", "Public procurement contracts (SEAP/SICAP open data)",
        "Agenția pentru Agenda Digitală a României (ADR), SEAP/SICAP, via data.gov.ro",
        "https://data.gov.ro/dataset/achizitii-publice-2025",
        CcBy40, "Source: SEAP/SICAP open data, Agenția pentru Agenda Digitală a României, via data.gov.ro (CC BY 4.0)");

    /// <summary>
    /// The Ministry of Finance's monthly "Lista entităților publice" (package <c>listaentitatipublice</c>, organisation
    /// <c>mfp</c>): every public entity's CUI, county, the UAT it works in and its principal credit ordinator. CKAN
    /// <c>license_id</c> "uk-ogl", <c>license_title</c> "OGL-ROU-1.0" (verified 2026-12-04 with package_show; re-checked on
    /// every build). Commercial use allowed; the package gives no attribution text, so section C1 of the licence asks for
    /// "Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0". Used only as the CUI → UAT bridge.
    /// </summary>
    public static readonly SourceInfo MfPublicEntities = new(
        "mf-public-entities", "List of public entities (Lista entităților publice)", "Ministerul Finanțelor via data.gov.ro",
        "https://data.gov.ro/dataset/listaentitatipublice",
        new Licence(OglRou10Id, "Open Government Licence Romania 1.0 (OGL-ROU-1.0)", "https://data.gov.ro/pages/licence", CommercialUse.Allowed),
        "List of public entities: Ministerul Finanțelor, via data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisă v1.0 (OGL-ROU-1.0)");

    /// <summary>
    /// The Chamber of Deputies' own site: the deputies per constituency and each member's page with the official counters
    /// (ADR-0048; wave 15 M, checked 2026-12-04). robots.txt disallows only /declaratii/. No open licence. The legal notice
    /// (https://www.cdep.ro/ords/pls/dic/site2015.page?id=794) says the site's texts and multimedia are the Chamber's
    /// property and "reproducerea lor nu este autorizată decât în scopuri necomerciale, cu respectarea integrităţii
    /// elementelor reproduse şi menţionarea sursei". The owner's reading (2026-12-04, on legal advice, as for INS; roadmap
    /// O12): the lists are public information, reusable with the source named and linked, commercially too; Locatrix is
    /// non-commercial for now. Only
    /// names, parties, groups, page links and the counters are taken; never a birth date or age, address, photo, CV,
    /// declaration or sanction.
    /// </summary>
    public static readonly SourceInfo CdepDeputies = new(
        "cdep-deputies", "Chamber of Deputies: deputies per constituency and parliamentary counters", "Camera Deputaților",
        "https://www.cdep.ro/ords/pls/parlam/structura2015.ce?idl=1",
        new Licence("cdep-legal-notice", "Camera Deputaților legal notice: reproduction with the source named (non-commercial in the text; reuse as public information, owner's reading)",
            "https://www.cdep.ro/ords/pls/dic/site2015.page?id=794", CommercialUse.Allowed),
        "Source: Camera Deputaților, cdep.ro");

    /// <summary>
    /// The Senate's own site: the senators per constituency (ADR-0048; wave 16 D, checked 2026-12-05). No robots.txt (404).
    /// No open licence. The legal notice (https://www.senat.ro/default.aspx?Sel=460CF816-A7B0-453C-BC46-2AD611A221CE,
    /// "Protecţia drepturilor de autor") says the site's text and multimedia are the Senate's exclusive property and
    /// "reproducerea lor nu este autorizată decât în scopuri necomerciale, cu respectarea integrităţii elementelor
    /// reproduse şi menţionarea sursei": the same words as the Chamber of Deputies' notice, so the owner's reading for
    /// cdep.ro (roadmap O12) applies; Locatrix is non-commercial for now. Only names, groups, parties and page links are
    /// taken; never the date of birth each card shows, nor a photo or any other personal detail.
    /// </summary>
    public static readonly SourceInfo SenatSenators = new(
        "senat-senators", "Senate: senators per constituency", "Senatul României",
        "https://www.senat.ro/FisaSenatori.aspx",
        new Licence("senat-legal-notice", "Senatul României legal notice: reproduction with the source named (non-commercial in the text; reuse as public information, owner's reading as for cdep.ro)",
            "https://www.senat.ro/default.aspx?Sel=460CF816-A7B0-453C-BC46-2AD611A221CE", CommercialUse.Allowed),
        "Source: Senatul României, senat.ro");

    public static IReadOnlyList<SourceInfo> All =>
    [
        Eurostat, InsTempo, InsCensus, InsSiruta, Anofm, AnofmOgl, HdxAncpi, AncpiUat, SchoolNetwork, ProtectedAreas,
        GiscoCensusGrid, AnmClimate, AnpmAirQuality, AnpmAirQualityMeasurements, UsgsComcat, OpenStreetMap,
        IgsuRiskZones, MdlpaLocalBudgets, DrpcivVehicles, MsHospitals, CnasDoctors, ExamResults, MsHospitalsOgl,
        ExamResultsOgl, MdlpaLocalBudgetsOgl, AnmcsAccreditation, AnmcsAccreditationOgl, CnasProviders, InspHospitals,
        // wave 14 P: its sources on the line below, ending with a comma (or none)
        NasaFirms,

        // wave 14 R: its sources on the line below, ending with a comma (or none)
        AncpiCadastre, AncpiCadastreOgl,

        // wave 14 H: its sources on the line below, ending with a comma (or none)
        Wikidata, InpMuseums, InpWorship,

        // wave 14 E: its sources on the line below, ending with a comma (or none)
        EduTeachers, PnrrChargers,

        // wave 14 L: its sources on the line below, ending with a comma (or none)
        AnarHydrography,

        // wave 14 W: its sources on the line below, ending with a comma (or none)
        RailTimetables, RailTimetablesCcBy, RailStationPositions,

        // wave 15 K: its sources on the line below, ending with a comma (or none)

        // wave 15 Q: its sources on the line below, ending with a comma (or none)
        SeapContracts, MfPublicEntities,

        // wave 15 F: its sources on the line below, ending with a comma (or none)
        MdlpaProgrammes, MdlpaProgrammesOgl,

        // wave 15 E: its sources on the line below, ending with a comma (or none)
        MipeProjects,

        // wave 15 R: its sources on the line below, ending with a comma (or none)
        RoAdapt,

        // wave 15 L: its sources on the line below, ending with a comma (or none)
        Apia,

        // wave 15 V: its sources on the line below, ending with a comma (or none)
        AepOgl, AepCcBy, AepPrezenta,

        // wave 15 C: its sources on the line below, ending with a comma (or none)

        // wave 15 M: its sources on the line below, ending with a comma (or none)
        CdepDeputies,

        // wave 16 N: its sources on the line below, ending with a comma (or none)

        // wave 16 T: its sources on the line below, ending with a comma (or none)

        // wave 16 Y: its sources on the line below, ending with a comma (or none)

        // wave 16 A: its sources on the line below, ending with a comma (or none)

        // wave 16 D: its sources on the line below, ending with a comma (or none)
        SenatSenators,

        // wave 17 G: its sources on the line below, ending with a comma (or none)
        .. GtfsFeedSources.All,

        // wave 17 B: its sources on the line below, ending with a comma (or none)

        // wave 17 S: its sources on the line below, ending with a comma (or none)

        // wave 17 E: its sources on the line below, ending with a comma (or none)

    ];
}
