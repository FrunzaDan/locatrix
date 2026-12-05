import { IndicatorRef } from '../interfaces/catalog';
import { GeoLevel } from '../interfaces/geography';
import { IconName } from './icons.constants';

/**
 * Per-deployment content about the default country that the catalog does not publish (yet): plural level names,
 * the dashboard's featured indicators and the correlation tab's example questions. Set in `environments/`, never in
 * components. Level ids, their order and
 * their singular names always come from the catalog (`CountryInfo.levels`).
 */
export interface CountryContent {
  /**
   * Level id → plural display name ("Counties"), for counts and table labels. A level without one is shown with its
   * catalog name.
   */
  readonly levelPlurals: Readonly<Partial<Record<GeoLevel, string>>>;
  /**
   * BCP 47 locale whose order sorts the country's place names ("ro" puts "Ș" after "S"). Absent: the default order.
   */
  readonly collation?: string;
  /** Featured indicators on the dashboard; a tile whose dataset is not in the catalog is not shown. */
  readonly dashboard: DashboardContent;
  /**
   * Example questions offered on the correlation tabs (2D, or 3D for those with a third indicator). Each is only a starting view (two published indicators, their
   * periods and a level); one whose indicator, period or level is not in the catalog is not shown. A loader, so the
   * texts (about 55 kB) are a chunk of their own that only the correlation tabs load, not part of every page's
   * initial bundle (wave 14, agent Z).
   */
  readonly correlationTemplates: () => Promise<readonly CorrelationTemplate[]>;
  /**
   * Published population indicators the correlation chart may size its dots by, in order of preference; the first
   * whose dataset has the level shown is used. Absent or none published: the option is not offered.
   */
  readonly populationIndicators?: readonly IndicatorRef[];
  /**
   * Published area indicators (km²) a "per km²" view divides by (ADR-0030 amendment), in order of preference; the
   * first whose dataset has the level shown is used. Absent or none published: the view is not offered.
   */
  readonly areaIndicators?: readonly IndicatorRef[];
}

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

/** Themes of the correlation examples, in the order the filter shows them. */
export const CORRELATION_THEMES = [
  'people',
  'health',
  'education',
  'economy',
  'public-money',
  'housing-environment',
  'safety-justice',
  'civic',
  'two-sources',
] as const;
export type CorrelationTheme = (typeof CORRELATION_THEMES)[number];

export interface CorrelationTemplateAxis {
  readonly ref: IndicatorRef;
  readonly period: string;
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
