import { IndicatorRef } from '../interfaces/catalog';
import { GeoLevel } from '../interfaces/geography';
import { IconName } from './icons.constants';

/**
 * Per-deployment content about the default country that the catalog does not publish (yet): plural level names
 * and the dashboard's featured indicators. Set in `environments/`, never in components. Level ids, their order and
 * their singular names always come from the catalog (`CountryInfo.levels`).
 */
export interface CountryContent {
  /**
   * Level id → plural display name ("Counties"), for counts and table labels. A level without one is shown with its
   * catalog name.
   */
  readonly levelPlurals: Readonly<Partial<Record<GeoLevel, string>>>;
  /** Featured indicators on the dashboard; a tile whose dataset is not in the catalog is not shown. */
  readonly dashboard: DashboardContent;
}

/**
 * Editorial configuration: which published indicators the dashboard features. All numbers are computed from
 * published observations; rankings are over the coarsest level with boundaries in the catalog.
 */
export interface DashboardContent {
  readonly kpis: readonly KpiSpec[];
  readonly rankings: readonly RankingSpec[];
  /**
   * How the coverage line counts a level's places ("municipalities (UAT)"), when it should differ from the plural
   * used elsewhere; the plural in lower case otherwise.
   */
  readonly coverageLabels?: Readonly<Partial<Record<GeoLevel, string>>>;
}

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
