import { IndicatorRef } from '../../interfaces/catalog';
import type { CorrelationTheme, GapsChange, GapsMeasure } from '../../interfaces/content';
import { GeoLevel } from '../../interfaces/geography';
import { IconName } from './icons.constants';

/**
 * The shapes the pages read the country's content in (ADR-0063): one language's texts, the published ids. The content
 * itself is published data (`content/<CC>.json` and its examples file), read by `core/stores/content-store.service.ts`;
 * nothing in the app names a dataset, an indicator or a level. Level ids, their order and their singular names come
 * from the catalog (`CountryInfo.levels`).
 */

/**
 * A ready-made correlation: picking it sets both axes, their periods and the level, exactly like a shared link. The
 * texts ask a question and say what to look at; they never state a result or a number (values come from the data).
 */
export interface CorrelationTemplate {
  /** Stable kebab-case id (used for keys and test names, never shown). */
  readonly id: string;
  /** Short title of the card ("Same pupils, four years later"). */
  readonly title: string;
  /** The question the scatter answers, one sentence. */
  readonly question: string;
  readonly x: CorrelationTemplateAxis;
  readonly y: CorrelationTemplateAxis;
  /**
   * Third indicator, for the 3D tab (ADR-0028): usually the factor that might explain, or hide, the X–Y association.
   * A template without it is offered on the 2D tab.
   */
  readonly z?: CorrelationTemplateAxis;
  /**
   * Y shows the % change from this earlier period to its own (ADR-0030): the template opens with `yfrom=` set.
   * The period must be one of Y's dataset.
   */
  readonly yFrom?: string;
  /** X shows the % change from this earlier period to its own (ADR-0030): the template opens with `xfrom=` set. */
  readonly xFrom?: string;
  /**
   * `'identity'`: "same thing, two sources" (Research 07). X and Y count the same thing from two sources, so the chart
   * draws the 45° line y = x instead of the trend line and the reading is about agreement (places above and below
   * the line, both periods), not about r. Absent: the trend line.
   */
  readonly line?: 'identity';
  /** Level whose places are correlated (a catalog level with boundaries that both datasets publish). */
  readonly level: GeoLevel;
  /** What to look for in the chart: patterns, outliers, what would support or contradict the idea. */
  readonly lookFor: string;
  /** Caveats specific to this pair (the panel adds the general ones). */
  readonly caveats?: readonly string[];
  /** What the example is about, for grouping and filtering the examples (analytics wave); absent: "Other". */
  readonly theme?: CorrelationTheme;
}

/**
 * A ready-made view of the Groups tab (wave 19, agent G): one indicator at a period and level, split by a grouping.
 * Ask and point (ADR-0048 amendment 2026-12-06): the title may be pointed, the texts never state a result or a number.
 */
export interface GroupsTemplate {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  readonly title: string;
  readonly question: string;
  /** The indicator split into groups, and its period. */
  readonly indicator: CorrelationTemplateAxis;
  readonly level: GeoLevel;
  /** `region`, `size`, `urban`, or a categorical indicator (the mayor's party) at its period. */
  readonly by: 'region' | 'size' | 'urban' | CorrelationTemplateAxis;
  /** The values divided by the population (computed in the browser, ADR-0030). */
  readonly perInhabitant?: boolean;
  /** Opens with "Compare within the same size band" on. */
  readonly within?: boolean;
  readonly lookFor: string;
  readonly caveats?: readonly string[];
}

/**
 * A ready-made view of the Gaps tab (wave 21, ADR-0070): one ranked indicator at a level, every period, and optionally
 * "Did the places behind catch up?". A member left out keeps the tab's default. Ask and point: the texts never state a
 * result or a number.
 */
export interface GapsTemplate {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly indicator: IndicatorRef;
  readonly level: GeoLevel;
  readonly lookFor: string;
  /** What it is about (the correlation examples' themes); absent: "Other". */
  readonly theme?: CorrelationTheme;
  /** The measure drawn over time. */
  readonly measure?: GapsMeasure;
  /** The Lorenz curve's period. */
  readonly period?: string;
  /** Opens with the catching-up scatter open. */
  readonly catchUp?: boolean;
  /** The catching-up start period. */
  readonly from?: string;
  /** The change to the latest period as a difference or a % change. */
  readonly change?: GapsChange;
  readonly caveats?: readonly string[];
}

/** What the ready-made views of the Neighbours, Stand-outs and Relations tabs have in common (ADR-0145). Ask and point. */
interface TabTemplate {
  /** Stable kebab-case id (keys and test names, never shown). */
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly indicator: IndicatorRef;
  readonly level: GeoLevel;
  readonly lookFor: string;
  /** What it is about (the correlation examples' themes); absent: "Other". */
  readonly theme?: CorrelationTheme;
  readonly caveats?: readonly string[];
}

/** A ready-made view of the Neighbours tab; without a period the latest is shown. */
export interface ClustersTemplate extends TabTemplate {
  readonly period?: string;
}

/** A ready-made view of the Stand-outs tab: the latest period, no place singled out. */
export interface StandoutsTemplate extends TabTemplate {
  readonly direction?: 'above' | 'below';
}

/** A ready-made view of the Distance tab (ADR-0146), at the level the distances have. */
export interface DistancesTemplate extends Omit<TabTemplate, 'level'> {
  readonly period?: string;
  readonly from?: string;
  readonly show?: 'values' | 'change';
}

/** A ready-made view of the Relations tab: one indicator against every other, or a main one against `others`. */
export interface RelationsTemplate extends TabTemplate {
  readonly mode: 'with' | 'explain';
  readonly others?: readonly IndicatorRef[];
  readonly categories?: readonly string[];
}

// The themes of the correlation examples are part of the published contract (the build checks each example's theme).
export { CORRELATION_THEMES } from '../../interfaces/content';
export type { CorrelationTheme } from '../../interfaces/content';

export interface CorrelationTemplateAxis {
  readonly ref: IndicatorRef;
  readonly period: string;
  /**
   * The axis is computed from this indicator (A) and a second one (B) in the browser (ADR-0092): the template opens with
   * `xop=`, `xwith=` and `xwithperiod=` (or `y…`, `z…`) set. Correlation templates only.
   */
  readonly combine?: CorrelationTemplateCombine;
}

/** A computed axis of a template (ADR-0092): `minus` A − B, `over` A ÷ B, `share` A ÷ B × 100. */
export interface CorrelationTemplateCombine {
  readonly op: 'minus' | 'over' | 'share';
  readonly with: IndicatorRef;
  /** B's period; absent: the axis's own period. */
  readonly period?: string;
}

/**
 * Editorial configuration: which published indicators the dashboard features. All numbers are computed from
 * published observations; rankings are over the coarsest level with boundaries in the catalog.
 */
/**
 * A key event of the country (ADR-0093) in the page's language, as every time chart marks it: a dotted line with its
 * icon at the period that holds its date, named in the tooltip and in the key under the chart with its source.
 */
export interface KeyEvent {
  readonly id: string;
  /** The day it took effect, `yyyy-MM-dd`. */
  readonly date: string;
  readonly label: string;
  readonly icon: IconName;
  readonly sourceName: string;
  readonly sourceUrl: string;
}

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
