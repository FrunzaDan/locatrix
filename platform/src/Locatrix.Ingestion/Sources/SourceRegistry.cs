using Locatrix.Domain.Catalog;

namespace Locatrix.Ingestion.Sources;

/// <summary>
/// Data providers with verified licence information (docs/research/01-data-sources.md). The attribution text is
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

    public static readonly SourceInfo InsTempo = new(
        "ins-tempo", "INS TEMPO-Online", "Institutul Național de Statistică (INS)", "https://statistici.insse.ro/tempoins/",
        new Licence("ins-attribution", "INS — reuse with precise source attribution (commercial terms to be confirmed with INS)",
            "https://insse.ro/cms/en/content/re-use-ess-statistics", CommercialUse.Unconfirmed),
        "Source: INS, TEMPO-Online");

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

    public static IReadOnlyList<SourceInfo> All => [Eurostat, InsTempo, InsSiruta, Anofm, HdxAncpi, AncpiUat, SchoolNetwork];
}
