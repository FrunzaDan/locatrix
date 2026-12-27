import { WrittenFigure, WrittenView } from '../../../../core/stores/country-content';
import { DatasetInfo, IndicatorRef } from '../../../../interfaces/catalog';
import { PlaceArtifact } from '../../../../interfaces/place';
import { ValueFlag, valueFlag } from '../../../../shared/analytics/flags';

/**
 * "The climate of your childhood" (view `childhood`, ADR-0104), as plain data: the yearly values of a place, the years
 * when the reader had the ages of the content, and as many recent years. The only calculation is the average of
 * published yearly values.
 */

/** A figure with this `op` is compared only up to the year before its series breaks. */
const BEFORE_BREAK = 'before-break';

/** Without a birth year in the address: someone who turns this age in the data's last year. */
const DEFAULT_AGE = 40;

/** The address's name for the birth year picked; it is stored nowhere else. */
export const CHILDHOOD_PARAM = 'childhood';

export interface YearValue {
  readonly year: number;
  readonly value: number;
  readonly flag: ValueFlag | null;
}

/** Years from `from` to `to`, both included. */
export interface YearSpan {
  readonly from: number;
  readonly to: number;
}

/** A span's average; null when a year has no value (`missing` says which). */
export interface SpanAverage extends YearSpan {
  readonly average: number | null;
  readonly missing: readonly number[];
}

export interface ClimateFigure {
  readonly id: string;
  readonly ref: IndicatorRef;
  readonly sourceIds: readonly string[];
  readonly label: string;
  readonly decimals: number;
  readonly text: WrittenFigure['text'];
  /** Oldest first; a year without a value is not in it. */
  readonly values: readonly YearValue[];
  /** The year another method starts, by the source's flag; null when the series has no break. */
  readonly breakYear: number | null;
  /** The recent years: as many as the ages cover. */
  readonly recent: SpanAverage;
  /** The recent years stop before the break, not at the newest value. */
  readonly stopsAtBreak: boolean;
  /** It comes first where the view's first figure is below this number in the recent years. */
  readonly leadsBelow: number | null;
}

export interface Childhood {
  readonly ages: YearSpan;
  /** The years of the dataset, first and last. */
  readonly years: YearSpan;
  /** In the content's order. */
  readonly figures: readonly ClimateFigure[];
}

export function spanLength(span: YearSpan): number {
  return span.to - span.from + 1;
}

/** The average of the yearly values of `span`, only when every year has one. */
export function averageOf(values: readonly YearValue[], { from, to }: YearSpan): SpanAverage {
  const byYear = new Map(values.map((v) => [v.year, v.value]));
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const missing = years.filter((y) => !byYear.has(y));
  const sum = years.reduce((total, y) => total + (byYear.get(y) ?? 0), 0);
  return { from, to, missing, average: missing.length > 0 ? null : sum / years.length };
}

function figureOf(
  figure: WrittenFigure,
  file: Pick<PlaceArtifact, 'datasets'>,
  datasets: readonly DatasetInfo[],
  length: number,
): (ClimateFigure & { readonly years: YearSpan }) | null {
  const ref = figure.refs[0];
  const dataset = datasets.find((d) => d.id === ref.datasetId);
  const indicator = dataset?.indicators.find((i) => i.id === ref.indicatorId);
  const own = file.datasets.find((d) => d.id === ref.datasetId);
  const series = own?.indicators.find((i) => i.id === ref.indicatorId);
  if (!dataset || !indicator || !own || !series || own.periods.length === 0) {
    return null;
  }
  const values = own.periods.flatMap((period, i): YearValue[] => {
    const value = series.values[i];
    const flag = valueFlag(dataset, series.flags?.[i]);
    // A coverage gap is no measurement (ADR-0027).
    return typeof value === 'number' && !flag?.coverageGap
      ? [{ year: Number(period), value, flag }]
      : [];
  });
  const years = { from: Number(own.periods[0]), to: Number(own.periods.at(-1)) };
  const breakYear = values.find((v) => v.flag?.seriesBreak && v.year > years.from)?.year ?? null;
  const stopsAtBreak = figure.op === BEFORE_BREAK && breakYear !== null;
  const to = stopsAtBreak ? breakYear - 1 : years.to;
  return {
    id: figure.id,
    ref,
    sourceIds: dataset.sourceIds,
    label: figure.label ?? indicator.name,
    decimals: indicator.decimals,
    text: figure.text,
    values,
    breakYear,
    recent: averageOf(values, { from: to - length + 1, to }),
    stopsAtBreak,
    leadsBelow: figure.number ?? null,
    years,
  };
}

/** The view's figures for a place; null when the content names no ages or the place has no value of the first one. */
export function childhoodOf(
  view: WrittenView | undefined,
  file: Pick<PlaceArtifact, 'datasets'>,
  datasets: readonly DatasetInfo[],
): Childhood | null {
  const { from, to } = view?.figures[0] ?? {};
  if (!view || from === undefined || to === undefined) {
    return null;
  }
  const ages = { from, to };
  const figures = view.figures.map((f) => figureOf(f, file, datasets, spanLength(ages)));
  const first = figures[0];
  return first && first.values.length > 0
    ? { ages, years: first.years, figures: figures.filter((f) => f !== null) }
    : null;
}

/**
 * The figure that comes first in a place. It is the view's first one, unless its recent average is below another
 * figure's `leadsBelow`: high in the mountains hardly a day reaches 30 °C, and "0.3 then, 0.6 now" says little about
 * the climate. The rule reads only the recent years, so the order does not change with the birth year picked.
 */
export function leadFigure(figures: readonly ClimateFigure[]): ClimateFigure {
  const [first, ...others] = figures;
  const recent = first.recent.average;
  return (
    others.find((f) => recent !== null && f.leadsBelow !== null && recent < f.leadsBelow) ?? first
  );
}

/** The years in which someone born in `born` had the ages of the view. */
export function childhoodYears(born: number, ages: YearSpan): YearSpan {
  return { from: born + ages.from, to: born + ages.to };
}

/** Whether a figure's recent years start only after the childhood years end. */
export function isApart(figure: ClimateFigure, childhood: YearSpan): boolean {
  return childhood.to < figure.recent.from;
}

/** The first and last birth year to pick: childhood years in the data and apart from the lead figure's recent years. */
export function birthYears({ ages, years }: Childhood, lead: ClimateFigure): YearSpan | null {
  const from = years.from - ages.from;
  const to = lead.recent.from - 1 - ages.to;
  return to >= from ? { from, to } : null;
}

/** The birth year asked for when it can be picked, else a sensible one. */
export function pickedBirthYear(
  asked: string | null | undefined,
  offered: YearSpan,
  lastYear: number,
): number {
  const year = /^\d{4}$/.test(asked ?? '') ? Number(asked) : NaN;
  return year >= offered.from && year <= offered.to
    ? year
    : Math.min(Math.max(lastYear - DEFAULT_AGE, offered.from), offered.to);
}
