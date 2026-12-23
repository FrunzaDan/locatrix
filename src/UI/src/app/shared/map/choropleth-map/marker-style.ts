import { formatNumber } from '../../../core/i18n/format';

/**
 * The numbers every marker on the map is drawn with, in CSS pixels, in one place: the map's layers read them, and so does
 * whatever else shows a marker (the icon gallery). Plain values, no MapLibre.
 */

/** The radius of a point with neither a size nor a value of its own: far out, a dot. */
export const FIXED_POINT_RADIUS = 5;
/** How much wider (radius) a point is drawn once it shows its icon: the smallest fixed one (5) then holds one. */
export const ICON_GROWTH = 6;
/** An icon's side against its disc's radius. */
export const ICON_PER_RADIUS = 1.35;
/** A point's opacity; a ring's (`outlined`) inside. */
export const POINT_OPACITY = 0.85;
export const OUTLINED_OPACITY = 0.25;
/** The ring in the surface colour that keeps overlapping points apart. */
export const POINT_RING = 1;

/** The arrow of a moving point (`arrow_drop_up`): its scale, and how far its middle is from the disc's edge. */
export const HEADING_SCALE = 1.5;
export const HEADING_GAP = 1.5;

/** The ring of the selected point (in the text colour, `chartInk().primary`). */
export const SELECTED_RING = { extra: 0, width: 2.5, opacity: 1 } as const;
/** The soft ring of a point the page points at (same colour): just outside the disc. */
export const POINTED_RING = { extra: 3, width: 5, opacity: 0.35 } as const;

/** The disc with an icon that stands along a line: its radius, its icon's side, and the way between two of them. */
export const LINE_ICON = { radius: 9, icon: 13, spacing: 360 } as const;
/** A `dashed` line's dash and gap, in widths of the line. */
export const LINE_DASH: readonly [number, number] = [2, 2];

/** A group of points: how near (px) two are to be drawn as one, its ring in the surface colour, and its count's size. */
export const GROUP = { reach: 34, ring: 1.5, opacity: 1, text: 11, weight: 600 } as const;
/** A group's radius: `base` plus `perTenfold` for every tenfold of its count, at most `most`. */
export const GROUP_RADIUS = { base: 11, perTenfold: 3, most: 21 } as const;

/** The radius a group of `count` points is drawn with. */
export function groupRadius(count: number): number {
  const { base, perTenfold, most } = GROUP_RADIUS;
  return Math.min(most, base + perTenfold * Math.log10(count));
}

/** A group's count as written on it: never shortened, so it is the number of points it stands for. */
export function groupCountText(count: number): string {
  return formatNumber(count);
}
