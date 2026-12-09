import { IconName } from '../../../core/config/icons.constants';
import {
  ColorClass,
  ColorScale,
  comparisonText,
  referenceVerdictClass,
  Verdict,
  verdictIcon,
} from '../../../shared/colour/color-scale';
import { Bounds } from '../../../interfaces/geography';

/**
 * Pure helpers of `lx-place-overview-map`: the box that frames a place among its neighbours and the one-line legend
 * under the map. No country, no level and no number of its own: boxes come from the published boundaries, colours and
 * words from the scale Explore uses.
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

/** One colour of the compact legend, with its words when it has its own (a category's label). */
export interface LegendSwatch {
  readonly color: string;
  readonly label?: string;
}

/** A run of colours with the words at its start or end: "Worse than Testland" before the worse colours. */
export interface LegendGroup {
  readonly swatches: readonly LegendSwatch[];
  readonly label: string;
  readonly icon: IconName | null;
  /** `lx-verdict-*` colour of the icon; empty when none. */
  readonly tone: string;
}

/**
 * The legend in one line: groups of colours from one end of the scale to the other, each with its words (against a
 * reference: worse/lower, the same, better/higher; otherwise the lowest and highest values), or the categories with
 * their labels.
 */
export interface CompactLegend {
  readonly kind: 'reference' | 'range' | 'categories';
  readonly groups: readonly LegendGroup[];
}

/** The compact legend of a scale; null when it has no classes (no values). */
export function compactLegend(
  scale: ColorScale,
  format: (value: number) => string,
): CompactLegend | null {
  const classes = scale.classes;
  if (classes.length === 0) {
    return null;
  }
  if (classes.some((c) => c.label !== undefined)) {
    return {
      kind: 'categories',
      groups: [
        {
          swatches: classes.map((c) => ({ color: c.color, label: c.label ?? format(c.from) })),
          label: '',
          icon: null,
          tone: '',
        },
      ],
    };
  }
  const ascending = [...classes].sort((a, b) => a.from - b.from || a.to - b.to);
  const reference = scale.reference;
  if (!reference) {
    const low = ascending[0];
    const high = ascending[ascending.length - 1];
    return {
      kind: 'range',
      groups: [
        {
          swatches: ascending.map((c) => ({ color: c.color })),
          label: `${format(low.from)} – ${format(high.to)}`,
          icon: null,
          tone: '',
        },
      ],
    };
  }
  // Worst to best: higher values are better unless the indicator says lower is better (an `above` scale is always
  // read higher = greens).
  const ordered = reference.direction === 'lower-is-better' ? ascending.reverse() : ascending;
  const verdicts: Verdict[] = ['worse', 'same', 'better'];
  const groups = verdicts
    .map((verdict) => ({ verdict, swatches: ordered.filter((c) => verdictOfClass(c) === verdict) }))
    .filter((g) => g.swatches.length > 0)
    .map((g) => ({
      swatches: g.swatches.map((c) => ({ color: c.color })),
      label: comparisonText(g.verdict, reference),
      icon: verdictIcon(g.verdict, reference.sense),
      tone: referenceVerdictClass(g.verdict, reference),
    }));
  return { kind: 'reference', groups };
}

function verdictOfClass(c: ColorClass): Verdict {
  return c.verdict ?? 'same';
}
