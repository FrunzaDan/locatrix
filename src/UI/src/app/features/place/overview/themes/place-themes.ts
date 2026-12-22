import { CorrelationTemplate } from '../../../../core/config/country-content.constants';
import { indicatorKey } from '../../../../interfaces/catalog';
import { GeoLevel } from '../../../../interfaces/geography';
import { KnowledgeConcept } from '../../../../interfaces/knowledge';
import { isModelled } from '../../../../core/data/indicator-kind';
import { valueFlag } from '../../../../shared/analytics/flags';
import { periodYear } from '../../../../shared/colour/color-scale';
import { isRanked, offeredInPickers } from '../../../../shared/indicators/indicator-traits';
import { RowView } from '../../place-dataset.component';
import { PlacePoint } from '../../place-file';
import { SectionView } from '../../place-page.views';

/**
 * "Understand this place" (ADR-0100): a theme's chain of concepts answered with rows the page already shows on its
 * category tabs. Only choices are made here (which row answers a step, which earlier value it is set against, which
 * written question is named), each by a rule below; every number is a published one.
 */

/** The page's rows by `dataset/indicator`: the place's own, and those of the places it lies in. */
export interface ThemeRows {
  readonly own: ReadonlyMap<string, RowView>;
  readonly above: ReadonlyMap<string, RowView>;
}

export function themeRows(sections: readonly SectionView[]): ThemeRows {
  const own = new Map<string, RowView>();
  const above = new Map<string, RowView>();
  for (const s of sections) {
    for (const d of [...s.datasets, ...s.children.flatMap((c) => c.datasets)]) {
      for (const view of d.rows) {
        const rows = view.from ? above : own;
        rows.set(`${view.row.dataset.id}/${view.row.indicator.id}`, view);
      }
    }
  }
  return { own, above };
}

/**
 * The row that answers a concept for the place: its first leading indicator with a value of the place's own; else the
 * first one with a value of a place it lies in (the page names that place); else any other own indicator of the
 * concept that is not a part of another. A modelled, sensitive or categorical value and a coverage gap never answer
 * (ADR-0041, ADR-0048, ADR-0027). Null: the step says there is no value.
 */
export function answerOf(concept: KnowledgeConcept, rows: ThemeRows): RowView | null {
  const first = (keys: readonly string[], from: ReadonlyMap<string, RowView>) =>
    keys.map((k) => from.get(k)).find((v): v is RowView => !!v && answers(v)) ?? null;
  return (
    first(concept.lead, rows.own) ??
    first(concept.lead, rows.above) ??
    first(
      concept.indicators.filter((k) => !rows.own.get(k)?.row.indicator.partOf),
      rows.own,
    )
  );
}

function answers(view: RowView): boolean {
  const { dataset, indicator } = view.row;
  return (
    !!view.latest &&
    !view.flag?.coverageGap &&
    isRanked(indicator) &&
    !isModelled(indicator) &&
    offeredInPickers({ dataset, indicator })
  );
}

/** How many years back "since then" looks at most, and how few make a change worth saying. */
export const SINCE_YEARS = 10;
export const SINCE_MIN_YEARS = 3;

/** An earlier published value the latest is set against; `same` when both read the same as the page writes them. */
export interface Since {
  readonly from: PlacePoint;
  readonly direction: 'higher' | 'lower' | 'same';
}

/**
 * The oldest published value at most {@link SINCE_YEARS} years before the latest and at least {@link SINCE_MIN_YEARS},
 * after the last break in the series, without a flag. Null when there is none or the latest value is flagged itself.
 */
export function sinceOf(view: RowView): Since | null {
  const { series, dataset } = view.row;
  const last = series.at(-1);
  const year = periodYear(last?.period);
  if (!last || year === undefined || last.period !== view.latest?.period) {
    return null;
  }
  const lastFlag = valueFlag(dataset, last.flag);
  if (lastFlag && !lastFlag.seriesBreak) {
    return null;
  }
  let since: PlacePoint | null = null;
  for (let i = series.length - 1; i > 0; i--) {
    // A break falls between a value that carries its flag and the one before.
    if (valueFlag(dataset, series[i].flag)?.seriesBreak) {
      break;
    }
    const point = series[i - 1];
    const span = year - (periodYear(point.period) ?? year);
    if (span > SINCE_YEARS) {
      break;
    }
    const flag = valueFlag(dataset, point.flag);
    if (span >= SINCE_MIN_YEARS && (!flag || flag.seriesBreak) && samePart(point, last)) {
      since = point;
    }
  }
  if (!since) {
    return null;
  }
  const { decimals } = view.row.indicator;
  const direction =
    last.value.toFixed(decimals) === since.value.toFixed(decimals)
      ? 'same'
      : last.value > since.value
        ? 'higher'
        : 'lower';
  return { from: since, direction };
}

/** Months and quarters are compared with the same month or quarter, never with another season. */
function samePart(a: PlacePoint, b: PlacePoint): boolean {
  return a.period.slice(4) === b.period.slice(4);
}

/** A question someone wrote about a step's concept, with the other figure it names as the place has it. */
export interface StepQuestion {
  readonly template: CorrelationTemplate;
  readonly other: RowView;
}

/**
 * The first written question (the correlation examples, ADR-0063) that sets a figure of the concept beside one of
 * another concept the place has a value of: one inside the theme before one outside it, each question once in a theme
 * (`used`). Only plain pairs at the page's level: a third axis, a change or a computed axis needs its own words, and a
 * sensitive figure is never put beside a place's others here (ADR-0048).
 */
export function questionOf(
  concept: KnowledgeConcept,
  rows: ThemeRows,
  about: {
    readonly level: GeoLevel;
    readonly templates: readonly CorrelationTemplate[];
    readonly themeConcepts: ReadonlySet<string>;
    readonly conceptOf: (key: string) => string | undefined;
    readonly used: ReadonlySet<string>;
  },
): StepQuestion | null {
  const found = about.templates.flatMap((template) => {
    if (template.level !== about.level || about.used.has(template.id) || !isPlainPair(template)) {
      return [];
    }
    const [x, y] = [indicatorKey(template.x.ref), indicatorKey(template.y.ref)];
    const otherKey =
      about.conceptOf(x) === concept.id ? y : about.conceptOf(y) === concept.id ? x : null;
    const other = otherKey ? rows.own.get(otherKey) : undefined;
    const otherConcept = otherKey ? about.conceptOf(otherKey) : undefined;
    return other && answers(other) && otherConcept && otherConcept !== concept.id
      ? [{ template, other, inside: about.themeConcepts.has(otherConcept) }]
      : [];
  });
  return found.find((q) => q.inside) ?? found[0] ?? null;
}

function isPlainPair(t: CorrelationTemplate): boolean {
  const plain = (axis: CorrelationTemplate['x']) =>
    Object.keys(axis).every((k) => k === 'ref' || k === 'period');
  return !t.z && !t.xFrom && !t.yFrom && !t.line && plain(t.x) && plain(t.y);
}

/** Steps whose years lie this far apart or further are named as such. */
export const YEARS_APART = 3;

/** The first and last year of the answers when they lie {@link YEARS_APART} or more apart; null otherwise. */
export function yearsSpan(
  views: readonly (RowView | null)[],
): { readonly from: number; readonly to: number } | null {
  const years = views.flatMap((v) => periodYear(v?.latest?.period) ?? []);
  if (years.length < 2) {
    return null;
  }
  const from = Math.min(...years);
  const to = Math.max(...years);
  return to - from >= YEARS_APART ? { from, to } : null;
}
