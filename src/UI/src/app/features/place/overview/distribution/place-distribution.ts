import { sortedValues, stripLayout, StripLayout } from '../../../../shared/analytics/distribution';

/** Which look a dot has: the place itself, a place of the same parent, any other place of the level. */
export type DotGroup = 'place' | 'parent' | 'other';

/** One place on the strip: its pixel position, its value and its group. */
export interface Dot {
  readonly id: string;
  readonly value: number;
  readonly group: DotGroup;
  /** Pixels from the strip's left edge. */
  readonly x: number;
  /** Pixels from the strip's axis (negative: above). */
  readonly y: number;
}

/** A finished strip: the dots, the radius they were laid out with and the extent above and below the axis. */
export interface Swarm {
  readonly dots: readonly Dot[];
  readonly radius: number;
  /** The largest distance of a dot's edge from the axis, in pixels. */
  readonly half: number;
  /** True when even the smallest radius could not keep every dot clear of the others (dots overlap a little). */
  readonly crowded: boolean;
}

export interface SwarmOptions {
  /** Radius to try first, in pixels. */
  readonly radius: number;
  /** The smallest radius worth drawing. */
  readonly minRadius: number;
  /** The most the strip may extend above or below its axis. */
  readonly maxHalf: number;
}

/** Steps each diameter is split into when looking for a free spot up and down the stack. */
const STEPS_PER_DIAMETER = 6;

/**
 * Stacks dots so none overlap (a beeswarm): dots are taken in order of x; each takes the free spot nearest the axis,
 * trying 0, then up and down in steps of a sixth of a diameter. "Free" is looked up in a grid of cells one diameter
 * wide, so a dot checks only the dots in its 3 × 3 cells: O(n log n) for the sort plus a bounded scan per dot, however
 * dense the middle of the strip is. `clamped` is true when a dot found no free spot inside `maxHalf` and was held at
 * its edge (it may touch others; the strip then reads as density). With `stopWhenClamped` the first such dot ends the
 * pass, for a radius that is only being tried: `y` is then unfinished.
 */
export function stackDots(
  items: readonly { readonly x: number; readonly index: number }[],
  radius: number,
  maxHalf: number,
  stopWhenClamped = false,
): { readonly y: Float64Array; readonly clamped: boolean } {
  const order = [...items].sort((a, b) => a.x - b.x || a.index - b.index);
  const y = new Float64Array(items.length);
  const diameter = radius * 2;
  const limit = Math.max(0, maxHalf - radius);
  const step = diameter / STEPS_PER_DIAMETER;
  const cells = new Map<number, number[]>();
  const px: number[] = [];
  const py: number[] = [];
  const key = (cx: number, cy: number) => cx * 65536 + (cy + 32768);
  const free = (x: number, candidate: number): boolean => {
    const cx = Math.floor(x / diameter);
    const cy = Math.floor(candidate / diameter);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = cells.get(key(cx + dx, cy + dy));
        if (bucket) {
          for (const at of bucket) {
            if ((px[at] - x) ** 2 + (py[at] - candidate) ** 2 < diameter * diameter - 1e-9) {
              return false;
            }
          }
        }
      }
    }
    return true;
  };
  let clamped = false;
  for (const item of order) {
    let best: number | undefined;
    if (free(item.x, 0)) {
      best = 0;
    } else {
      for (let k = 1; k * step <= limit + 1e-9; k++) {
        const up = k * step;
        if (free(item.x, -up)) {
          best = -up;
          break;
        }
        if (free(item.x, up)) {
          best = up;
          break;
        }
      }
    }
    if (best === undefined) {
      // No room inside the cap: the dot is held at the edge of the strip, on the side with the fewer dots.
      clamped = true;
      if (stopWhenClamped) {
        break;
      }
      best = item.index % 2 === 0 ? -limit : limit;
    }
    y[item.index] = best;
    const at = px.length;
    px.push(item.x);
    py.push(best);
    const k = key(Math.floor(item.x / diameter), Math.floor(best / diameter));
    const bucket = cells.get(k);
    if (bucket) {
      bucket.push(at);
    } else {
      cells.set(k, [at]);
    }
  }
  return { y, clamped };
}

/**
 * The strip of every place: positions from the strip layout (`x` runs 0–1, far-out values in the compressed ends),
 * then stacked; the radius shrinks (never below `minRadius`) until the stack fits inside `maxHalf`.
 */
export function swarm(
  entries: readonly { readonly id: string; readonly value: number; readonly group: DotGroup }[],
  layout: StripLayout,
  width: number,
  options: SwarmOptions,
): Swarm {
  const xs = entries.map((e, index) => ({ x: layout.x(e.value) * width, index }));
  let radius = options.radius;
  for (;;) {
    const last = radius <= options.minRadius;
    const { y, clamped } = stackDots(xs, radius, options.maxHalf, !last);
    if (!clamped || last) {
      const dots = entries.map((e, i) => ({ ...e, x: xs[i].x, y: y[i] }));
      const half = dots.reduce((m, d) => Math.max(m, Math.abs(d.y)), 0) + radius;
      return { dots, radius, half, crowded: clamped };
    }
    radius = Math.max(options.minRadius, radius * 0.85);
  }
}

/** The dot groups of the places with a value: the place, its parent's places, the rest. */
export function groupOf(
  id: string,
  placeId: string,
  parentOf: (id: string) => string | undefined,
  parentId: string | null,
): DotGroup {
  if (id === placeId) {
    return 'place';
  }
  return parentId !== null && parentOf(id) === parentId ? 'parent' : 'other';
}

/** Drawing order: other places first, then the parent's, the place last (on top). */
export function drawOrder(dots: readonly Dot[]): Dot[] {
  const rank: Record<DotGroup, number> = { other: 0, parent: 1, place: 2 };
  return [...dots].sort((a, b) => rank[a.group] - rank[b.group]);
}

/**
 * The dot nearest the point (px, py) within `reach` pixels, by binary search on x over `byX` (dots ascending by x);
 * a tie goes to the dot drawn last (the place, then the parent's places). Null when none is near.
 */
export function nearestDot(byX: readonly Dot[], px: number, py: number, reach: number): Dot | null {
  let lo = 0;
  let hi = byX.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (byX[mid].x < px - reach) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const priority: Record<DotGroup, number> = { other: 0, parent: 1, place: 2 };
  let best: Dot | null = null;
  let bestDistance = reach * reach;
  for (let i = lo; i < byX.length && byX[i].x <= px + reach; i++) {
    const d = byX[i];
    const distance = (d.x - px) ** 2 + (d.y - py) ** 2;
    if (
      distance < bestDistance ||
      (best !== null && distance === bestDistance && priority[d.group] > priority[best.group])
    ) {
      best = d;
      bestDistance = distance;
    }
  }
  return best;
}

/** The label of a dot goes above it when there are `room` pixels free above (`top` is how far the strip reaches up). */
export function labelSide(
  dotY: number,
  radius: number,
  top: number,
  room: number,
): 'above' | 'below' {
  return dotY - radius - room >= -top ? 'above' : 'below';
}

/** Where a label's text anchors so it stays inside the strip: its start, its middle or its end sits at the dot. */
export function labelAnchor(
  x: number,
  width: number,
  textWidth: number,
): 'start' | 'middle' | 'end' {
  if (x - textWidth / 2 < 0) {
    return 'start';
  }
  return x + textWidth / 2 > width ? 'end' : 'middle';
}

/** One place beside the place in the keyboard list. */
export interface Near {
  readonly id: string;
  readonly value: number;
}

/**
 * The places just above and just below the place in value, for the keyboard path: up to `count` each way, the higher
 * ones nearest first. Ties keep the id order, so the list is stable. Empty lists when the place has no value.
 */
export function nearestPlaces(
  values: ReadonlyMap<string, number>,
  placeId: string,
  count: number,
  gaps?: ReadonlySet<string>,
): { readonly above: readonly Near[]; readonly below: readonly Near[] } {
  const own = values.get(placeId);
  if (own === undefined) {
    return { above: [], below: [] };
  }
  const ordered: Near[] = [...values]
    .filter(([id]) => !gaps?.has(id))
    .map(([id, value]) => ({ id, value }))
    .sort((a, b) => a.value - b.value || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const at = ordered.findIndex((n) => n.id === placeId);
  if (at < 0) {
    return { above: [], below: [] };
  }
  return {
    above: ordered.slice(at + 1, at + 1 + count),
    below: ordered.slice(Math.max(0, at - count), at).reverse(),
  };
}

/** The strip layout of the places' values, the reference kept inside it; null with fewer than `min` values. */
export function stripOf(
  values: ReadonlyMap<string, number>,
  reference: number | undefined,
  min: number,
  gaps?: ReadonlySet<string>,
): StripLayout | null {
  const sorted = sortedValues(values, gaps);
  return sorted.length < min ? null : stripLayout(sorted, reference);
}

/** The sizes that suit the width: a phone strip (≤ 600 px) is shorter, with smaller dots. */
export function sizesFor(width: number): SwarmOptions & { readonly compact: boolean } {
  const compact = width <= 600;
  return compact
    ? { radius: 2.6, minRadius: 1.4, maxHalf: 76, compact }
    : { radius: 3.4, minRadius: 1.6, maxHalf: 120, compact };
}

/** Pixel reach of a pointer for picking a dot: wider for a finger. */
export function reachFor(pointerType: string): number {
  return pointerType === 'touch' ? 14 : 8;
}
