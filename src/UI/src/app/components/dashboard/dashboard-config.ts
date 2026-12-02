import { IndicatorRef } from '../../interfaces/catalog';
import { IconName } from '../../constants/icons.constants';

/**
 * Featured indicators on the dashboard. This is editorial configuration: a tile whose dataset is not in the
 * catalog is simply not shown. All numbers are computed from published observations.
 */
export interface KpiSpec {
  readonly ref: IndicatorRef;
  readonly label: string;
  readonly icon: IconName;
  /** Compare with the value this many periods earlier. */
  readonly lag: number;
}

export interface RankingSpec {
  readonly ref: IndicatorRef;
  readonly title: string;
  readonly mode: 'value' | 'growth' | 'decline';
  /** For growth/decline: number of periods between the compared values. */
  readonly lag?: number;
}

export const DASHBOARD_KPIS: readonly KpiSpec[] = [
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
];

export const DASHBOARD_RANKINGS: readonly RankingSpec[] = [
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
];
