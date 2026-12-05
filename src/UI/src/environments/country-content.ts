import { CountryContent } from '../app/constants/country-content.constants';

/**
 * Romania's deployment content that the catalog does not publish: the plural names of its boundary levels (the
 * catalog names them "County" and "Municipality (UAT)"), the dashboard's featured indicators and the correlation
 * tab's example questions, by published dataset and indicator id. A feature whose dataset is missing from the catalog
 * is simply not shown.
 */
export const ROMANIA_CONTENT: CountryContent = {
  collation: 'ro',
  levelPlurals: {
    nuts3: $localize`:Plural name of Romania's counties (NUTS 3), e.g. a table tab@@places.countryContent.counties:Counties`,
    lau: $localize`:Plural name of Romania's municipalities (UAT, LAU), e.g. a table tab@@places.countryContent.municipalities:Municipalities`,
  },
  dashboard: {
    kpis: [
      {
        ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
        label: $localize`:Title of the dashboard's population stat tile@@places.countryContent.kpiPopulation:Population`,
        icon: 'group',
        lag: 10,
      },
      {
        ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' },
        label: $localize`:Title of the dashboard's GDP stat tile@@places.countryContent.kpiGdp:GDP per inhabitant`,
        icon: 'euro',
        lag: 1,
      },
      {
        ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
        label: $localize`:Title of the dashboard's unemployment stat tile@@places.countryContent.kpiUnemployment:Registered unemployment rate`,
        icon: 'work',
        lag: 12,
      },
    ],
    rankings: [
      {
        ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' },
        title: $localize`:Title of a dashboard ranking of counties@@places.countryContent.rankingGdp:Highest GDP per inhabitant`,
        mode: 'value',
      },
      {
        ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
        title: $localize`:Title of a dashboard ranking of counties@@places.countryContent.rankingUnemployment:Highest registered unemployment`,
        mode: 'value',
      },
      {
        ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
        title: $localize`:Title of a dashboard ranking of counties by change@@places.countryContent.rankingGrowth:Fastest population growth`,
        mode: 'growth',
        lag: 10,
      },
      {
        ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
        title: $localize`:Title of a dashboard ranking of counties by change@@places.countryContent.rankingDecline:Fastest population decline`,
        mode: 'decline',
        lag: 10,
      },
    ],
    coverageLabels: {
      lau: $localize`:After the number of municipalities in the data coverage tile, e.g. 3,181 municipalities (UAT)@@places.countryContent.coverageMunicipalities:municipalities (UAT)`,
    },
  },
  // Loaded by the correlation tabs only: a chunk of its own, out of the initial bundle.
  correlationTemplates: () =>
    import('./correlation-templates').then((m) => m.ROMANIA_CORRELATION_TEMPLATES),
  // Dot size on the correlation chart: INS population by domicile (counties and UATs, every year since 1992), then
  // Eurostat's resident population by county, then the 2021 census (one period).
  populationIndicators: [
    { datasetId: 'ro-population-uat', indicatorId: 'population_domicile' },
    { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
    { datasetId: 'ro-census-2021-uat', indicatorId: 'resident_population' },
  ],
  // Per km² (ADR-0030 amendment, wave 11): the UAT area from ANCPI's boundaries, summed for counties and the country.
  areaIndicators: [{ datasetId: 'ro-uat-area', indicatorId: 'area_km2' }],
};
