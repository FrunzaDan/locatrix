using System.Globalization;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Derived;

/// <summary>The derived (computed) datasets Locatrix publishes. Each one only combines datasets already published.</summary>
public static class DerivedDatasets
{
    public static RatioDatasetSpec EducationPerCapita { get; } = new(
        "ro-education-per-capita",
        "Education units per 1,000 inhabitants",
        "Education units in the school network divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published datasets.",
        Categories.Education,
        ["education", "schools", "per capita", "uat"],
        TemporalResolution.Snapshot,
        "Yearly (per school year)",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "education_units_per_1000", "Education units per 1,000 inhabitants",
                    "Education units (schools, kindergartens, high schools and attached structures) per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "education units ÷ population by domicile × 1,000"),
                new InputIndicator("ro-school-network", "education_units"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SchoolYearPopulationPeriod,
                "School year Y–Y+1 is divided by the population on 1 January of Y+1, the date that falls inside the school year."),
        ]);

    public static RatioDatasetSpec DwellingsPerCapita { get; } = new(
        "ro-dwellings-per-capita",
        "Dwellings completed per 1,000 inhabitants",
        "New dwellings completed during the year divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published INS datasets.",
        Categories.Housing,
        ["housing", "dwellings", "construction", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "dwellings_completed_per_1000", "Dwellings completed per 1,000 inhabitants",
                    "New dwellings completed during the year per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "dwellings completed ÷ population by domicile × 1,000",
                    IndicatorDirection.HigherIsBetter),
                new InputIndicator("ro-dwellings-completed", "dwellings_completed"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Dwellings completed in year Y are divided by the population on 1 January of Y."),
        ]);

    /// <summary>Tourism intensity: nights spent in tourist accommodation per 1,000 inhabitants.</summary>
    public static RatioDatasetSpec TourismIntensity { get; } = new(
        "ro-tourism-intensity",
        "Tourism intensity (overnight stays per 1,000 inhabitants)",
        "Nights spent in tourist accommodation divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT) with tourist accommodation, every county and the country. Computed by Locatrix from two published INS datasets.",
        Categories.Tourism,
        ["tourism", "overnight stays", "intensity", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "tourist_nights_per_1000", "Overnight stays per 1,000 inhabitants",
                    "Nights spent in tourist accommodation (at least 5 bed places) per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 1, [],
                    "overnight stays ÷ population by domicile × 1,000"),
                new InputIndicator("ro-tourism-uat", "tourist_nights"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Nights spent in year Y are divided by the population on 1 January of Y."),
        ]);

    /// <summary>Age structure from the 2021 census: shares of the resident population aged 65+ and 0–14.</summary>
    public static RatioDatasetSpec CensusAgeShares { get; } = new(
        "ro-census-age-shares",
        "Census 2021: share of residents aged 65+ and 0–14",
        "Residents aged 65 and over, and aged 0–14, as a share of the resident population on 1 December 2021, for every municipality (UAT), county and the country. Computed by Locatrix from INS's 2021 census figures.",
        Categories.Demographics,
        ["population", "census", "age", "ageing", "uat"],
        TemporalResolution.Snapshot,
        "Every 10 years (census)",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "share_65_plus", "Share aged 65 and over",
                    "Residents aged 65 and over as a percentage of the resident population (census, 1 December 2021).",
                    "%", Aggregation.None, 1, [],
                    "residents aged 65+ ÷ resident population × 100"),
                new InputIndicator("ro-census-2021-uat", "population_65_plus"),
                new InputIndicator("ro-census-2021-uat", "resident_population"),
                100,
                SameYear,
                "Both values are from the same census (reference moment 1 December 2021)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "share_0_14", "Share aged 0–14",
                    "Residents aged 0 to 14 as a percentage of the resident population (census, 1 December 2021).",
                    "%", Aggregation.None, 1, [],
                    "residents aged 0–14 ÷ resident population × 100"),
                new InputIndicator("ro-census-2021-uat", "population_0_14"),
                new InputIndicator("ro-census-2021-uat", "resident_population"),
                100,
                SameYear,
                "Both values are from the same census (reference moment 1 December 2021)."),
        ]);

    /// <summary>Dwelling stock per 1,000 inhabitants: the stock on 31 December of Y over the population on 1 January of Y+1.</summary>
    public static RatioDatasetSpec DwellingStockPerCapita { get; } = new(
        "ro-dwelling-stock-per-capita",
        "Dwelling stock per 1,000 inhabitants",
        "Dwellings existing at the end of the year divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published INS datasets.",
        Categories.Housing,
        ["housing", "dwellings", "housing stock", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "dwellings_stock_per_1000", "Dwellings per 1,000 inhabitants",
                    "Dwellings existing on 31 December per 1,000 inhabitants by domicile on the next day (1 January). The population by domicile includes people living abroad, so places with much emigration have more dwellings per inhabitant than per resident.",
                    "per 1,000 inhabitants", Aggregation.None, 1, [],
                    "dwellings at the end of year Y ÷ population by domicile on 1 January of Y+1 × 1,000"),
                new InputIndicator("ro-dwelling-stock", "dwellings_stock"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                NextYear,
                "The stock on 31 December of year Y is divided by the population on 1 January of Y+1, the next day; the ratio is published for year Y."),
        ]);

    /// <summary>Live births and deaths per 1,000 inhabitants (population by domicile on 1 January of the same year).</summary>
    public static RatioDatasetSpec VitalRates { get; } = new(
        "ro-vital-rates-uat",
        "Live births and deaths per 1,000 inhabitants",
        "Live births and deaths during the year divided by the population by domicile on 1 January, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published INS datasets; INS's own crude rates use the population on 1 July and differ slightly.",
        Categories.Demographics,
        ["population", "births", "deaths", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "live_births_per_1000", "Live births per 1,000 inhabitants",
                    "Live births during the year per 1,000 inhabitants by domicile on 1 January.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "live births ÷ population by domicile on 1 January × 1,000"),
                new InputIndicator("ro-vital-events-uat", "live_births"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Births in year Y are divided by the population on 1 January of Y."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "deaths_per_1000", "Deaths per 1,000 inhabitants",
                    "Deaths during the year per 1,000 inhabitants by domicile on 1 January. It reflects the age structure as much as health: older places have more deaths.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "deaths ÷ population by domicile on 1 January × 1,000"),
                new InputIndicator("ro-vital-events-uat", "deaths"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Deaths in year Y are divided by the population on 1 January of Y."),
        ]);

    /// <summary>Doctors and family doctors per 1,000 inhabitants (where staff work over where people have their domicile).</summary>
    public static RatioDatasetSpec MedicalStaffPerCapita { get; } = new(
        "ro-medical-staff-per-capita",
        "Doctors and family doctors per 1,000 inhabitants",
        "Doctors and family doctors divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published INS datasets. Staff are counted where they work, so towns with hospitals have high values and the communes around them low ones.",
        Categories.Health,
        ["health", "doctors", "family doctors", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "doctors_per_1000", "Doctors per 1,000 inhabitants",
                    "Doctors (all specialties, family doctors included) working in the place per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "doctors ÷ population by domicile × 1,000"),
                new InputIndicator("ro-medical-staff-uat", "doctors"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Staff in year Y are divided by the population on 1 January of Y."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "family_doctors_per_1000", "Family doctors per 1,000 inhabitants",
                    "Family doctors working in the place per 1,000 inhabitants by domicile.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "family doctors ÷ population by domicile × 1,000"),
                new InputIndicator("ro-medical-staff-uat", "family_doctors"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                SameYear,
                "Staff in year Y are divided by the population on 1 January of Y."),
        ]);

    /// <summary>Housing per resident from the 2021 census: dwellings, occupancy and living floor area.</summary>
    public static RatioDatasetSpec CensusHousing { get; } = new(
        "ro-census-housing-ratios",
        "Census 2021: dwellings, occupancy and living space per resident",
        "Conventional dwellings per 1,000 residents, the share of dwellings occupied and the living floor area per resident on 1 December 2021, for every municipality (UAT), county and the country. Computed by Locatrix from INS's 2021 census figures.",
        Categories.Housing,
        ["housing", "dwellings", "census", "living space", "per capita", "uat"],
        TemporalResolution.Snapshot,
        "Every 10 years (census)",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "dwellings_per_1000_residents", "Dwellings per 1,000 residents",
                    "Conventional dwellings (occupied or not) per 1,000 usually resident people (census, 1 December 2021).",
                    "per 1,000 residents", Aggregation.None, 1, [],
                    "conventional dwellings ÷ resident population × 1,000"),
                new InputIndicator("ro-census-2021-dwellings", "conventional_dwellings"),
                new InputIndicator("ro-census-2021-uat", "resident_population"),
                1000,
                SameYear,
                "Both values are from the same census (reference moment 1 December 2021)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "occupied_dwellings_share", "Share of dwellings occupied",
                    "Occupied conventional dwellings as a percentage of all conventional dwellings (census, 1 December 2021). Unoccupied dwellings include holiday homes, dwellings for sale or rent and abandoned ones.",
                    "%", Aggregation.None, 1, [],
                    "occupied conventional dwellings ÷ conventional dwellings × 100"),
                new InputIndicator("ro-census-2021-dwellings", "occupied_dwellings"),
                new InputIndicator("ro-census-2021-dwellings", "conventional_dwellings"),
                100,
                SameYear,
                "Both values are from the same census (reference moment 1 December 2021)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "living_area_per_resident", "Living floor area per resident",
                    "Floor area of the rooms used for living, in all conventional dwellings (occupied or not), per usually resident person (census, 1 December 2021).",
                    "m² per resident", Aggregation.None, 1, [],
                    "living floor area ÷ resident population"),
                new InputIndicator("ro-census-2021-dwellings", "living_floor_area"),
                new InputIndicator("ro-census-2021-uat", "resident_population"),
                1,
                SameYear,
                "Both values are from the same census (reference moment 1 December 2021)."),
        ]);

    /// <summary>
    /// Pharmacies mapped in OpenStreetMap per 10,000 inhabitants. Derived from an ODbL dataset, so it is published under
    /// ODbL too (inherited, ADR-0018), with INS's attribution for the population. No direction: no cited reference says
    /// which density is better.
    /// </summary>
    public static RatioDatasetSpec OsmPharmaciesPerCapita { get; } = new(
        "ro-osm-pharmacies-per-10k",
        "Pharmacies mapped in OpenStreetMap per 10,000 inhabitants",
        "Pharmacies mapped in OpenStreetMap divided by the population by domicile, per 10,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix; a database derived from OpenStreetMap, licensed under the Open Database License: © OpenStreetMap contributors.",
        Categories.Health,
        ["health", "pharmacies", "openstreetmap", "per capita", "uat"],
        TemporalResolution.Snapshot,
        "When the OpenStreetMap extract is refreshed",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "pharmacies_per_10000", "Pharmacies (OpenStreetMap) per 10,000 inhabitants",
                    "Pharmacies mapped in OpenStreetMap per 10,000 inhabitants by domicile. Low values can mean pharmacies that are not mapped yet.",
                    "per 10,000 inhabitants", Aggregation.None, 2, [],
                    "pharmacies mapped in OpenStreetMap ÷ population by domicile × 10,000"),
                new InputIndicator("ro-osm-pharmacies", "pharmacies"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                10000,
                SameYear,
                "Pharmacies mapped in the extract of year Y (its date is in the notes of ro-osm-pharmacies) are divided by the population by domicile on 1 January of Y, the latest population INS publishes per UAT.",
                CarriedFlags: [OsmLayers.NoneMappedFlag]),
        ]);

    /// <summary>
    /// Local budgets per inhabitant and the share of own revenue (MDLPA execution, ADR-0012). No direction (ADR-0015):
    /// more spending or revenue per inhabitant is not better or worse in itself, and a low own-revenue share is what the
    /// equalisation transfers are designed to produce for poorer places, so no cited reference ranks the values.
    /// </summary>
    public static RatioDatasetSpec LocalBudgetPerCapita { get; } = new(
        "ro-local-budget-per-capita",
        "Local budgets per inhabitant and share of own revenue",
        "Own revenue and expenditure of the local budget per inhabitant by domicile, and own revenue as a share of total revenue, for every municipality (UAT), the counties and the country. Computed by Locatrix from MDLPA's local budget execution and INS's population by domicile.",
        Categories.Economy,
        ["public finance", "local budget", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "own_revenue_per_capita", "Own revenue per inhabitant",
                    "Own revenue of the local budget (venituri proprii, including the shares of personal income tax) per inhabitant by domicile. County values cover the UATs of the county, not the county council.",
                    "lei per inhabitant", Aggregation.None, 0, [],
                    "own revenue (lei) ÷ population by domicile"),
                new InputIndicator("ro-local-budget-uat", "local_budget_own_revenue"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1,
                SameYear,
                "Revenue collected during year Y is divided by the population by domicile on 1 January of Y (INS POP107D), the only population INS publishes per UAT; it counts legal residents, including people living abroad."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "expenditure_per_capita", "Local budget expenditure per inhabitant",
                    "Expenditure paid from the local budget per inhabitant by domicile. County values cover the UATs of the county, not the county council.",
                    "lei per inhabitant", Aggregation.None, 0, [],
                    "total expenditure (lei) ÷ population by domicile"),
                new InputIndicator("ro-local-budget-uat", "local_budget_expenditure"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1,
                SameYear,
                "Expenditure paid during year Y is divided by the population by domicile on 1 January of Y (INS POP107D), the only population INS publishes per UAT; it counts legal residents, including people living abroad."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "own_revenue_share", "Own revenue as a share of total revenue",
                    "Own revenue (venituri proprii, including the shares of personal income tax) as a percentage of the total revenue of the local budget. EU-funded projects raise total revenue in the years they are paid, which lowers the share.",
                    "%", Aggregation.None, 1, [],
                    "own revenue ÷ total revenue × 100"),
                new InputIndicator("ro-local-budget-uat", "local_budget_own_revenue"),
                new InputIndicator("ro-local-budget-uat", "local_budget_revenue"),
                100,
                SameYear,
                "Both amounts are from the same year's budget execution."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "own_revenue_excl_income_tax_per_capita", "Own revenue without the income-tax shares per inhabitant",
                    "Own revenue of the local budget minus the shares and amounts of personal income tax within it (budget chapter 04.02), per inhabitant by domicile: mainly the taxes, fees and other revenue the UAT collects itself. County values cover the UATs of the county, not the county council.",
                    "lei per inhabitant", Aggregation.None, 0, [],
                    "own revenue without the income-tax shares (lei) ÷ population by domicile"),
                new InputIndicator("ro-local-budget-uat", "local_budget_own_revenue_excl_income_tax"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1,
                SameYear,
                "Revenue collected during year Y is divided by the population by domicile on 1 January of Y (INS POP107D), the only population INS publishes per UAT; it counts legal residents, including people living abroad."),
        ]);

    /// <summary>
    /// County councils' own revenue and expenditure per inhabitant, by county, over both populations the owner asked for:
    /// resident (Eurostat, the people who live in the county, which a county council serves) and by domicile (INS POP107D
    /// summed over the county's UATs, the population the UAT ratios use). No direction: no cited reference says which
    /// level of council spending is better.
    /// </summary>
    public static RatioDatasetSpec CountyCouncilBudgetPerCapita { get; } = new(
        "ro-local-budget-county-council-per-capita",
        "County council budgets per inhabitant",
        "Own revenue and expenditure of each county council's own budget per resident (Eurostat) and per inhabitant by domicile (INS), for every county (no national value: Bucharest has no county council). Computed by Locatrix from MDLPA's local budget execution and the two population series.",
        Categories.Economy,
        ["public finance", "local budget", "county council", "per capita", "county"],
        TemporalResolution.Annual,
        "Annual",
        [
            CouncilRatio("council_expenditure_per_resident", "County council expenditure per resident", "local_budget_expenditure", "expenditure", resident: true),
            CouncilRatio("council_expenditure_per_domicile", "County council expenditure per inhabitant by domicile", "local_budget_expenditure", "expenditure", resident: false),
            CouncilRatio("council_own_revenue_per_resident", "County council own revenue per resident", "local_budget_own_revenue", "own revenue", resident: true),
            CouncilRatio("council_own_revenue_per_domicile", "County council own revenue per inhabitant by domicile", "local_budget_own_revenue", "own revenue", resident: false),
        ]);

    private static RatioDefinition CouncilRatio(string id, string name, string input, string what, bool resident) => new(
        new IndicatorDefinition(
            id, name,
            $"The county council's {what} (its own budget, section A of the Ministry's county sheet) per {(resident ? "resident on 1 January (Eurostat)" : "inhabitant by domicile on 1 January (INS POP107D, summed over the county's UATs)")}. No national value: the councils' total leaves out Bucharest, which has no county council, while the country's population includes it.",
            "lei per inhabitant", Aggregation.None, 0, [],
            $"county council {what} (lei) ÷ {(resident ? "resident population" : "population by domicile")}"),
        new InputIndicator("ro-local-budget-county-council", input),
        resident ? new InputIndicator("ro-population-nuts3", "population") : new InputIndicator("ro-population-uat", "population_domicile"),
        1,
        SameYear,
        resident
            ? "Amounts of year Y are divided by the resident population on 1 January of Y (Eurostat demo_r_pjanaggr3, from 2014): the people who usually live in the county, whom the county council serves."
            : "Amounts of year Y are divided by the population by domicile on 1 January of Y (INS POP107D, from 2015), as the UAT ratios are; it counts legal residents, including people living abroad.",
        geo => geo != "RO");

    /// <summary>
    /// Passenger cars per 1,000 people (two denominators: residents, Eurostat; inhabitants by domicile, INS) and the
    /// shares of electric and hybrid cars, by county. Car density has no direction (no cited reference says which density
    /// is better). The electric share is higher-is-better after Regulation (EU) 2023/851 (owner decision 2026-12-03,
    /// ADR-0015); the hybrid share has none (hybrids still burn fuel and the codes mix plug-in and non-plug-in).
    /// </summary>
    public static RatioDatasetSpec VehicleRatios { get; } = new(
        "ro-registered-vehicles-ratios",
        "Passenger cars per 1,000 people and electric and hybrid car shares",
        "Registered passenger cars per 1,000 residents and per 1,000 inhabitants by domicile, and electric and hybrid cars as a share of all passenger cars, for every county and the country. Computed by Locatrix from DRPCIV's registered fleet, Eurostat's resident population and INS's population by domicile.",
        Categories.Transport,
        ["vehicles", "cars", "electric cars", "motorisation", "per capita", "county"],
        TemporalResolution.Annual,
        "Yearly",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "passenger_cars_per_1000", "Passenger cars per 1,000 residents",
                    "Passenger cars registered on 31 December per 1,000 residents on 1 January of the same year. Cars are counted in their county of registration.",
                    "per 1,000 residents", Aggregation.None, 1, [],
                    "registered passenger cars ÷ resident population × 1,000"),
                new InputIndicator("ro-registered-vehicles", "passenger_cars"),
                new InputIndicator("ro-population-nuts3", "population"),
                1000,
                SameYear,
                "Cars registered on 31 December of year Y are divided by the resident population on 1 January of Y (Eurostat), the latest population published for every year of the series."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "passenger_cars_per_1000_domicile", "Passenger cars per 1,000 inhabitants by domicile",
                    "Passenger cars registered on 31 December per 1,000 inhabitants by domicile (INS, legal address) on the next 1 January. The population by domicile includes many people living abroad, so this value is lower than the one per 1,000 residents.",
                    "per 1,000 inhabitants (domicile)", Aggregation.None, 1, [],
                    "registered passenger cars ÷ population by domicile × 1,000"),
                new InputIndicator("ro-registered-vehicles", "passenger_cars"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                NextYear,
                "Per 1,000 inhabitants by domicile: cars registered on 31 December of year Y are divided by the population by domicile on 1 January of Y+1 (INS), the next day."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "electric_car_share", "Share of electric passenger cars",
                    "Electric passenger cars as a percentage of all registered passenger cars on 31 December. Higher is better: Regulation (EU) 2023/851 sets a 100 % CO2 reduction target (0 g CO2/km) for new passenger cars from 2035.",
                    "%", Aggregation.None, 2, [],
                    "electric passenger cars ÷ passenger cars × 100",
                    IndicatorDirection.HigherIsBetter),
                new InputIndicator("ro-registered-vehicles", "electric_cars"),
                new InputIndicator("ro-registered-vehicles", "passenger_cars"),
                100,
                SameYear,
                "Both counts are DRPCIV's for 31 December of the same year. Direction higher-is-better (ADR-0015): Regulation (EU) 2023/851 amending Regulation (EU) 2019/631 on CO2 emission standards for new cars and vans sets a 100 % reduction target for new passenger cars from 2035 (https://eur-lex.europa.eu/eli/reg/2023/851/oj; European Commission summary: https://climate.ec.europa.eu/eu-action/transport/road-transport-reducing-co2-emissions-vehicles/co2-emission-performance-standards-cars-and-vans_en)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "hybrid_car_share", "Share of hybrid passenger cars",
                    "Hybrid passenger cars (DRPCIV's \"HIBRID\" fuel codes, plug-in or not) as a percentage of all registered passenger cars on 31 December.",
                    "%", Aggregation.None, 2, [],
                    "hybrid passenger cars ÷ passenger cars × 100"),
                new InputIndicator("ro-registered-vehicles", "hybrid_cars"),
                new InputIndicator("ro-registered-vehicles", "passenger_cars"),
                100,
                SameYear,
                "Both counts are DRPCIV's for 31 December of the same year. No direction: hybrids still burn fuel, and DRPCIV's hybrid codes mix plug-in and non-plug-in cars."),
        ]);

    /// <summary>
    /// Hospital beds per 1,000 inhabitants. No direction (ADR-0015): beds are counted where the hospital is, so a town
    /// serves its surroundings, and more beds per inhabitant is not by itself better (fewer, better-used beds can be).
    /// </summary>
    public static RatioDatasetSpec HospitalBedsUatPerCapita { get; } = new(
        "ro-hospital-beds-per-capita",
        "Hospital beds per 1,000 inhabitants",
        "Hospital beds for continuous admission and for day cases divided by the population by domicile, per 1,000 inhabitants, for every municipality (UAT) with a hospital, every county and the country. Computed by Locatrix from two published INS datasets. Beds are counted where the hospital is, so towns with hospitals have high values.",
        Categories.Health,
        ["health", "hospitals", "hospital beds", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "hospital_beds_per_1000", "Hospital beds per 1,000 inhabitants",
                    "Hospital beds for continuous admission (public and private) in the place per 1,000 inhabitants by domicile on 1 January.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "hospital beds (continuous admission) ÷ population by domicile × 1,000"),
                new InputIndicator("ro-hospital-beds-uat", "hospital_beds"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                PopulationYear,
                PopulationYearRule("Beds")),
            new RatioDefinition(
                new IndicatorDefinition(
                    "hospital_day_beds_per_1000", "Hospital day-case beds per 1,000 inhabitants",
                    "Hospital beds for day cases (public and private) in the place per 1,000 inhabitants by domicile on 1 January.",
                    "per 1,000 inhabitants", Aggregation.None, 2, [],
                    "hospital beds for day cases ÷ population by domicile × 1,000"),
                new InputIndicator("ro-hospital-beds-uat", "hospital_day_beds"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                PopulationYear,
                PopulationYearRule("Beds")),
        ]);

    /// <summary>
    /// Hospital beds (Ministry of Health table) per 1,000 residents, as the ministry computes it, and per 1,000 inhabitants
    /// by domicile (INS). No direction.
    /// </summary>
    public static RatioDatasetSpec HospitalBedsPerCapita { get; } = new(
        "ro-ms-hospital-beds-per-1000",
        "Hospital beds per 1,000 people (Ministry of Health table)",
        "Beds in the hospitals of the Ministry of Health's table per 1,000 residents and per 1,000 inhabitants by domicile, for every county and the country. Computed by Locatrix from the ministry's table, Eurostat's resident population and INS's population by domicile.",
        Categories.Health,
        ["health", "hospitals", "hospital beds", "per capita", "county"],
        TemporalResolution.Annual,
        "Yearly",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "hospital_beds_per_1000", "Hospital beds per 1,000 residents",
                    "Beds on 31 December in hospitals under the Ministry of Health, local administrations and the Romanian Academy, per 1,000 residents on 1 January of the same year. Private hospitals are not in the source table.",
                    "per 1,000 residents", Aggregation.None, 2, [],
                    "hospital beds ÷ resident population × 1,000"),
                new InputIndicator("ro-ms-hospital-beds-county", "hospital_beds"),
                new InputIndicator("ro-population-nuts3", "population"),
                1000,
                SameYear,
                "Beds on 31 December of year Y are divided by the resident population on 1 January of Y (Eurostat): the population the Ministry of Health's own table uses for its beds per 1,000 inhabitants (19,067,576 for 2024)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "hospital_beds_per_1000_domicile", "Hospital beds per 1,000 inhabitants by domicile",
                    "Beds on 31 December in hospitals under the Ministry of Health, local administrations and the Romanian Academy, per 1,000 inhabitants by domicile (INS, legal address) on the next 1 January. The population by domicile includes many people living abroad, so this value is lower than the one per 1,000 residents.",
                    "per 1,000 inhabitants (domicile)", Aggregation.None, 2, [],
                    "hospital beds ÷ population by domicile × 1,000"),
                new InputIndicator("ro-ms-hospital-beds-county", "hospital_beds"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                NextYear,
                "Per 1,000 inhabitants by domicile: beds on 31 December of year Y are divided by the population by domicile on 1 January of Y+1 (INS), the next day."),
        ]);

    /// <summary>
    /// Outpatient specialist doctors under CNAS contract per 10,000 residents (Eurostat) and per 10,000 inhabitants by
    /// domicile (INS, published for the current year too). No direction.
    /// </summary>
    public static RatioDatasetSpec OutpatientDoctorsPerCapita { get; } = new(
        "ro-cnas-outpatient-doctors-per-10k",
        "Outpatient specialist doctors (CNAS contract) per 10,000 people",
        "Doctors of clinical specialties under contract in outpatient specialty care per 10,000 residents and per 10,000 inhabitants by domicile, for every county and the country, at the end of each quarter. Computed by Locatrix from CNAS's tables, Eurostat's resident population and INS's population by domicile.",
        Categories.Health,
        ["health", "doctors", "outpatient care", "per capita", "county", "quarterly"],
        TemporalResolution.Quarterly,
        "Quarterly",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "outpatient_doctors_per_10000", "Outpatient specialist doctors per 10,000 residents",
                    "Doctors of clinical specialties under contract with the health insurance house in outpatient specialty care, per 10,000 residents. The national value includes the doctors of the national AOPSNAJ house, which no county has.",
                    "per 10,000 residents", Aggregation.None, 2, [],
                    "outpatient specialist doctors ÷ resident population × 10,000"),
                new InputIndicator("ro-cnas-outpatient-doctors", "outpatient_doctors"),
                new InputIndicator("ro-population-nuts3", "population"),
                10000,
                YearOfQuarter,
                "Doctors at the end of a quarter of year Y are divided by the resident population on 1 January of Y (Eurostat); quarters of a year whose population is not published yet get no value."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "outpatient_doctors_per_10000_domicile", "Outpatient specialist doctors per 10,000 inhabitants by domicile",
                    "Doctors of clinical specialties under contract with the health insurance house in outpatient specialty care, per 10,000 inhabitants by domicile (INS, legal address). The population by domicile includes many people living abroad, so this value is lower than the one per 10,000 residents. The national value includes the AOPSNAJ house's doctors.",
                    "per 10,000 inhabitants (domicile)", Aggregation.None, 2, [],
                    "outpatient specialist doctors ÷ population by domicile × 10,000"),
                new InputIndicator("ro-cnas-outpatient-doctors", "outpatient_doctors"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                10000,
                YearOfQuarter,
                "Per 10,000 inhabitants by domicile: doctors at the end of a quarter of year Y are divided by the population by domicile on 1 January of Y (INS), which is published for the current year."),
        ]);

    /// <summary>
    /// Family doctors under CNAS contract (those paid for the whole quarter) per 10,000 residents (Eurostat) and per 10,000
    /// inhabitants by domicile (INS). No direction: no cited WHO, EU or Romanian rule says more family doctors per person is
    /// better. The framework contract's norms (HG 400/2014 annex 2, art. 1 (9)) set an "optimal" list of 1,800 persons per
    /// family doctor for planning: a target size, not a better side (Research/01 §3.8).
    /// </summary>
    public static RatioDatasetSpec FamilyDoctorsPerCapita { get; } = new(
        "ro-cnas-family-doctors-per-10k",
        "Family doctors (CNAS contract) per 10,000 people",
        "Family doctors under contract with the health insurance houses who were paid for the whole quarter, per 10,000 residents and per 10,000 inhabitants by domicile, for every county and the country. Computed by Locatrix from CNAS's quarterly family doctor tables, Eurostat's resident population and INS's population by domicile.",
        Categories.Health,
        ["health", "family doctors", "primary care", "per capita", "county", "quarterly"],
        TemporalResolution.Quarterly,
        "Quarterly",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "family_doctors_per_10000", "Family doctors (CNAS contract) per 10,000 residents",
                    "Family doctors under contract with the health insurance house who were paid for the whole quarter (only they are in CNAS's table), per 10,000 residents. Doctors paid for part of the quarter are not counted. The national value includes the doctors of the national AOPSNAJ house, which no county has.",
                    "per 10,000 residents", Aggregation.None, 2, [],
                    "family doctors paid for the whole quarter ÷ resident population × 10,000"),
                new InputIndicator("ro-cnas-family-doctors", CnasFamilyDoctorsBuilder.Doctors.Id),
                new InputIndicator("ro-population-nuts3", "population"),
                10000,
                YearOfQuarter,
                "Family doctors of a quarter of year Y are divided by the resident population on 1 January of Y (Eurostat); quarters of a year whose population is not published yet get no value. No direction: no cited reference says which side is better."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "family_doctors_per_10000_domicile", "Family doctors (CNAS contract) per 10,000 inhabitants by domicile",
                    "Family doctors under contract with the health insurance house who were paid for the whole quarter, per 10,000 inhabitants by domicile (INS, legal address). The population by domicile includes many people living abroad, so this value is lower than the one per 10,000 residents. The national value includes the AOPSNAJ house's doctors.",
                    "per 10,000 inhabitants (domicile)", Aggregation.None, 2, [],
                    "family doctors paid for the whole quarter ÷ population by domicile × 10,000"),
                new InputIndicator("ro-cnas-family-doctors", CnasFamilyDoctorsBuilder.Doctors.Id),
                new InputIndicator("ro-population-uat", "population_domicile"),
                10000,
                YearOfQuarter,
                "Per 10,000 inhabitants by domicile: family doctors of a quarter of year Y are divided by the population by domicile on 1 January of Y (INS), which is published for the current year."),
        ]);

    /// <summary>
    /// Shares of old and of diesel passenger cars from DRPCIV's summary tables. No direction: no cited reference says which
    /// share is better for a place (newer cars are cleaner, but the fleet's age is not a target in any cited rule).
    /// </summary>
    public static RatioDatasetSpec PassengerCarAgeShares { get; } = new(
        "ro-passenger-cars-age-shares",
        "Shares of old and of diesel passenger cars",
        "Passenger cars over 20 and over 12 years old, and diesel passenger cars, as a share of all passenger cars on 31 December, for every county and the country. Computed by Locatrix from DRPCIV's yearly summary tables (2012–2023).",
        Categories.Transport,
        ["vehicles", "cars", "vehicle age", "diesel", "county"],
        TemporalResolution.Annual,
        "Yearly",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "cars_over_20_share", "Share of passenger cars over 20 years old",
                    "Passenger cars over 20 years old as a percentage of all passenger cars on 31 December (DRPCIV's summary table).",
                    "%", Aggregation.None, 1, [],
                    "passenger cars over 20 years old ÷ passenger cars × 100"),
                new InputIndicator("ro-passenger-cars-by-age", "cars_age_over_20"),
                new InputIndicator("ro-passenger-cars-by-age", "cars_summary_total"),
                100,
                SameYear,
                "Both counts are from the same year's DRPCIV summary table (31 December)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "cars_over_12_share", "Share of passenger cars over 12 years old",
                    "Passenger cars over 12 years old as a percentage of all passenger cars on 31 December (DRPCIV's summary table, from 2013).",
                    "%", Aggregation.None, 1, [],
                    "passenger cars over 12 years old ÷ passenger cars × 100"),
                new InputIndicator("ro-passenger-cars-by-age", "cars_age_over_12"),
                new InputIndicator("ro-passenger-cars-by-age", "cars_summary_total"),
                100,
                SameYear,
                "Both counts are from the same year's DRPCIV summary table (31 December)."),
            new RatioDefinition(
                new IndicatorDefinition(
                    "cars_diesel_share", "Share of diesel passenger cars",
                    "Diesel passenger cars as a percentage of all passenger cars on 31 December (DRPCIV's summary table).",
                    "%", Aggregation.None, 1, [],
                    "diesel passenger cars ÷ passenger cars × 100"),
                new InputIndicator("ro-passenger-cars-by-age", "cars_diesel"),
                new InputIndicator("ro-passenger-cars-by-age", "cars_summary_total"),
                100,
                SameYear,
                "Both counts are from the same year's DRPCIV summary table (31 December)."),
        ]);

    /// <summary>
    /// Family-doctor practices and pharmacies (INS's health network survey) per 10,000 inhabitants. No direction: units
    /// are counted where they are, and a count of practices says nothing about their size.
    /// </summary>
    public static RatioDatasetSpec HealthUnitsPerCapita { get; } = new(
        "ro-health-units-per-capita",
        "Family-doctor practices and pharmacies per 10,000 inhabitants",
        "Family-doctor practices and pharmacies divided by the population by domicile, per 10,000 inhabitants, for every municipality (UAT), county and the country. Computed by Locatrix from two published INS datasets. Units are counted where they are, not where their patients live.",
        Categories.Health,
        ["health", "family doctors", "pharmacies", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "family_doctor_practices_per_10000", "Family-doctor practices per 10,000 inhabitants",
                    "Family-doctor practices (public and private) in the place per 10,000 inhabitants by domicile on 1 January. A practice can have one or more doctors.",
                    "per 10,000 inhabitants", Aggregation.None, 2, [],
                    "family-doctor practices ÷ population by domicile × 10,000"),
                new InputIndicator("ro-health-units-uat", "family_doctor_practices"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                10000,
                PopulationYear,
                PopulationYearRule("Units")),
            new RatioDefinition(
                new IndicatorDefinition(
                    "pharmacies_per_10000", "Pharmacies per 10,000 inhabitants",
                    "Pharmacies (public and private; pharmacy points not included) in the place per 10,000 inhabitants by domicile on 1 January.",
                    "per 10,000 inhabitants", Aggregation.None, 2, [],
                    "pharmacies ÷ population by domicile × 10,000"),
                new InputIndicator("ro-health-units-uat", "pharmacies"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                10000,
                PopulationYear,
                PopulationYearRule("Units")),
        ]);

    /// <summary>
    /// Water and sewer network lengths per 1,000 inhabitants, and the sewer network as a percentage of the water network
    /// (all INS, km). Locatrix publishes no area per UAT, so there is no per-km² density. No direction: network length
    /// per inhabitant depends on how spread out a place is, and a long sewer network relative to the water network can
    /// also mean rain-water sewers or a short water network, not better service.
    /// </summary>
    public static RatioDatasetSpec WaterSewerNetworkRatios { get; } = new(
        "ro-water-sewer-network-ratios",
        "Water and sewer networks per 1,000 inhabitants and sewer relative to water",
        "Drinking-water and public sewer network lengths per 1,000 inhabitants by domicile, and the sewer network length as a percentage of the water network length, for every municipality (UAT) INS lists, every county and the country. Computed by Locatrix from published INS datasets.",
        Categories.Infrastructure,
        ["infrastructure", "utilities", "sewerage", "water supply", "networks", "per capita", "uat"],
        TemporalResolution.Annual,
        "Annual",
        [
            new RatioDefinition(
                new IndicatorDefinition(
                    "water_network_km_per_1000", "Water network (km) per 1,000 inhabitants",
                    "Simple length of the drinking-water distribution network per 1,000 inhabitants by domicile on 1 January. Spread-out places need longer networks for the same service.",
                    "km per 1,000 inhabitants", Aggregation.None, 2, [],
                    "water network length (km) ÷ population by domicile × 1,000"),
                new InputIndicator("ro-water-network-uat", "water_network_km"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                PopulationYear,
                PopulationYearRule("Lengths")),
            new RatioDefinition(
                new IndicatorDefinition(
                    "sewer_network_km_per_1000", "Sewer network (km) per 1,000 inhabitants",
                    "Simple length of the public sewer network per 1,000 inhabitants by domicile on 1 January. Spread-out places need longer networks for the same service.",
                    "km per 1,000 inhabitants", Aggregation.None, 2, [],
                    "sewer network length (km) ÷ population by domicile × 1,000"),
                new InputIndicator("ro-sewer-network-uat", "sewer_network_km"),
                new InputIndicator("ro-population-uat", "population_domicile"),
                1000,
                PopulationYear,
                PopulationYearRule("Lengths")),
            new RatioDefinition(
                new IndicatorDefinition(
                    "sewer_to_water_network_pct", "Sewer network as % of the water network",
                    "Simple length of the public sewer network as a percentage of the simple length of the drinking-water distribution network in the same year. A rough sign of how far sewerage follows the water network; rain-water sewers count too, so values can exceed 100 %. Municipalities INS does not list in the sewer matrix have no value.",
                    "%", Aggregation.None, 1, [],
                    "sewer network length ÷ drinking-water network length × 100"),
                new InputIndicator("ro-sewer-network-uat", "sewer_network_km"),
                new InputIndicator("ro-water-network-uat", "water_network_km"),
                100,
                SameYear,
                "Both lengths are for the same year Y (from 1990)."),
        ]);

    public static IReadOnlyList<IDerivedDatasetBuilder> All { get; } =
    [
        new RatioDatasetBuilder(EducationPerCapita),
        new RatioDatasetBuilder(DwellingsPerCapita),
        new RatioDatasetBuilder(TourismIntensity),
        new RatioDatasetBuilder(CensusAgeShares),
        new RatioDatasetBuilder(DwellingStockPerCapita),
        new RatioDatasetBuilder(VitalRates),
        new RatioDatasetBuilder(MedicalStaffPerCapita),
        new RatioDatasetBuilder(CensusHousing),
        new RatioDatasetBuilder(OsmPharmaciesPerCapita),
        new RatioDatasetBuilder(LocalBudgetPerCapita),
        new RatioDatasetBuilder(CountyCouncilBudgetPerCapita),
        new RatioDatasetBuilder(VehicleRatios),
        new RatioDatasetBuilder(HospitalBedsPerCapita),
        new RatioDatasetBuilder(OutpatientDoctorsPerCapita),
        new RatioDatasetBuilder(FamilyDoctorsPerCapita),
        new RatioDatasetBuilder(PassengerCarAgeShares),
        new RatioDatasetBuilder(HospitalBedsUatPerCapita),
        new RatioDatasetBuilder(HealthUnitsPerCapita),
        new RatioDatasetBuilder(WaterSewerNetworkRatios),
    ];

    /// <summary>"2026-Q2" → "2026": a quarter over the population on 1 January of its year.</summary>
    public static string? YearOfQuarter(string period) =>
        period.Length == 7 && period[4..6] == "-Q" && period[6] is >= '1' and <= '4' ? SameYear(period[..4]) : null;

    /// <summary>A flow during year Y over the population on 1 January of Y (both annual periods "YYYY").</summary>
    public static string? SameYear(string period) => period.Length == 4 && int.TryParse(period, CultureInfo.InvariantCulture, out _) ? period : null;

    /// <summary>
    /// <see cref="SameYear"/> limited to the years ro-population-uat has (from <see cref="TempoUatPopulationBuilder.FirstYear"/>,
    /// 1992): earlier years of a longer numerator series are reported once as having no denominator period, not per place.
    /// </summary>
    public static string? PopulationYear(string period) =>
        SameYear(period) is { } year && int.Parse(year, CultureInfo.InvariantCulture) >= TempoUatPopulationBuilder.FirstYear ? year : null;

    private static string PopulationYearRule(string what) =>
        $"{what} in year Y are divided by the population on 1 January of Y, as for medical staff; the population by domicile per UAT starts in {TempoUatPopulationBuilder.FirstYear}, so earlier years have no ratio.";

    /// <summary>A stock on 31 December of Y over the population on 1 January of Y+1 ("2024" → "2025").</summary>
    public static string? NextYear(string period) =>
        SameYear(period) is { } year ? (int.Parse(year, CultureInfo.InvariantCulture) + 1).ToString("D4", CultureInfo.InvariantCulture) : null;

    /// <summary>"2025-2026" → "2026": population by domicile is measured on 1 January, inside the school year.</summary>
    public static string? SchoolYearPopulationPeriod(string schoolYear) =>
        SchoolNetworkBuilder.SchoolYearOf(schoolYear) is { } year && year == schoolYear
            ? int.Parse(year[5..], CultureInfo.InvariantCulture).ToString("D4", CultureInfo.InvariantCulture)
            : null;
}
