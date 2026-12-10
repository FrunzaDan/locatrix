import type { LinearFit } from '../../../../shared/analytics/stats';
import type { ReadingPoint } from '../correlation-reading';
import { residualsFromTrend } from '../correlation-residuals';

/** The quick selections offered beside the box: above or below the trend line, the highest fifth on an axis. */
export type LinkPreset = 'above' | 'below' | 'topX' | 'topY';

/** A drawn box in the chart's pixels (any corner order). */
export interface PixelBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** The places whose dot lies inside a box drawn on the chart, from each dot's pixel position. */
export function idsInBox(
  dots: readonly { readonly id: string; readonly px: number; readonly py: number }[],
  box: PixelBox,
): string[] {
  const left = Math.min(box.x0, box.x1);
  const right = Math.max(box.x0, box.x1);
  const top = Math.min(box.y0, box.y1);
  const bottom = Math.max(box.y0, box.y1);
  return dots
    .filter((d) => d.px >= left && d.px <= right && d.py >= top && d.py <= bottom)
    .map((d) => d.id);
}

/**
 * The places of a quick selection: above or below the chart's own trend line (in the plotted values, as the residual
 * map measures, so a log axis counts), or the highest fifth on X or Y (⌈n/5⌉ places, ties at the edge included).
 * Empty when the preset needs a trend and there is none (two sources: the 45° line, no fit).
 */
export function presetIds(
  points: readonly ReadingPoint[],
  preset: LinkPreset,
  trend: { readonly fit: LinearFit; readonly logX: boolean; readonly logY: boolean } | null,
): string[] {
  if (preset === 'above' || preset === 'below') {
    const residuals = trend
      ? residualsFromTrend(points, trend.fit, { logX: trend.logX, logY: trend.logY })
      : null;
    return (residuals?.places ?? [])
      .filter((p) => (preset === 'above' ? p.difference > 0 : p.difference < 0))
      .map((p) => p.id);
  }
  const value = (p: ReadingPoint) => (preset === 'topX' ? p.x : p.y);
  const sorted = [...points].sort((a, b) => value(b) - value(a));
  const count = Math.ceil(points.length / 5);
  if (count === 0) {
    return [];
  }
  const edge = value(sorted[count - 1]);
  return sorted.filter((p) => value(p) >= edge).map((p) => p.id);
}

/** The middle value (the mean of the two middle ones for an even count); null for none. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The selected places beside all places: how many, and the median of each axis for both. */
export interface LinkSummary {
  readonly count: number;
  readonly total: number;
  readonly x: { readonly selected: number; readonly all: number };
  readonly y: { readonly selected: number; readonly all: number };
}

/** The summary of a selection; null when nothing of the chart is selected. */
export function linkSummary(
  points: readonly ReadingPoint[],
  selected: ReadonlySet<string>,
): LinkSummary | null {
  const chosen = points.filter((p) => selected.has(p.id));
  if (chosen.length === 0) {
    return null;
  }
  return {
    count: chosen.length,
    total: points.length,
    x: { selected: median(chosen.map((p) => p.x))!, all: median(points.map((p) => p.x))! },
    y: { selected: median(chosen.map((p) => p.y))!, all: median(points.map((p) => p.y))! },
  };
}

/** A selection after a box: the box's places, or added to the selection with Shift. */
export function afterBox(
  selected: ReadonlySet<string>,
  boxed: readonly string[],
  add: boolean,
): Set<string> {
  return new Set(add ? [...selected, ...boxed] : boxed);
}
