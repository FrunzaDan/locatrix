using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// Romania (ADR-0032): SIRUTA from data.gov.ro for the geography (<see cref="RomanianGeographyLoader"/>, with
/// <see cref="RomanianGeoAliases"/>, and the development regions of <see cref="DevelopmentRegions"/>), counties from HDX
/// COD-AB, development regions dissolved from them (ADR-0035) and UATs from ANCPI (with their vector tiles), and the
/// words and headline indicators of <see cref="RomaniaCatalogContent"/>. It also gives the global sources Romania's
/// values (ADR-0032 amendment 2026-12-06): the UAT polygons, the Geofabrik extract, the FIRMS file name, the basemap box.
/// Romania's own publishers are under <c>Countries/RO/Sources/</c>.
/// </summary>
public sealed class RomaniaPack(CountyBoundaryBuilder counties, RegionBoundaryBuilder regions, UatBoundaryBuilder uats) : ICountryPack
{
    public string Code => SirutaRegister.CountryCode;

    public string Name => "Romania";

    public string Adjective => "Romanian";

    public string SpecsFolder => "Countries/RO/Specs";

    public string TranslationsFolder => "Localisation";

    public string? ScenesFile => "Countries/RO/scenes.json";

    public string? ChecksFile => "Countries/RO/checks.json";

    public string? ContentFolder => "Countries/RO/Content";

    /// <summary>Counties first: they frame the country (and the regions are dissolved from the same coverage).</summary>
    public IReadOnlyList<IBoundarySource> Boundaries { get; } = [counties, regions, uats];

    /// <summary>ANCPI's UAT polygons at full resolution (<see cref="UatBoundaryBuilder.LoadAsync"/>).</summary>
    public ILowestLevelPolygons LowestLevelPolygons => uats;

    public string OsmExtractUrl => "https://download.geofabrik.de/europe/romania-latest.osm.pbf";

    /// <summary>FIRMS's files are cut by its own country borders.</summary>
    public string FirmsCountryName => "Romania";

    /// <summary>wave 20 M2: the UAT polygons' publisher in the notes of the global sources (ANCPI, <see cref="UatBoundaryBuilder"/>).</summary>
    public string LowestLevelPolygonsName => "ANCPI's UAT polygons";

    /// <summary>wave 20 M2: the National Institute of Statistics, which produced the census grid Eurostat publishes.</summary>
    public string StatisticsOffice => "INS";

    /// <summary>
    /// wave 20 M2: the countries whose census-grid cells Romania's file shares on the border (GISCO's file holds Romania's
    /// residents only in them, so the cells sum to the census total; see <c>Sources/Gisco</c>).
    /// </summary>
    public IReadOnlyList<string> CensusGridNeighbours { get; } = ["Bulgaria", "Hungary"];

    /// <summary>
    /// wave 20 M2 (plan Q3): the list of historic monuments (Lista Monumentelor Istorice, LMI) of the National Heritage
    /// Institute, Wikidata property P1770 "Romania LMI code" (checked 2026-12-04; P1587 is the Slovene register).
    /// </summary>
    public HeritageRegister HeritageRegister { get; } = new(
        "P1770",
        "ro",
        "lmi",
        "LMI code",
        "an LMI code",
        "Historic monuments on Wikidata (a subset of the LMI list)",
        "Historic monuments from the National Heritage Institute's list (LMI) that Wikidata holds with coordinates and an LMI code. A subset of the official list, as entered by Wikidata's community.",
        "The LMI code is the monument's identifier in the National Heritage Institute's list (Wikidata property P1770); an item with several codes shows them all.");

    /// <summary>
    /// The box measured in Documentation/Research/05-gods-eye.md §9.2 (it contains the catalog's country box
    /// 20.26,43.62,29.72,48.27 with about 5 km to spare).
    /// </summary>
    public BasemapArea Basemap { get; } = new(20.2, 43.6, 29.8, 48.3, ClipFromZoom: 10, ClipMarginKm: 25);

    public IReadOnlyList<CategoryInfo> Categories => RomaniaCatalogContent.Categories;

    /// <summary>SIRUTA, then the shared schemes (<see cref="RomanianCodes"/>).</summary>
    public IReadOnlyList<string> CodeSchemes => RomanianCodes.Schemes;

    public string LocalCodeScheme => RomanianCodes.Siruta;

    public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
        RomanianGeographyLoader.LoadAsync(raw, issues, ct);

    public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => RomaniaCatalogContent.Levels(boundaries);

    public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
        CountryPacks.StandardCountryInfo(this, geography, boundaries);

    /// <summary>
    /// Live layers (ADR-0050, wave 16 agent N): USGS earthquakes, the only feed today that is CORS-open
    /// (<c>Access-Control-Allow-Origin: *</c>, <c>Cache-Control: public, max-age=60</c>, checked 2026-12-05), needs no key
    /// and is U.S. public domain; the summary feeds are "updated every minute". The box is the catalog's country box
    /// ([20.2631, 43.6195, 29.7153, 48.2654]) widened by one degree on every side and rounded outwards, so felt
    /// earthquakes just across the border (the Black Sea shelf, the Banat) are kept. Its id has the country's prefix since
    /// wave 20 M2 (plan Q2); links with the former id <c>usgs-earthquakes</c> still open it (the web app rewrites them).
    /// </summary>
    public IReadOnlyList<LiveLayerInfo> LiveLayers { get; } =
    [
        new("ro-usgs-earthquakes", SirutaRegister.CountryCode, "Earthquakes now (USGS)", ["usgs-comcat"],
            "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_{window}.geojson", "points", "usgs-geojson", 60,
            ["hour", "day", "week"], [19.26, 42.61, 30.72, 49.27], FormerIds: ["usgs-earthquakes"]),
        // EMSC as a second layer beside USGS, never merged (owner, 2026-12-08): it lists the small Vrancea events too.
        // {start} is the window's start, filled in by the browser at each request (ADR-0050 amendment).
        new("ro-emsc-earthquakes", SirutaRegister.CountryCode, "Earthquakes now (EMSC)", ["emsc-seismicportal"],
            "https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minlat=42.61&maxlat=49.27&minlon=19.26&maxlon=30.72&orderby=time&limit=1000&starttime={start}",
            "points", "emsc-fdsn-geojson", 60, ["hour", "day", "week"], [19.26, 42.61, 30.72, 49.27]),
    ];

    /// <summary>
    /// <c>ro-programme-paid-share</c> (2026-12-22): Anghel Saligny's payments as a share of the allocation list of November
    /// 2022, which later allocations outgrew, so it was no share of what a municipality was allocated (ADR-0102).
    /// </summary>
    public IReadOnlyCollection<string> WithdrawnIds { get; } = ["ro-programme-paid-share"];

    /// <summary>
    /// Overlays renamed by contract v4 (ADR-0063, wave M5 agent I): every country-scoped id starts with "ro-". The
    /// OpenStreetMap point layers also end in "-points", apart from the count datasets of the same elements
    /// (<c>ro-osm-schools</c>). Links that name a former id still open the layer (the web app rewrites them).
    /// </summary>
    public IReadOnlyDictionary<string, IReadOnlyList<string>> FormerIds { get; } = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal)
    {
        ["ro-air-quality-stations"] = ["air-quality-stations"],
        ["ro-earthquakes"] = ["earthquakes"],
        ["ro-firms-fire-detections"] = ["firms-fire-detections"],
        ["ro-osm-fuel-charging-points"] = ["osm-fuel-charging"],
        ["ro-osm-hospitals-points"] = ["osm-hospitals"],
        ["ro-osm-pharmacies-points"] = ["osm-pharmacies"],
        ["ro-osm-schools-points"] = ["osm-schools"],
        ["ro-osm-transport-stops-points"] = ["osm-transport-stops"],
        ["ro-rail-stations"] = ["rail-stations"],
        ["ro-weather-stations"] = ["weather-stations"],
        ["ro-wikidata-monuments"] = ["wikidata-monuments"],
    };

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
    /// Relations wave (ADR-0090, owner question 1 assumed): age, the ageing index (people aged 65 and over per 100 aged
    /// 0–14, by domicile; UATs and counties): the research on the published data found size and wealth leave the age
    /// structure in, and the ageing index the biggest single gain. Stand-outs keep size and wealth
    /// (<see cref="StandoutControlIds"/>).
    /// </summary>
    public IReadOnlyList<LinkControlRef> LinkControls { get; } =
    [
        new("size", null, new("ro-population-density", "population_density")),
        new("wealth", Domain.Geography.GeoLevels.Nuts3, new("ro-gdp-nuts3", "gdp_per_inhabitant")),
        new("wealth", Domain.Geography.GeoLevels.Lau, new("ro-local-budget-per-capita", "own_revenue_per_capita")),
        new("age", null, new("ro-ageing-index", "ageing_index")),
    ];

    /// <summary>
    /// Relations wave (ADR-0090): the stand-outs fit on size and wealth only, as when the owner set the |z| threshold (ADR-0087).
    /// </summary>
    public IReadOnlySet<string> StandoutControlIds { get; } = new HashSet<string>(["size", "wealth"], StringComparer.Ordinal);

    public IReadOnlyList<LinkFamilyMember> PositionIndicators { get; } = [new("ro-large-city-distance", "*")];

    /// <summary>
    /// Relations wave (ADR-0090): INS's population by domicile (UATs; counties as the sum of their UATs) against the 2021
    /// census's usually resident population (UATs and counties), both at 2021, the census year.
    /// </summary>
    public RegisterCensusPair RegisterCensus { get; } = new(
        new("ro-population-uat", "population_domicile"), new("ro-census-2021-uat", "resident_population"), "2021");

    /// <summary>
    /// Large cities (ADR-0146): at least 150,000 residents at the 2021 census, eleven cities. The same eleven had over
    /// 200,000 registered people in 2011; with 100,000 residents there would be eighteen.
    /// </summary>
    public LargeCityRule LargeCities { get; } = new(new("ro-census-2021-uat", "resident_population"), "2021", 150_000);

    /// <summary>
    /// wave 19 L: the links step's same-measure families (ADR-0058). Age structure: population age shares, dependency
    /// ratios, median age and ageing index, census age shares, the voters' age-and-sex shares of every election (voters
    /// are the adult population) and the census share of pensioners (mostly the over-65s). Farmland: APIA's declared and
    /// reference-parcel shares and the land-use shares of the same land. Jobs and revenue: own revenue includes the shares
    /// of the income tax paid on wages, so employees per 1,000 and own revenue per inhabitant are partly one measure
    /// (own revenue without the income-tax shares stays testable against jobs).
    /// <para>
    /// wave 24 W: employees per 1,000 is one measure from three sources (INS employees where they work, INS staff of local
    /// units, MF filers' average employees at the seat), so INS's staff and MF's employees per 1,000 join jobs and revenue.
    /// Firms (ADR-0077): counts of one population of firms from the registers and the business statistics (ONRC
    /// registrations, states, age bands, foreign parents, closures and the register's stock from the yearly snapshots; MF filers and every summed line, per CAEN section; INS
    /// enterprises, local units, staff, turnover, investment; Eurostat's active, born, dead and high-growth enterprises)
    /// and their densities per 1,000 inhabitants. Different measures stay out and testable: turnover per employee
    /// (productivity), the loss-making share (profitability), the median age and the sole traders' share (the make-up of
    /// the firms, not how many there are), and Eurostat's birth, death, survival and high-growth rates (shares of the
    /// active enterprises; likewise ONRC's closures per 100 firms). Today every one of these is in the catalog's economy category, which the links step already
    /// leaves out with itself; the family keeps them apart if a category changes.
    /// </para>
    /// </summary>
    public IReadOnlyList<LinkFamily> LinkFamilies { get; } =
    [
        new("age-structure", AgeStructure),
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
            new("ro-ins-business-per-1000", "staff_per_1000"),
            new("ro-mf-statements-ratios", "mf_employees_per_1000"),
        ]),
        // Analytics wave (ADR-0089): deaths per 100,000 by cause and INS's crude death and natural-change rates count the
        // same deaths (circulatory diseases are about half of them), so their links are true by definition.
        new("mortality",
        [
            new("ro-deaths-by-cause-per-100k", "*"),
            new("ro-vital-rates-uat", "deaths_per_1000"),
            new("ro-population-change-rates", "natural_change_per_1000"),
            new("ro-population-change-nuts3", "natural_change_rate"),
        ]),
        new("firms",
        [
            new("ro-onrc-registrations", "*"),
            new("ro-onrc-registrations-per-1000", "registrations_per_1000"),
            new("ro-onrc-firms-by-state", "*"),
            new("ro-onrc-firms-per-1000", "firms_operating_per_1000"),
            new("ro-onrc-firm-age", "onrc_age_*"),
            new("ro-onrc-foreign-parent", "*"),
            new("ro-onrc-closures", "*"),
            new("ro-onrc-closures-per-1000", "closures_per_1000"),
            new("ro-onrc-register-stock", "*"),
            new("ro-mf-statements", "*"),
            new("ro-mf-statements-caen", "*"),
            new("ro-mf-statements-ratios", "mf_employees_per_1000"),
            new("ro-ins-int10*", "*"),
            new("ro-ins-business-per-1000", "*"),
            new("ro-eurostat-bd-nuts3", "enterprises_*"),
            new("ro-eurostat-bd-size-*", "*"),
        ]),
    ];

    /// <summary>
    /// What Links found leaves out (ADR-0096, the owner's choices of 2026-12-21). Turnout is never tested, nor are the
    /// voters' age and sex at local elections and referendums, nor the ballots that repeat a party's vote of the same year
    /// (Senate, councils; ADR-0131). The vote is tested only against what the owner asked for: the voters' age and sex of the
    /// same election and round, the level of
    /// education, income and jobs, and religion, ethnicity and mother tongue; and only the latest elections, each on its
    /// own (the annulled first round of 2024 beside 2025, so a candidate of both is tested on both results). "Other" and
    /// "independent" vote lines are remainders, not a choice. A census group needs 1 % of the residents (about 190,000
    /// people; smaller ones mark kinds of places, as atheists mark cities: owner, 2026-12-31, ADR-0144), and a party or
    /// candidate 3 % of the national vote. Volunteers' map counts, population density (the size control itself) and age bands of up to ten
    /// years are never tested (owner, 2026-12-31, ADR-0145). Periods at most 10 years apart: the municipalities' level of education is of the 2011 census.
    /// </summary>
    public LinkPairRules LinkPairRules { get; } = new()
    {
        NotTested =
        [
            new("ro-turnout-*", "*"),
            new("ro-voters-age-sex-local", "*"),
            new("ro-voters-age-sex-referendum", "*"),
            new("ro-vote-*", "*other_share"),
            new("ro-vote-*", "*independents_share"),
            // The same voters and parties as the Chamber of Deputies and the European Parliament in 2024, on more ballots (ADR-0131).
            new("ro-vote-senate", "*"),
            new("ro-vote-local-council", "*"),
            new("ro-vote-county-council", "*"),
            new("ro-mayor-council-majority", "*"),
            // How far a place is from Bucharest: whatever differs between the regions goes with it, inside a county nothing does (ADR-0114).
            new("ro-rail-travel-time", "train_minutes_to_capital"),
            // The distance from a large city stands for much else: jobs, age, prices, new homes (ADR-0146).
            new("ro-large-city-distance", "large_city_distance_km"),
            // ADR-0144: noise mapped only along some roads and in some cities, and yields that follow the weather of one year:
            // strong links that taught nothing.
            new("ro-noise-area-share", "*"),
            new("ro-crops-county", "*"),
            // ADR-0145: a count per inhabitant from a map volunteers draw says where the volunteers are; the distance to a hospital stays.
            new("ro-osm-*", "*_per_10000"),
            // ADR-0145: density is the size control, so its own links could not be held at equal size.
            new("ro-population-density", "population_density"),
            // ADR-0145: age bands of up to ten years; the wide ones (under 15, 65 and over) say the same with more people.
            .. NarrowAgeBands,
        ],
        // ADR-0144: mountains are cold, forested, protected and have clean rivers; two of these say it once. ADR-0145: one thing measured
        // twice, or true by definition. Here and not in LinkFamilies, which the Relations tab reads too, and where the age control would
        // no longer count for births and deaths.
        NotTogether =
        [
            new("gas-heating",
            [
                new("ro-census-2021-heating-shares", "heating_own_boiler_share"),
                new("ro-census-2021-heating-shares", "heating_gas_*"),
                new("ro-natural-gas-per-capita", "*"),
            ]),
            new("district-heating", [new("ro-census-2021-heating-shares", "heating_district_share"), new("ro-heat-distributed-per-capita", "*")]),
            new("farm-work", [new("ro-agriculture-shares-nuts3", "agriculture_employment_share"), new("ro-census-2021-activity-rates", "works_in_farming_share")]),
            new("deaths-and-life-expectancy",
            [
                new("ro-life-expectancy-*", "*"),
                new("ro-infant-mortality-*", "*"),
                new("ro-deaths-by-cause-per-100k", "*"),
                new("ro-vital-rates-uat", "deaths_per_1000"),
                new("ro-population-change-nuts3", "crude_death_rate"),
                new("ro-population-change-nuts3", "natural_change_rate"),
                new("ro-population-change-rates", "natural_change_per_1000"),
            ]),
            // An older population has fewer births and more deaths. Three lists, so that births and deaths may still meet.
            new("births-by-age", [.. AgeStructure, new("ro-population-change-nuts3", "crude_birth_rate"), new("ro-vital-rates-uat", "live_births_per_1000")]),
            new("deaths-by-age",
            [
                .. AgeStructure,
                new("ro-population-change-nuts3", "crude_death_rate"),
                new("ro-vital-rates-uat", "deaths_per_1000"),
                new("ro-deaths-by-cause-per-100k", "deaths_all_causes_per_100k"),
                new("ro-deaths-by-cause-per-100k", "deaths_circulatory_per_100k"),
            ]),
            new("natural-change-by-age",
                [.. AgeStructure, new("ro-population-change-nuts3", "natural_change_rate"), new("ro-population-change-rates", "natural_change_per_1000")]),
            new("nature",
            [
                new("ro-climate-uat", "*"),
                new("ro-heating-need-nuts3", "*"),
                new("ro-roadapt-*", "*"),
                new("ro-land-use-shares", "arable_land_share"),
                new("ro-land-use-shares", "forest_land_share"),
                new("ro-apia-agricultural-share", "*"),
                new("ro-protected-area-share", "*"),
                new("ro-river-status-share", "*"),
                new("ro-timber-per-forest-area", "*"),
                new("ro-flood-zone-share", "*"),
                new("ro-fire-detections-per-100km2", "*"),
            ]),
        ],
        // ADR-0144: one measure for two populations, sexes, age bands or units, or the same count from two sources. The voters'
        // age and sex are left out on purpose: who voted is the question there.
        NearCopies =
        [
            new("age",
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
            ]),
            new("age-at-childbirth", [new("ro-fertility-nuts3", "*_age_at_childbirth")]),
            new("deaths",
            [
                new("ro-population-change-nuts3", "crude_death_rate"),
                new("ro-vital-rates-uat", "deaths_per_1000"),
                new("ro-deaths-by-cause-per-100k", "deaths_all_causes_per_100k"),
            ]),
            new("births", [new("ro-population-change-nuts3", "crude_birth_rate"), new("ro-vital-rates-uat", "live_births_per_1000")]),
            new("natural-change", [new("ro-population-change-nuts3", "natural_change_rate"), new("ro-population-change-rates", "natural_change_per_1000")]),
            new("net-migration", [new("ro-population-change-rates", "net_*"), new("ro-population-change-nuts3", "net_migration_rate")]),
            new("arrivals", [new("ro-domicile-migration-rates", "domicile_arrivals_per_1000"), new("ro-residence-migration-rates", "residence_arrivals_per_1000")]),
            new("departures", [new("ro-domicile-migration-rates", "domicile_departures_per_1000"), new("ro-residence-migration-rates", "residence_departures_per_1000")]),
            new("density",
            [
                new("ro-population-grid-uat", "population_weighted_density"),
                new("ro-population-grid-uat", "residents_in_cells_*"),
            ]),
            new("small-villages", [new("ro-census-2021-villages-uat", "residents_in_localities_under_*")]),
            new("life-expectancy", [new("ro-life-expectancy-county", "*")]),
            new("productivity", [new("ro-labour-productivity-nuts3", "*")]),
            new("earnings", [new("ro-net-earnings-county", "*")]),
            new("unemployment", [new("ro-registered-unemployment", "*"), new("ro-registered-unemployed-share-uat", "*"), new("ro-registered-unemployed-per-1000", "*")]),
            new("employees",
            [
                new("ro-employees-per-capita", "employees_per_1000"),
                new("ro-ins-business-per-1000", "staff_per_1000"),
                new("ro-mf-statements-ratios", "mf_employees_per_1000"),
            ]),
            new("firms", [new("ro-ins-business-per-1000", "*"), new("ro-onrc-firms-per-1000", "firms_operating_per_1000")]),
            new("farm-work", [new("ro-agriculture-shares-nuts3", "agriculture_employment_share"), new("ro-census-2021-activity-rates", "works_in_farming_share")]),
            new("council-own-revenue", [new("ro-local-budget-county-council-per-capita", "council_own_revenue_per_*")]),
            new("council-transfers", [new("ro-local-budget-county-council-ratios", "council_transfers_per_*")]),
            new("dental-care", [new("ro-cnas-contracted-providers-per-100k", "providers_dental_*")]),
            new("family-doctors",
            [
                new("ro-cnas-contracted-providers-per-100k", "providers_primary_care_*"),
                new("ro-cnas-family-doctors-per-10k", "*"),
                new("ro-health-units-per-capita", "family_doctor_practices_per_10000"),
                new("ro-medical-staff-per-capita", "family_doctors_per_1000"),
            ]),
            new("outpatient-doctors", [new("ro-cnas-contracted-providers-per-100k", "providers_clinical_outpatient_*"), new("ro-cnas-outpatient-doctors-per-10k", "*")]),
            new("hospital-beds",
            [
                new("ro-hospital-beds-per-capita", "hospital_beds_per_1000"),
                new("ro-health-units-history", "hospital_beds_per_1000_published"),
                new("ro-ms-hospital-beds-per-1000", "*"),
            ]),
            new("pupils-per-class", [new("ro-school-classes-uat", "pupils_per_class_*")]),
            new("dropout", [new("ro-school-dropout-county", "*")]),
            new("hungarian", [new("ro-census-2021-identity-shares", "ethnicity_hungarian_share"), new("ro-census-2021-identity-shares", "mother_tongue_hungarian_share")]),
            new("romanian", [new("ro-census-2021-identity-shares", "ethnicity_romanian_share"), new("ro-census-2021-identity-shares", "mother_tongue_romanian_share")]),
            // The census has no answer on all three for much the same people.
            new("census-no-answer", [new("ro-census-2021-identity-shares", "*_unknown_share")]),
            new("dwellings", [new("ro-census-housing-ratios", "dwellings_per_1000_residents"), new("ro-dwelling-stock-per-capita", "dwellings_stock_per_1000")]),
            new("living-space", [new("ro-census-housing-ratios", "living_area_per_resident"), new("ro-housing-space-ratios", "living_floor_area_m2_per_inhabitant")]),
            new("water-supplied", [new("ro-drinking-water-per-capita", "*")]),
            new("gas-supplied", [new("ro-natural-gas-per-capita", "gas_supplied_*")]),
            new("car-age", [new("ro-passenger-cars-age-shares", "cars_over_*")]),
            new("cars", [new("ro-registered-vehicles-ratios", "passenger_cars_per_1000*")]),
            new("motorways", [new("ro-road-programme-density", "motorway_expressway_km_per_1000km2"), new("ro-road-rail-ratios", "motorways_km_per_1000km2")]),
            new("fires-seen", [new("ro-fire-detections-per-100km2", "*")]),
            new("farmland", [new("ro-apia-agricultural-share", "*")]),
            new("protected-land", [new("ro-protected-area-share", "*")]),
        ],
        // ADR-0144 (amends ADR-0096): religion, ethnicity and mother tongue against the vote (a pairing), schools, health care,
        // utilities and public money: what a place receives. Not against who moves, marries, works or rents.
        Topics = [new(IndicatorSensitivity.Identity, ["education", "health", "infrastructure", "public-money"])],
        MinimumShares =
        [
            new([new("ro-census-2021-identity-shares", "*_share")], 1),
            new([new("ro-vote-*", "*_share")], 3),
        ],
        Recent = [new([new("ro-vote-*", "*_share"), new("ro-voters-age-sex-presidential", "*")], 1, EveryPeriod: true)],
        Pairings =
        [
            new("voters-presidential-first-round", [new("ro-voters-age-sex-presidential", "r1_*")], [new("ro-vote-presidential", "r1_*")], SamePeriod: true),
            new("voters-presidential-second-round", [new("ro-voters-age-sex-presidential", "r2_*")], [new("ro-vote-presidential", "r2_*")], SamePeriod: true),
            new("voters-parliamentary", [new("ro-voters-age-sex-parliamentary", "*")], [new("ro-vote-parliamentary", "*")], SamePeriod: true),
            new("voters-european", [new("ro-voters-age-sex-european", "*")], [new("ro-vote-european", "*")], SamePeriod: true),
            new("vote-education", [new("ro-vote-*", "*_share")], [new("ro-census-education-shares", "*_share")]),
            new("vote-identity", [new("ro-vote-*", "*_share")], [new("ro-census-2021-identity-shares", "*_share")]),
            new("vote-income-and-jobs", [new("ro-vote-*", "*_share")],
            [
                new("ro-census-2021-activity-rates", "employed_share"),
                new("ro-census-2021-activity-rates", "unemployed_share_of_active"),
                new("ro-employees-per-capita", "employees_per_1000"),
                new("ro-registered-unemployment", "unemployment_rate"),
                new("ro-agriculture-shares-nuts3", "agriculture_employment_share"),
                new("ro-gdp-nuts3", "gdp_per_inhabitant"),
                new("ro-local-budget-per-capita", "own_revenue_per_capita"),
                new("ro-average-pension-county", "average_pension_state_insurance"),
                new("ro-minimum-income-per-1000", "vmg_beneficiaries_per_1000"),
            ]),
        ],
        MaxYearsApart = 10,
    };

    /// <summary>
    /// wave 20b A2: the twins basis (ADR-0066). Both levels: population by domicile (INS, since 1992), density (INS, since
    /// 2011), the links step's wealth control, the share aged 65 and over and employees per 1,000 inhabitants (INS, since
    /// 1992); counties add the share of jobs in agriculture (Eurostat, since 2000), UATs the living floor area per
    /// inhabitant (INS, since 1990). Start years measured on the 2026-12-06 data (most places with every basis value,
    /// earliest such year): counties 2012, all 42 (GDP per inhabitant starts 2012 at county level); UATs 2014, 3,180 of
    /// 3,181 (own revenue per inhabitant has 2004–2014 and 2024: 2011 gives 3,162, 2014 the most before the gap).
    /// One year of tolerance, so a year a source has not published yet does not drop the basis.
    /// </summary>
    public IReadOnlyList<TwinBasisLevel> TwinBasis =>
    [
        new(Domain.Geography.GeoLevels.Nuts3, 2012, 1,
        [
            new("ro-population-uat", "population_domicile"),
            new("ro-population-density", "population_density"),
            Wealth(Domain.Geography.GeoLevels.Nuts3),
            new("ro-population-age-structure", "share_65_plus"),
            new("ro-employees-per-capita", "employees_per_1000"),
            new("ro-agriculture-shares-nuts3", "agriculture_employment_share"),
        ]),
        new(Domain.Geography.GeoLevels.Lau, 2014, 1,
        [
            new("ro-population-uat", "population_domicile"),
            new("ro-population-density", "population_density"),
            Wealth(Domain.Geography.GeoLevels.Lau),
            new("ro-population-age-structure", "share_65_plus"),
            // Not employees per 1,000: with own revenue (the wealth control here) it is the links' jobs-and-revenue
            // family, partly one measure (wave 20b, main session).
            new("ro-housing-space-ratios", "living_floor_area_m2_per_inhabitant"),
        ]),
    ];

    /// <summary>
    /// The search index's left-out point layers (ADR-0075, wave C): OpenStreetMap names of pharmacies, fuel and charging
    /// stations and hospitals include owners' and doctors' names ("Farmacia Florina", "Cabinet Medical …", "Dr. …"),
    /// read on the 2026-12-07 data; no person names outside MPs and presidential candidates.
    /// </summary>
    public IReadOnlyDictionary<string, string> SearchIndexLeftOut { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["ro-osm-pharmacies-points"] = "OpenStreetMap pharmacy names include owners' names.",
        ["ro-osm-fuel-charging-points"] = "OpenStreetMap fuel and charging station names include owners' names.",
        ["ro-osm-hospitals-points"] = "OpenStreetMap hospital points include private practices named after their doctors.",
    };

    /// <summary>The members of the age-structure family (<see cref="LinkFamilies"/>).</summary>
    private static IReadOnlyList<LinkFamilyMember> AgeStructure =>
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
    ];

    /// <summary>INS's age bands of up to ten years: the five-year ones (0–4 to 80–84) and 15–24.</summary>
    private static IEnumerable<LinkFamilyMember> NarrowAgeBands =>
        Enumerable.Range(0, 17).Select(i => $"share_aged_{5 * i}_{5 * i + 4}").Append("share_aged_15_24")
            .Select(id => new LinkFamilyMember("ro-population-structure-nuts3", id));

    /// <summary>The links step's wealth control at a level (one per level), the twins basis's wealth entry.</summary>
    private IndicatorRef Wealth(string level) => LinkControls.Single(c => c.Id == "wealth" && c.Level == level).Indicator;
}
