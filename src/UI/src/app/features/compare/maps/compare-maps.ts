import { Bounds, GeoLevel } from '../../../interfaces/geography';

/** Pure helpers of `lx-compare-maps`: which level the maps draw and the box each place is framed in. */

/** What `/compare` keeps of the maps in its address (null: the default). */
export interface CompareMapQuery {
  /** `<dataset>/<indicator>`. */
  readonly map: string | null;
  readonly mlevel: string | null;
  readonly mperiod: string | null;
}

/** The levels a place can be drawn at: its own and the finer ones (`levels` coarse first); none without boundaries. */
export function levelsInside(place: GeoLevel, levels: readonly GeoLevel[]): readonly GeoLevel[] {
  const at = levels.indexOf(place);
  return at < 0 ? [] : levels.slice(at);
}

/**
 * The level the maps are filled at, of those where the indicator has values: the one asked for, else the one just
 * below the places' own (what they look like inside), else their own (them among their neighbours), else the first.
 * Null when the indicator has values at none.
 */
export function compareMapLevel(
  asked: string | null | undefined,
  inside: readonly GeoLevel[],
  withValues: readonly GeoLevel[],
): GeoLevel | null {
  const wanted = [asked, inside[1], inside[0]];
  return (
    wanted.map((w) => withValues.find((l) => l === w)).find((l) => l !== undefined) ??
    withValues[0] ??
    null
  );
}

/** How much of a place's size is added on each side when it is drawn among its neighbours. */
const MARGIN_AROUND = 0.4;
const MARGIN_INSIDE = 0.03;

/** The box a map opens on: the place, with room for its neighbours when the map is filled at the place's own level. */
export function placeFrame(box: Bounds, amongNeighbours: boolean): Bounds {
  const margin = amongNeighbours ? MARGIN_AROUND : MARGIN_INSIDE;
  const [west, south, east, north] = box;
  const dx = (east - west) * margin;
  const dy = (north - south) * margin;
  return [
    Math.max(west - dx, -180),
    Math.max(south - dy, -85),
    Math.min(east + dx, 180),
    Math.min(north + dy, 85),
  ];
}
