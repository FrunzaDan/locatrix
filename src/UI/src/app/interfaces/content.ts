/**
 * The app's view of src/API/LocatrixApi/Locatrix.Domain/Content/ContentModels.cs (ADR-0063): a country's content as
 * published data. `content/<CC>.json` holds the dashboard (the country's headline indicators, ADR-0065) and the words of
 * the levels; `content/<CC>.examples.<language>.json` the example questions of Analytics in one language, texts as plain
 * strings (ADR-0065). Every id was checked by the build against the catalog it published with. Checked against the
 * artifact JSON Schemas in `contract.ts` (ADR-0033).
 */
import type { GeoLevel } from './geography';

/** Themes of the correlation examples, in the order the gallery's filter shows them (the build checks each one). */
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
  // Wave 19: pointed questions about money, need and fairness; the texts ask and point, results come from the data.
  'hard-questions',
] as const;
export type CorrelationTheme = (typeof CORRELATION_THEMES)[number];

/** A text per language code (`en` always, then the catalog's other languages): `{ "en": "Counties", "ro": "Județe" }`. */
export type ContentText = Readonly<Record<string, string>>;

export interface CountryContentArtifact {
  readonly schemaVersion: number;
  /** `yyyyMMdd-<8 hex>`; unchanged content keeps its version. */
  readonly version: string;
  readonly countryCode: string;
  /** BCP 47 locale whose order sorts the country's place names; absent: the default order. */
  readonly collation?: string;
  /** Level id → its plural ("Counties"); a level without one uses the catalog's plural. */
  readonly levelPlurals: Readonly<Partial<Record<GeoLevel, ContentText>>>;
  /** Level id → how the dashboard's coverage line counts the level's places ("municipalities (UAT)"). */
  readonly coverageLabels?: Readonly<Partial<Record<GeoLevel, ContentText>>>;
  readonly kpis: readonly ContentKpi[];
  readonly rankings: readonly ContentRanking[];
  /**
   * Language code → path of the example questions in that language (`content/<CC>.examples.<language>.json`,
   * ADR-0065), English always; absent when none is published.
   */
  readonly examples?: Readonly<Record<string, string>>;
  /**
   * The country's key events, oldest first (ADR-0093): every time chart marks the period that holds one. Optional
   * (ADR-0070): absent means none.
   */
  readonly events?: readonly ContentEvent[];
  /** What the app's written views are filled with in this country (ADR-0104); a view that is absent is not shown. */
  readonly views?: readonly ContentView[];
}

/** Which published figures a written view uses in a country, and the words only the country can give; never a value. */
export interface ContentView {
  readonly id: string;
  readonly figures: readonly ContentFigure[];
  readonly texts?: Readonly<Record<string, ContentText>>;
}

export interface ContentFigure {
  readonly id: string;
  /** The published indicators it is made of, in order; empty for a figure made of the points of its `layers`. */
  readonly refs: readonly ContentIndicator[];
  /** What it is called here; absent: the indicator's own name. */
  readonly label?: ContentText;
  readonly icon?: string;
  /** The question or part of the view it belongs to. */
  readonly group?: string;
  /** How it is compared, with `number` (a condition of Find). */
  readonly op?: string;
  readonly number?: number;
  /** What it covers (ages, years); `from` without `to`: and over. */
  readonly from?: number;
  readonly to?: number;
  /** The map layers (overlay ids) that show where the things it counts are. */
  readonly layers?: readonly string[];
  /** Layers made from a timetable, which have no overlay id (`trains`, `transit`; ADR-0117). */
  readonly scheduled?: readonly string[];
  /** Ids of the live layers it names. */
  readonly live?: readonly string[];
  /** The places its chart opens with (geography ids, at most six, ADR-0145); absent: the country. */
  readonly places?: readonly string[];
  /** The other places of their level are drawn grey behind them. */
  readonly others?: boolean;
  /** Its other words by key (`zero`, `none`, `note`). */
  readonly texts?: Readonly<Record<string, ContentText>>;
}

/** A key event of the country's history (joining an alliance, a union): a date with its official source, never a value. */
export interface ContentEvent {
  readonly id: string;
  /** The day it took effect, `yyyy-MM-dd`. */
  readonly date: string;
  /** What happened, short ("Joined NATO"). */
  readonly label: ContentText;
  /** A Material Symbols name; one the app does not know shows its generic event icon. */
  readonly icon: string;
  /** Who states the date ("NATO"). */
  readonly sourceName: string;
  /** The official page that states the date. */
  readonly sourceUrl: string;
}

/** One language's example questions: every text is in `language`. */
export interface ContentExamplesArtifact {
  readonly schemaVersion: number;
  readonly version: string;
  readonly countryCode: string;
  readonly language: string;
  readonly correlations: readonly CorrelationExample[];
  readonly groups: readonly GroupsExample[];
  /**
   * The Gaps tab's examples (wave 21): an additive optional member of contract v4 (ADR-0070); absent means none (data
   * built before it, or a country without them).
   */
  readonly gaps?: readonly GapsExample[];
  /** The Neighbours, Stand-outs and Relations tabs' examples (ADR-0145), optional as `gaps` is. */
  readonly clusters?: readonly ClustersExample[];
  readonly standouts?: readonly StandoutsExample[];
  readonly relations?: readonly RelationsExample[];
  /** The Distance tab's examples (ADR-0146), optional as `gaps` is. */
  readonly distances?: readonly DistancesExample[];
}

export interface ContentIndicator {
  readonly datasetId: string;
  readonly indicatorId: string;
}

export interface ContentAxis {
  readonly ref: ContentIndicator;
  readonly period: string;
  /** The axis is computed from this indicator (A) and a second one (B) in the browser (ADR-0092). */
  readonly combine?: AxisCombine;
}

/** `minus`: A − B; `over`: A ÷ B; `share`: A ÷ B × 100 (ADR-0092). */
export interface AxisCombine {
  readonly op: 'minus' | 'over' | 'share';
  readonly with: ContentIndicator;
  /** B's period; absent: the axis's own period. */
  readonly period?: string;
}

export interface ContentKpi {
  readonly ref: ContentIndicator;
  readonly label: ContentText;
  /** A Material Symbols name; one the app does not know shows its generic chart icon. */
  readonly icon: string;
  readonly lag: number;
}

export interface ContentRanking {
  readonly ref: ContentIndicator;
  readonly title: ContentText;
  readonly mode: 'value' | 'growth' | 'decline';
  readonly lag?: number;
}

export interface CorrelationExample {
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly x: ContentAxis;
  readonly y: ContentAxis;
  readonly level: GeoLevel;
  readonly lookFor: string;
  /** What it is about, for the gallery's filter; absent: "Other". */
  readonly theme?: CorrelationTheme;
  readonly z?: ContentAxis;
  readonly yFrom?: string;
  /** X shows the % change from this earlier period (ADR-0030). */
  readonly xFrom?: string;
  readonly line?: 'identity';
  readonly caveats?: readonly string[];
}

export interface GroupsExample {
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly indicator: ContentAxis;
  readonly level: GeoLevel;
  /** `indicator`: by the categorical indicator of `byIndicator`. */
  readonly by: 'region' | 'size' | 'urban' | 'indicator';
  readonly lookFor: string;
  readonly byIndicator?: ContentAxis;
  readonly perInhabitant?: boolean;
  readonly within?: boolean;
  readonly caveats?: readonly string[];
}

/** The measures a Gaps example may draw over time (`gapmeasure`). */
export type GapsMeasure = 'gini' | 'cv' | 'ratio' | 'gap' | 'sd';

/** How a Gaps example shows the change to the latest period (`gapchange`). */
export type GapsChange = 'diff' | 'pct';

/**
 * A ready-made view of the Gaps tab (wave 21, ADR-0070): one ranked indicator at a level, every period; a member left
 * out keeps the tab's default.
 */
export interface GapsExample {
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly indicator: ContentIndicator;
  readonly level: GeoLevel;
  readonly lookFor: string;
  /** What it is about (the correlation examples' themes); absent: "Other". */
  readonly theme?: CorrelationTheme;
  readonly measure?: GapsMeasure;
  /** The Lorenz curve's period; absent: the latest. */
  readonly period?: string;
  /** Opens with "Did the places behind catch up?" open. */
  readonly catchUp?: boolean;
  /** The catching-up start; absent: the earliest. */
  readonly from?: string;
  readonly change?: GapsChange;
  readonly caveats?: readonly string[];
}

/** What the examples of the Neighbours, Stand-outs and Relations tabs have in common (ADR-0145). */
export interface TabExample {
  readonly id: string;
  readonly title: string;
  readonly question: string;
  readonly indicator: ContentIndicator;
  readonly level: GeoLevel;
  readonly lookFor: string;
  /** What it is about (the correlation examples' themes); absent: "Other". */
  readonly theme?: CorrelationTheme;
  readonly caveats?: readonly string[];
}

/** A ready-made view of the Neighbours tab: are neighbouring places alike on one indicator? */
export interface ClustersExample extends TabExample {
  /** Absent: the latest. */
  readonly period?: string;
}

/** A ready-made view of the Stand-outs tab: always the latest period, never a place. */
export interface StandoutsExample extends TabExample {
  /** The side it opens on; absent: both. */
  readonly direction?: 'above' | 'below';
}

/** A ready-made view of the Relations tab, always at the latest periods. */
export interface RelationsExample extends TabExample {
  /** `with`: one indicator against every other; `explain`: a main one against `others` at once. */
  readonly mode: 'with' | 'explain';
  readonly others?: readonly ContentIndicator[];
  /** The catalog categories the list keeps (`with` only); absent: all. */
  readonly categories?: readonly string[];
}

/** A ready-made view of the Distance tab (ADR-0146): one indicator by distance from the nearest large city. */
export interface DistancesExample extends Omit<TabExample, 'level'> {
  /** The later period; absent: the latest. */
  readonly period?: string;
  /** The earlier period drawn beside it. */
  readonly from?: string;
  /** Each place's % change between the two periods instead of the values; absent: the values. */
  readonly show?: 'values' | 'change';
}
