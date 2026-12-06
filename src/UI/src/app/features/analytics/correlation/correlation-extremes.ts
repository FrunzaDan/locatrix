import type { ReadingPoint } from './correlation-reading';
import type { LinearFit } from '../../../shared/analytics/stats';

/** How many places each side of "furthest above / below" lists. */
export const EXTREMES_COUNT = 3;

/** Relative distance from the line under which a place counts as on it (rounding of the fit). */
const ON_LINE = 1e-9;

/** The places furthest above and below a line, each side farthest first. */
export interface Extremes<P> {
  readonly above: readonly P[];
  readonly below: readonly P[];
}

/**
 * The places with the largest positive and negative distance from the trend line (Y minus the line's Y at the place's
 * X, in the plotted values: log10 on a log axis), at most `count` each, farthest first; a place on the line (up to
 * rounding) is on neither side. Ties keep the order of the points. Computed from the points and the fit only.
 */
export function farthestFromTrend<P extends ReadingPoint>(
  points: readonly P[],
  fit: LinearFit,
  count = EXTREMES_COUNT,
): Extremes<P> {
  const scored = points.map((point) => ({
    point,
    residual: point.y - (fit.intercept + fit.slope * point.x),
  }));
  // A place on the line up to rounding (a fit is computed in floating point) is on neither side.
  const tolerance = ON_LINE * Math.max(1, ...points.map((p) => Math.abs(p.y)));
  const side = (sign: 1 | -1) =>
    scored
      .filter((s) => sign * s.residual > tolerance)
      .sort((a, b) => sign * (b.residual - a.residual))
      .slice(0, count)
      .map((s) => s.point);
  return { above: side(1), below: side(-1) };
}

/**
 * The same places in alphabetical order (by name, in the given locale): for sensitive indicators (ADR-0048), whose
 * places are never put in an order of their values, a list says which places are far from the line without ranking them.
 */
export function alphabetical<P extends { readonly name: string }>(
  points: readonly P[],
  locale?: string,
): P[] {
  return [...points].sort((a, b) => a.name.localeCompare(b.name, locale));
}
