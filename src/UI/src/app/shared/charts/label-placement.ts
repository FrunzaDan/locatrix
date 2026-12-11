/** A drawn dot in the chart's pixels: its centre and its radius (ring included). */
export interface PlacedDot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** A rectangle in the chart's pixels. */
export interface PixelBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Where a name sits next to its dot: one of the four sides or one of the four corners. */
export type LabelSide =
  'right' | 'topRight' | 'bottomRight' | 'left' | 'topLeft' | 'bottomLeft' | 'top' | 'bottom';

/** A placed name: its side of the dot and the box its text takes. */
export interface LabelSpot {
  readonly side: LabelSide;
  readonly box: PixelBox;
}

export interface PlacementOptions {
  /** The size of a name's text in px (injected, so the placement needs no canvas). */
  readonly measure: (id: string) => { readonly width: number; readonly height: number };
  /** The plot area: a name is written only inside it (a forced one goes outside only when nothing inside is left). */
  readonly plot: PixelBox;
  /** Names always written, even over other names or dots (the fewest overlaps win). */
  readonly forced?: readonly string[];
  /** Space between a dot's edge and its name, px. */
  readonly gap?: number;
  /** Clear space kept around every dot and name, px. */
  readonly pad?: number;
  /** At most this many names beyond the forced ones (default: one per {@link areaPerLabel} px² of plot, at most 40). */
  readonly maxLabels?: number;
  /** Plot area per name, px², for the default cap: the chart never gets busy. */
  readonly areaPerLabel?: number;
}

/** The order in which sides are tried: right first (read left to right), then its corners, the left side, above, below. */
export const LABEL_SIDES: readonly LabelSide[] = [
  'right',
  'topRight',
  'bottomRight',
  'left',
  'topLeft',
  'bottomLeft',
  'top',
  'bottom',
];

/** A forced name's cost of covering another name, and of leaving the plot (in covered dots). */
const NAME_OVER_NAME = 100;
const OUTSIDE = 100_000;

/** cos 45°: a corner name starts where the 45° ray leaves the dot. */
const DIAGONAL = Math.SQRT1_2;

/**
 * Where to write place names on a scatter chart. Greedy in priority order (`order`, e.g. `labelOrder`): each name tries
 * the sides of its dot in {@link LABEL_SIDES} order and takes the first whose box lies inside the plot and covers no
 * name already written and no other dot (with `pad` around both); a dot stacked on a named one (a centre inside the
 * other dot) is not named, since its name would not say which one it is. Forced names are placed first, each on its best side
 * even when every side overlaps something. Ids not in `order` or `forced` are never named. Deterministic: the same
 * input gives the same names in the same places.
 */
export function placeLabels(
  dots: readonly PlacedDot[],
  order: readonly string[],
  options: PlacementOptions,
): Map<string, LabelSpot> {
  const gap = options.gap ?? 4;
  const pad = options.pad ?? 2;
  const plot = options.plot;
  const area = Math.max(plot.width, 0) * Math.max(plot.height, 0);
  const cap = options.maxLabels ?? Math.min(40, Math.floor(area / (options.areaPerLabel ?? 9000)));
  const at = new Map(dots.map((d, i) => [d.id, i]));
  const index = new SpatialIndex(32);
  dots.forEach((d, i) =>
    index.add(i, { left: d.x - d.r, top: d.y - d.r, width: 2 * d.r, height: 2 * d.r }),
  );
  const boxes: PixelBox[] = [];
  const placed = new Map<string, LabelSpot>();

  /**
   * Overlaps of a box with dots other than its own (1 each) and with written names (each as {@link NAME_OVER_NAME} dots:
   * two names over each other are unreadable, a name over dots keeps its halo), `pad` kept around each.
   */
  const overlaps = (box: PixelBox, own: number, stopAtOne: boolean): number => {
    let count = 0;
    const padded = grow(box, pad);
    for (const k of index.near(padded)) {
      const hit =
        k < 0
          ? boxesMeet(padded, boxes[-k - 1])
          : k !== own && circleMeetsBox(dots[k], dots[k].r + pad, box);
      if (hit) {
        count += k < 0 ? NAME_OVER_NAME : 1;
        if (stopAtOne) {
          return count;
        }
      }
    }
    return count;
  };
  /** A dot stacked on a named one (a centre inside the other dot): a second name there would not say which is which. */
  const stacked = (own: number): boolean => {
    const d = dots[own];
    for (const k of index.near({
      left: d.x - d.r,
      top: d.y - d.r,
      width: 2 * d.r,
      height: 2 * d.r,
    })) {
      if (
        k >= 0 &&
        k !== own &&
        placed.has(dots[k].id) &&
        Math.hypot(dots[k].x - d.x, dots[k].y - d.y) < Math.max(d.r, dots[k].r)
      ) {
        return true;
      }
    }
    return false;
  };
  const accept = (id: string, spot: LabelSpot) => {
    placed.set(id, spot);
    boxes.push(spot.box);
    index.add(-boxes.length, spot.box);
  };

  const rank = new Map(order.map((id, i) => [id, i]));
  const forced = [...new Set(options.forced ?? [])]
    .filter((id) => at.has(id))
    .sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity));
  for (const id of forced) {
    const own = at.get(id)!;
    const dot = dots[own];
    const size = options.measure(id);
    let best: { spot: LabelSpot; score: number } | null = null;
    for (const side of LABEL_SIDES) {
      const box = labelBox(dot, side, size, gap);
      const score = (inside(box, plot) ? 0 : OUTSIDE) + overlaps(box, own, false);
      if (!best || score < best.score) {
        best = { spot: { side, box }, score };
      }
    }
    accept(id, best!.spot);
  }

  let free = 0;
  for (const id of order) {
    if (free >= cap) {
      break;
    }
    const own = at.get(id);
    if (own === undefined || placed.has(id)) {
      continue;
    }
    const dot = dots[own];
    if (stacked(own)) {
      continue;
    }
    const size = options.measure(id);
    for (const side of LABEL_SIDES) {
      const box = labelBox(dot, side, size, gap);
      if (inside(box, plot) && overlaps(box, own, true) === 0) {
        accept(id, { side, box });
        free++;
        break;
      }
    }
  }
  return placed;
}

/** The box a name of `size` takes on `side` of a dot, `gap` px from the dot's edge. */
export function labelBox(
  dot: PlacedDot,
  side: LabelSide,
  size: { readonly width: number; readonly height: number },
  gap: number,
): PixelBox {
  const { width, height } = size;
  const reach = dot.r + gap;
  const corner = dot.r * DIAGONAL + gap;
  switch (side) {
    case 'right':
      return { left: dot.x + reach, top: dot.y - height / 2, width, height };
    case 'left':
      return { left: dot.x - reach - width, top: dot.y - height / 2, width, height };
    case 'top':
      return { left: dot.x - width / 2, top: dot.y - reach - height, width, height };
    case 'bottom':
      return { left: dot.x - width / 2, top: dot.y + reach, width, height };
    case 'topRight':
      return { left: dot.x + corner, top: dot.y - corner - height, width, height };
    case 'bottomRight':
      return { left: dot.x + corner, top: dot.y + corner, width, height };
    case 'topLeft':
      return { left: dot.x - corner - width, top: dot.y - corner - height, width, height };
    case 'bottomLeft':
      return { left: dot.x - corner - width, top: dot.y + corner, width, height };
  }
}

function inside(box: PixelBox, plot: PixelBox): boolean {
  return (
    box.left >= plot.left &&
    box.top >= plot.top &&
    box.left + box.width <= plot.left + plot.width &&
    box.top + box.height <= plot.top + plot.height
  );
}

function grow(box: PixelBox, by: number): PixelBox {
  return {
    left: box.left - by,
    top: box.top - by,
    width: box.width + 2 * by,
    height: box.height + 2 * by,
  };
}

function boxesMeet(a: PixelBox, b: PixelBox): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

function circleMeetsBox(c: { x: number; y: number }, r: number, box: PixelBox): boolean {
  const nx = Math.min(Math.max(c.x, box.left), box.left + box.width);
  const ny = Math.min(Math.max(c.y, box.top), box.top + box.height);
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 < r * r;
}

/** A uniform grid of buckets, so a candidate box is checked only against the dots and names near it. */
class SpatialIndex {
  private readonly cells = new Map<string, number[]>();

  constructor(private readonly cell: number) {}

  add(key: number, box: PixelBox): void {
    this.each(box, (k) => {
      const bucket = this.cells.get(k);
      if (bucket) {
        bucket.push(key);
      } else {
        this.cells.set(k, [key]);
      }
    });
  }

  near(box: PixelBox): Set<number> {
    const found = new Set<number>();
    this.each(box, (k) => this.cells.get(k)?.forEach((key) => found.add(key)));
    return found;
  }

  private each(box: PixelBox, visit: (key: string) => void): void {
    const x0 = Math.floor(box.left / this.cell);
    const x1 = Math.floor((box.left + box.width) / this.cell);
    const y0 = Math.floor(box.top / this.cell);
    const y1 = Math.floor((box.top + box.height) / this.cell);
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        visit(`${i},${j}`);
      }
    }
  }
}
