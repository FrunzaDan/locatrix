import { CountryContent } from '../app/constants/country-content.constants';

/**
 * Romania's deployment content that the catalog does not publish: the plural names of its boundary levels (the
 * catalog names them "County" and "Municipality (UAT)") and the dashboard's featured indicators, by published
 * dataset and indicator id. A feature whose dataset is missing from the catalog is simply not shown.
 */
export const ROMANIA_CONTENT: CountryContent = {
  levelPlurals: { nuts3: 'Counties', lau: 'Municipalities' },
  dashboard: {
    kpis: [
      {
        ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
        label: 'Population',
        icon: 'group',
        lag: 10,
      },
      {
        ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' },
        label: 'GDP per inhabitant',
        icon: 'euro',
        lag: 1,
      },
      {
        ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
        label: 'Registered unemployment rate',
        icon: 'work',
        lag: 12,
      },
    ],
    rankings: [
      {
        ref: { datasetId: 'ro-gdp-nuts3', indicatorId: 'gdp_per_inhabitant' },
        title: 'Highest GDP per inhabitant',
        mode: 'value',
      },
      {
        ref: { datasetId: 'ro-registered-unemployment', indicatorId: 'unemployment_rate' },
        title: 'Highest registered unemployment',
        mode: 'value',
      },
      {
        ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
        title: 'Fastest population growth',
        mode: 'growth',
        lag: 10,
      },
      {
        ref: { datasetId: 'ro-population-nuts3', indicatorId: 'population' },
        title: 'Fastest population decline',
        mode: 'decline',
        lag: 10,
      },
    ],
    coverageLabels: { lau: 'municipalities (UAT)' },
  },
};
