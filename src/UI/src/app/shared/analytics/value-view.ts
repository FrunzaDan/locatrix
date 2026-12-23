import {
  Aggregation,
  DatasetInfo,
  IndicatorDefinition,
  IndicatorRef,
} from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { ValueFlag, valueFlag } from './flags';
import { isModelled } from '../../core/data/indicator-kind';
import { formatPeriod } from '../../core/i18n/format';
import { isCategorical } from '../indicators/indicator-traits';
import { ObservationIndex } from './observation-index';
import { ChangeBreak } from './series-breaks';
import { changeNeeds, changeOption, changeValues } from './value-view-change';
import { differenceNeeds, differenceOption, differenceValues } from './value-view-difference';
import {
  perAreaOption,
  perCapitaNeeds,
  perCapitaOption,
  perCapitaValues,
} from './value-view-per-capita';

/**
 * Which values a map shows (wave 11, ADR-0030 and its amendment): the values as published, or values Clar computes
 * in the browser from published ones with one fixed formula, always marked "(computed)". Explore and God's Eye read
 * the main indicator's values only through {@link viewValues}, so each kind is one branch in its own file:
 * `value-view-change.ts` (% change since a period) and `value-view-per-capita.ts` (per inhabitant, per km²).
 */
export type ValueView =
  | { readonly kind: 'published' }
  /** % change from `from` to the period shown. */
  | { readonly kind: 'change'; readonly from: string }
  /** value(b) − value(a) in the indicator's unit (percentage points for a percentage), from `from` to the period shown. */
  | { readonly kind: 'difference'; readonly from: string }
  /** Divided by the population indicator `population` (the level's first by default). */
  | { readonly kind: 'perCapita'; readonly population: IndicatorRef }
  /** Divided by the place's area in km². */
  | { readonly kind: 'perArea' };

export type ValueViewKind = ValueView['kind'];

export const PUBLISHED: ValueView = { kind: 'published' };

/** The indicator and period a page maps, at one level. */
export interface ViewSubject {
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  readonly level: GeoLevel;
  readonly period: string;
}

/** What a branch may look at to say whether it can be offered, and with which choices. */
export interface ViewContext {
  readonly subject: ViewSubject;
  /** The indicator's periods at the level, latest first (the period select's list). */
  readonly periods: readonly string[];
  /** Every dataset in the catalog. */
  readonly datasets: readonly DatasetInfo[];
}

/**
 * A dataset and the periods a view needs loaded besides the main index (`null`: all of it); the page loads it through
 * `ObservationStore.periods()` together with the main dataset, and passes it in `ViewInputs.extra` by dataset id.
 */
export interface ViewNeed {
  readonly datasetId: string;
  readonly periods: readonly string[] | null;
}

/** What the page has loaded for one level. */
export interface ViewInputs extends ViewSubject {
  readonly countryCode: string;
  /** The places to compute (the level's places shown). */
  readonly placeIds: ReadonlySet<string>;
  /** The main dataset's index, holding `period`. */
  readonly index: ObservationIndex;
  /** The indexes the view asked for with {@link viewNeeds}, by dataset id. */
  readonly extra: ReadonlyMap<string, ObservationIndex>;
  /**
   * The context the inputs were built for: a view that needs the catalog again while
   * computing (which area indicator, a dataset's title and flags) reads it here. Required, so no caller can leave a
   * branch without it (a branch without its context would fall back to the published values silently).
   */
  readonly context: ViewContext;
}

/** An input column of a computed view's CSV (English header; both ends of a change, the population, the area…). */
export interface CsvInputColumn {
  readonly header: string;
  value(placeId: string): number | string | null;
}

/** The values a page shows for one view, and everything it says about them. */
export interface ViewedValues {
  readonly view: ValueView;
  /**
   * Why the asked-for view cannot be shown here, in words; the values are then the published ones (the page says so
   * in a notice). Null when the view is shown.
   */
  readonly unavailable: string | null;
  /** Whether the values are computed by Clar (ADR-0030): "(computed)" in every label, table, tooltip and CSV. */
  readonly computed: boolean;
  value(placeId: string): number | undefined;
  /** The value's flag in words: the source's, or for a computed value its inputs' with their periods. */
  flag(placeId: string): ValueFlag | null;
  /**
   * A computed value's published inputs in words, added after it in the map tooltip and the place details ("computed
   * from 1,000 people in 2020 and 1,123 people in 2024"); absent or null for a published value.
   */
  describe?(placeId: string): string | null;
  /** The values of `placeIds`, what the map colours. */
  values(): ReadonlyMap<string, number>;
  /** The country's value, computed the same way: the colour reference (ADR-0015). */
  readonly countryValue: number | undefined;
  /** Added to the legend title and the table header, e.g. "% change 2020–2024 (computed)"; null when published. */
  readonly label: string | null;
  readonly unit: string;
  readonly decimals: number;
  /**
   * How the colour scale picks its reference (`indicatorScale`, ADR-0015): `'none'` compares with `countryValue`, as a
   * rate; `'sum'` with the places' mean. Computed views (ratios, changes) return `'none'`.
   */
  readonly aggregation: Aggregation;
  /** Input columns of the CSV. */
  readonly csvColumns: readonly CsvInputColumn[];
  /** CSV note rows, reading, PNG footer: the formula, the inputs and the places left out. */
  readonly notes: readonly string[];
  /**
   * One line the page shows next to the values when the view divides by another input than the one chosen (Explore's
   * drill-down: the municipalities' own population in place of a county one, ADR-0057); absent or null otherwise.
   */
  readonly notice?: string | null;
  /**
   * A change or difference that crosses a break in the series (ADR-0106), for every place (`unavailable` then says the
   * same) or for some, which have no value; absent or null when none does.
   */
  readonly broken?: BrokenView | null;
}

/** Why changes are left out, in words, and the same view from the nearest start after the break (null: none yet). */
export interface BrokenView {
  readonly text: string;
  readonly view: ValueView | null;
}

/** A choice inside a view option (a "since" period, a population indicator). */
export interface ViewChoice {
  readonly value: string;
  readonly label: string;
}

/** A kind the value-view control offers for the indicator shown. */
export interface ViewOption {
  readonly kind: ValueViewKind;
  readonly label: string;
  /** A second select shown while this kind is chosen ("Since", "Population"), and its choices. */
  readonly choiceLabel?: string;
  readonly choices?: readonly ViewChoice[];
  /** The view this option selects when picked (its first choice). */
  readonly view: ValueView;
}

/** The value of the second select of a view (`from` of a change, the population key of per-capita), if it has one. */
export function viewChoice(view: ValueView): string | null {
  switch (view.kind) {
    case 'change':
    case 'difference':
      return view.from;
    case 'perCapita':
      return `${view.population.datasetId}/${view.population.indicatorId}`;
    default:
      return null;
  }
}

/** Whether two views are the same. */
export function sameView(a: ValueView, b: ValueView): boolean {
  return a.kind === b.kind && viewChoice(a) === viewChoice(b);
}

/**
 * The kinds the control offers for the indicator shown: "As published" always, then each branch that can compute it
 * here (a branch not built yet offers nothing).
 */
export function viewOptions(context: ViewContext | null): readonly ViewOption[] {
  const published: ViewOption = {
    kind: 'published',
    label: $localize`:Option of the values select, the values as the source publishes them@@values.control.published:As published`,
    view: PUBLISHED,
  };
  // A categorical indicator's values are codes (ADR-0048): no computed view of them.
  if (!context || isCategorical(context.subject.indicator)) {
    return [published];
  }
  return [
    published,
    // No % change for a modelled indicator: model output is not a measured trend (ADR-0041); the difference is offered.
    ...[
      isModelled(context.subject.indicator) ? null : changeOption(context),
      differenceOption(context),
      perCapitaOption(context),
      perAreaOption(context),
    ].filter((o): o is ViewOption => !!o),
  ];
}

/** The other datasets and periods `view` needs loaded at the subject's level (none for the published values). */
export function viewNeeds(view: ValueView, context: ViewContext): readonly ViewNeed[] {
  switch (view.kind) {
    case 'published':
      return [];
    case 'change':
      return changeNeeds(view, context);
    case 'difference':
      return differenceNeeds(view, context);
    case 'perCapita':
    case 'perArea':
      return perCapitaNeeds(view, context);
  }
}

/** The needs of several levels joined: one entry per dataset, its periods merged (`null`, all, wins). */
export function joinNeeds(...lists: (readonly ViewNeed[])[]): readonly ViewNeed[] {
  const joined = new Map<string, readonly string[] | null>();
  for (const need of lists.flat()) {
    const before = joined.get(need.datasetId);
    joined.set(
      need.datasetId,
      before === null || need.periods === null
        ? null
        : [...new Set([...(before ?? []), ...need.periods])].sort(),
    );
  }
  return [...joined].map(([datasetId, periods]) => ({ datasetId, periods }));
}

/** Whether two need lists ask for the same (a `computed` equality, so the needs never reload for nothing). */
export function sameNeeds(a: readonly ViewNeed[], b: readonly ViewNeed[]): boolean {
  return (
    a.length === b.length &&
    a.every((n, i) => n.datasetId === b[i].datasetId && n.periods?.join() === b[i].periods?.join())
  );
}

/**
 * The values of `view`: the published ones, or a branch's computed ones. A branch that cannot compute the view here
 * (not built yet, an input missing) gives the published values with `unavailable` set.
 */
export function viewValues(view: ValueView, inputs: ViewInputs): ViewedValues {
  if (view.kind === 'published') {
    return publishedValues(inputs);
  }
  const viewed =
    view.kind === 'change'
      ? changeValues(view, inputs)
      : view.kind === 'difference'
        ? differenceValues(view, inputs)
        : perCapitaValues(view, inputs);
  if (viewed !== null && typeof viewed === 'object' && 'start' in viewed) {
    return acrossBreak(view, viewed, inputs);
  }
  return typeof viewed === 'string' || viewed === null
    ? {
        ...publishedValues(inputs),
        unavailable:
          viewed ??
          $localize`:Why a values option cannot be shown, while it is not part of the app yet@@values.control.notBuilt:This view is not available yet.`,
      }
    : viewed;
}

/** The published values, when every change the view asks for crosses a break in the series. */
function acrossBreak(view: ValueView, why: ChangeBreak, inputs: ViewInputs): ViewedValues {
  const to = formatPeriod(inputs.period);
  const text = $localize`:Why a map of changes over time shows published values instead; why is one or more sentences, to a period, e.g. 2025@@seriesBreaks.change.published:${why.text}:why: The values of ${to}:to: are shown as published.`;
  const from = why.start;
  return {
    ...publishedValues(inputs),
    unavailable: text,
    // A downloaded table or image has nothing else to say that the change was asked for.
    notes: [text],
    broken: {
      text,
      view:
        from !== null && (view.kind === 'change' || view.kind === 'difference')
          ? { kind: view.kind, from }
          : null,
    },
  };
}

/** The values as published: exactly what the pages read from the index before the views existed. */
export function publishedValues(inputs: ViewInputs): ViewedValues {
  const { index, indicator, dataset, period, placeIds, countryCode } = inputs;
  const held = index.datasetId === dataset.id && index.holds(period);
  const values = held ? index.valuesAt(indicator.id, period, placeIds) : new Map<string, number>();
  return {
    view: PUBLISHED,
    unavailable: null,
    computed: false,
    value: (id) => (held ? index.value(indicator.id, id, period) : undefined),
    flag: (id) => (held ? valueFlag(dataset, index.flag(indicator.id, id, period)) : null),
    values: () => values,
    countryValue:
      index.datasetId === dataset.id ? index.value(indicator.id, countryCode, period) : undefined,
    label: null,
    unit: indicator.unit,
    decimals: indicator.decimals,
    aggregation: indicator.aggregation,
    csvColumns: [],
    notes: [],
  };
}
