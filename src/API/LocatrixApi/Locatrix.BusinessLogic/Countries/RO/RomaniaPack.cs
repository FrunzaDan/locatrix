using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// Romania (ADR-0032): SIRUTA from data.gov.ro for the geography (<see cref="RomanianGeographyLoader"/>, with
/// <see cref="RomanianGeoAliases"/>, and the development regions of <see cref="DevelopmentRegions"/>), counties from HDX
/// COD-AB, development regions dissolved from them (ADR-0035) and UATs from ANCPI (with their vector tiles), and the
/// words and headline indicators of <see cref="RomaniaCatalogContent"/>. The builders of Romanian sources
/// (<c>Datasets/</c>, <c>Derived/</c>, <c>Overlays/</c>) belong to this pack conceptually and can move here later.
/// </summary>
public sealed class RomaniaPack(CountyBoundaryBuilder counties, RegionBoundaryBuilder regions, UatBoundaryBuilder uats) : ICountryPack
{
    public string Code => SirutaRegister.CountryCode;

    public string Name => "Romania";

    public string SpecsFolder => "Countries/RO/Specs";

    public string TranslationsFolder => "Localisation";

    public string? ScenesFile => "Countries/RO/scenes.json";

    public string? ChecksFile => "Countries/RO/checks.json";

    /// <summary>Counties first: they frame the country (and the regions are dissolved from the same coverage).</summary>
    public IReadOnlyList<IBoundarySource> Boundaries { get; } = [counties, regions, uats];

    public FeaturedIndicators Featured => RomaniaCatalogContent.Featured;

    public IReadOnlyList<CategoryInfo> Categories => RomaniaCatalogContent.Categories;

    public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
        RomanianGeographyLoader.LoadAsync(raw, issues, ct);

    public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => RomaniaCatalogContent.Levels(boundaries);

    public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries, FeaturedIndicators? featured) =>
        CountryPacks.StandardCountryInfo(this, geography, boundaries, featured);

    /// <summary>
    /// Live layers (ADR-0050, wave 16 agent N): USGS earthquakes, the only feed today that is CORS-open
    /// (<c>Access-Control-Allow-Origin: *</c>, <c>Cache-Control: public, max-age=60</c>, checked 2026-12-05), needs no key
    /// and is U.S. public domain; the summary feeds are "updated every minute". The box is the catalog's country box
    /// ([20.2631, 43.6195, 29.7153, 48.2654]) widened by one degree on every side and rounded outwards, so felt
    /// earthquakes just across the border (the Black Sea shelf, the Banat) are kept.
    /// </summary>
    public IReadOnlyList<LiveLayerInfo> LiveLayers { get; } =
    [
        new("usgs-earthquakes", SirutaRegister.CountryCode, "Earthquakes now (USGS)", ["usgs-comcat"],
            "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson", "points", 60,
            ["hour", "day", "week"], [19.26, 42.61, 30.72, 49.27]),
    ];

    /// <summary>
    /// The population bands' order of preference (ADR-0037, ADR-0057): INS population by domicile (UATs, counties, every
    /// year since 1992), then Eurostat's resident population (counties), then the 2021 census; development regions (none
    /// of those) take Eurostat's population of the demographic balance. Every entry carries a population concept in its
    /// spec or builder; the web app reads the concepts (resident before domicile), not this list.
    /// </summary>
    public IReadOnlyList<IndicatorRef> PopulationIndicators { get; } =
    [
        new("ro-population-uat", "population_domicile"),
        new("ro-population-nuts3", "population"),
        new("ro-census-2021-uat", "resident_population"),
        new("ro-population-change-nuts3", "population"),
    ];

    /// <summary>
    /// wave 19 L: the links step's controls (ADR-0058). Size: INS population density (UATs and counties). Wealth: GDP per
    /// inhabitant for counties (Eurostat), own revenue per inhabitant for UATs (local budgets ÷ population by domicile).
    /// </summary>
    public IReadOnlyList<Analytics.LinkControlRef> LinkControls { get; } =
    [
        new("size", null, new("ro-population-density", "population_density")),
        new("wealth", Domain.Geography.GeoLevels.Nuts3, new("ro-gdp-nuts3", "gdp_per_inhabitant")),
        new("wealth", Domain.Geography.GeoLevels.Lau, new("ro-local-budget-per-capita", "own_revenue_per_capita")),
    ];

    /// <summary>
    /// wave 19 L: the links step's same-measure families (ADR-0058). Age structure: population age shares, dependency
    /// ratios, median age and ageing index, census age shares, the voters' age-and-sex shares of every election (voters
    /// are the adult population) and the census share of pensioners (mostly the over-65s). Farmland: APIA's declared and
    /// reference-parcel shares and the land-use shares of the same land. Jobs and revenue: own revenue includes the shares
    /// of the income tax paid on wages, so employees per 1,000 and own revenue per inhabitant are partly one measure
    /// (own revenue without the income-tax shares stays testable against jobs).
    /// </summary>
    public IReadOnlyList<Analytics.LinkFamily> LinkFamilies { get; } =
    [
        new("age-structure",
        [
            new("ro-population-structure-nuts3", "share_aged_*"),
            new("ro-population-structure-nuts3", "*dependency_ratio_1"),
            new("ro-population-structure-nuts3", "*dependency_ratio_2"),
            new("ro-population-structure-nuts3", "*dependency_ratio_3"),
            new("ro-population-structure-nuts3", "*dependency_ratio_4"),
            new("ro-population-structure-nuts3", "median_age*"),
            new("ro-population-age-structure", "share_*"),
            new("ro-population-age-structure", "old_age_dependency_ratio"),
            new("ro-ageing-index", "ageing_index"),
            new("ro-census-age-shares", "share_*"),
            new("ro-voters-age-sex-*", "*_share"),
            new("ro-census-2021-activity-rates", "pensioners_share"),
        ]),
        new("farmland",
        [
            new("ro-apia-agricultural-share", "*_share"),
            new("ro-land-use-shares", "*_share"),
        ]),
        new("jobs-and-revenue",
        [
            new("ro-employees-per-capita", "employees_per_1000"),
            new("ro-local-budget-per-capita", "own_revenue_per_capita"),
            new("ro-local-budget-county-council-per-capita", "council_own_revenue_per_*"),
        ]),
    ];
}
