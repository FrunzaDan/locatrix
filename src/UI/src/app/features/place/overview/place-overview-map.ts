import { Bounds } from '../../../interfaces/geography';

/**
 * Pure helpers of `lx-place-overview-map`: the box that frames a place among its neighbours. No country, no level and
 * no number of its own: boxes come from the published boundaries.
 */

/** How much of the place's width (and height) is added on each side, so its neighbours show around it. */
export const NEIGHBOURHOOD_MARGIN = 0.6;
/** The smallest span of the frame in degrees, so a small place (a town) still shows the places around it. */
export const NEIGHBOURHOOD_MIN_SPAN = 0.3;

/**
 * The place's box grown by `margin` of its size on each side and to at least `minSpan` degrees in each direction
 * (centred on the place), kept inside the longitudes and the latitudes a web map can show.
 */
export function neighbourhoodBox(
  box: Bounds,
  margin: number = NEIGHBOURHOOD_MARGIN,
  minSpan: number = NEIGHBOURHOOD_MIN_SPAN,
): Bounds {
  const [minX, minY, maxX, maxY] = box;
  const grow = (low: number, high: number): [number, number] => {
    const span = Math.max((high - low) * (1 + 2 * margin), minSpan);
    const centre = (low + high) / 2;
    return [centre - span / 2, centre + span / 2];
  };
  const [x0, x1] = grow(minX, maxX);
  const [y0, y1] = grow(minY, maxY);
  return [clamp(x0, -180, 180), clamp(y0, -85, 85), clamp(x1, -180, 180), clamp(y1, -85, 85)];
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/** Whether two boxes are the same (null for none), so a camera flies only when the frame really changes. */
export function sameBox(a: Bounds | null, b: Bounds | null): boolean {
  return a === b || (!!a && !!b && a.every((v, i) => v === b[i]));
}
