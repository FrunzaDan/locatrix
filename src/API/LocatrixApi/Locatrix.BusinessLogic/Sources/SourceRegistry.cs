using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Sources;

/// <summary>
/// Data providers with verified licence information (Documentation/Research/01-data-sources.md). The attribution text is
/// what the UI must show whenever data from the source is displayed.
/// </summary>
public static class SourceRegistry
{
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

    public static readonly SourceInfo InsSiruta = new(
        "ins-siruta", "SIRUTA register", "Institutul Național de Statistică (INS) via data.gov.ro", "https://data.gov.ro/dataset?q=siruta",
        CcBy40, "SIRUTA: INS, via data.gov.ro (CC BY 4.0)");

    public static readonly SourceInfo Anofm = new(
        "anofm", "ANOFM — registered unemployment", "Agenția Națională pentru Ocuparea Forței de Muncă via data.gov.ro",
        "https://data.gov.ro/organization/agentia-nationala-pentru-ocuparea-fortei-de-munca",
        CcBy40, "Source: ANOFM, via data.gov.ro (CC BY 4.0)");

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
    /// USGS-authored data is in the U.S. public domain. ComCat also holds events whose preferred origin comes from other
    /// catalogues (e.g. ISC-GEM, CC BY-SA 3.0); those are not published (see EarthquakesOverlayBuilder).
    /// </summary>
    public static readonly SourceInfo UsgsComcat = new(
        "usgs-comcat", "USGS earthquake catalogue (ComCat)", "U.S. Geological Survey", "https://earthquake.usgs.gov/earthquakes/search/",
        new Licence("us-public-domain", "U.S. Public Domain (USGS-authored data)",
            "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits", CommercialUse.Allowed),
        "Earthquakes: U.S. Geological Survey");

    public static IReadOnlyList<SourceInfo> All =>
        [Eurostat, InsTempo, InsSiruta, Anofm, HdxAncpi, AncpiUat, SchoolNetwork, ProtectedAreas, AnmClimate, AnpmAirQuality, AnpmAirQualityMeasurements, UsgsComcat];
}
