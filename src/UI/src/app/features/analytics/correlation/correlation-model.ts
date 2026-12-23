import { Signal } from '@angular/core';
import { MeasuredValues } from '../../../shared/analytics/coverage-gaps';
import { ChangeBreak } from '../../../shared/analytics/series-breaks';
import { ScatterPoint } from '../../../shared/charts/scatter-chart/scatter-chart.component';

/** A scatter needs at least this many places: levels with fewer are not offered. */
export const MIN_PLACES = 3;

export type AxisKey = 'x' | 'y' | 'z';
export const AXIS_NAMES: Record<AxisKey, string> = { x: 'X', y: 'Y', z: 'Z' };

/**
 * The panel's query parameters (its inputs, bound from the URL), as its services read them: indicator keys
 * (`<dataset>/<indicator>`), periods, the level, the % change starts, the lag, the log scales, the dot size and the tab.
 */
export interface CorrelationParams {
  readonly x: Signal<string | undefined>;
  readonly xperiod: Signal<string | undefined>;
  readonly y: Signal<string | undefined>;
  readonly yperiod: Signal<string | undefined>;
  readonly level: Signal<string | undefined>;
  readonly z: Signal<string | undefined>;
  readonly zperiod: Signal<string | undefined>;
  readonly xfrom: Signal<string | undefined>;
  readonly yfrom: Signal<string | undefined>;
  readonly zfrom: Signal<string | undefined>;
  readonly lag: Signal<string | undefined>;
  readonly logx: Signal<string | undefined>;
  readonly logy: Signal<string | undefined>;
  readonly logz: Signal<string | undefined>;
  readonly size: Signal<string | undefined>;
  readonly mode: Signal<'2d' | '3d'>;
  /** A computed axis (ADR-0092): the operation, the second indicator B and B's period of each axis. */
  readonly xop: Signal<string | undefined>;
  readonly xwith: Signal<string | undefined>;
  readonly xwithperiod: Signal<string | undefined>;
  readonly yop: Signal<string | undefined>;
  readonly ywith: Signal<string | undefined>;
  readonly ywithperiod: Signal<string | undefined>;
  readonly zop: Signal<string | undefined>;
  readonly zwith: Signal<string | undefined>;
  readonly zwithperiod: Signal<string | undefined>;
}

/** The periods of a % change on an axis: the start before the end. */
export interface ChangePeriods {
  readonly from: string;
  readonly to: string;
}

/** A computed % change on an axis (ADR-0030): its periods and the published values of both, per place. */
export interface AxisChange extends ChangePeriods {
  readonly start: ReadonlyMap<string, number>;
  readonly end: ReadonlyMap<string, number>;
  readonly missing: number;
  readonly nonPositiveBase: number;
  /** Places left out because the method changed between the two periods (ADR-0106), and why; null when none. */
  readonly broken: number;
  readonly why: ChangeBreak | null;
}

/**
 * A computed axis's inputs (ADR-0092): A's and B's published values of each place at the axis's period, and the
 * places left out (with one value only, or B = 0 for a ratio or share).
 */
export interface AxisCombined {
  readonly a: ReadonlyMap<string, number>;
  readonly b: ReadonlyMap<string, number>;
  readonly missing: number;
  readonly zeroBase: number;
}

/**
 * An axis's values as plotted (published, a combination of two indicators, or a % change computed from two periods),
 * with its coverage gaps.
 */
export interface AxisValues extends MeasuredValues {
  readonly change: AxisChange | null;
  /** The inputs of a computed axis (ADR-0092); null: the axis shows one indicator. */
  readonly combined: AxisCombined | null;
}

/** A place with its values on the axes; `z` only means something in 3D mode. */
export type CorrelationPoint = ScatterPoint & { readonly z: number };

/** A % change when its start is before its end; null otherwise (the axis shows the value of its period). */
export function changeOf(from: string | undefined, to: string | undefined): ChangePeriods | null {
  return from && to && from < to ? { from, to } : null;
}

/** "X", "X and Y", "X, Y and Z". */
export function andList(items: readonly string[]): string {
  if (items.length < 2) {
    return items[0] ?? '';
  }
  const head = items.slice(0, -1).join(', ');
  const last = items.at(-1)!;
  return $localize`:Joins axis names, such as X and Y@@data.correlationPanel.and:${head}:first: and ${last}:last:`;
}
