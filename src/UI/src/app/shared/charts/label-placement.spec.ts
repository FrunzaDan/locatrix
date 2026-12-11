import { labelBox, LabelSpot, PixelBox, PlacedDot, placeLabels } from './label-placement';

const PLOT: PixelBox = { left: 0, top: 0, width: 600, height: 400 };
/** Every name 40 × 12 px. */
const measure = () => ({ width: 40, height: 12 });

function meet(a: PixelBox, b: PixelBox): boolean {
  return (
    a.left < b.left + b.width &&
    b.left < a.left + a.width &&
    a.top < b.top + b.height &&
    b.top < a.top + a.height
  );
}

function circleMeets(d: PlacedDot, box: PixelBox): boolean {
  const nx = Math.min(Math.max(d.x, box.left), box.left + box.width);
  const ny = Math.min(Math.max(d.y, box.top), box.top + box.height);
  return (d.x - nx) ** 2 + (d.y - ny) ** 2 < d.r * d.r;
}

function insidePlot(box: PixelBox, plot = PLOT): boolean {
  return (
    box.left >= plot.left &&
    box.top >= plot.top &&
    box.left + box.width <= plot.left + plot.width &&
    box.top + box.height <= plot.top + plot.height
  );
}

/** A 6 × 4 grid of dots 100 px apart: room for a name next to every one. */
const spread: PlacedDot[] = Array.from({ length: 24 }, (_, i) => ({
  id: `p${i}`,
  x: 50 + (i % 6) * 100,
  y: 50 + Math.floor(i / 6) * 100,
  r: 5,
}));

/** No two names overlap, no name covers a dot other than its own. */
function expectClear(dots: readonly PlacedDot[], placed: Map<string, LabelSpot>): void {
  const spots = [...placed.entries()];
  for (const [i, [id, spot]] of spots.entries()) {
    for (const [, other] of spots.slice(i + 1)) {
      expect(meet(spot.box, other.box)).toBe(false);
    }
    for (const d of dots) {
      if (d.id !== id) {
        expect(circleMeets(d, spot.box)).toBe(false);
      }
    }
  }
}

describe('placeLabels', () => {
  it('names many places where there is room, each on its right first, none over another name or dot', () => {
    const placed = placeLabels(
      spread,
      spread.map((d) => d.id),
      { measure, plot: PLOT, maxLabels: 100 },
    );
    expect(placed.size).toBe(24);
    expect(placed.get('p0')?.side).toBe('right');
    expectClear(spread, placed);
  });

  it('names only the first of dots stacked on one another', () => {
    const stack: PlacedDot[] = Array.from({ length: 12 }, (_, i) => ({
      id: `s${i}`,
      x: 300 + (i % 3),
      y: 200 + (i % 2),
      r: 5,
    }));
    const placed = placeLabels(
      stack,
      stack.map((d) => d.id),
      { measure, plot: PLOT, maxLabels: 100 },
    );
    expect([...placed.keys()]).toEqual(['s0']);
  });

  it('names a dense cluster only at its edge, never inside it', () => {
    const cluster: PlacedDot[] = Array.from({ length: 30 }, (_, i) => ({
      id: `c${i}`,
      x: 300 + (i % 6) * 6,
      y: 200 + Math.floor(i / 6) * 6,
      r: 4,
    }));
    const order = cluster.map((d) => d.id);
    // Only dots on the cluster's rim have a free side (18 of 30).
    const placed = placeLabels(cluster, order, { measure, plot: PLOT, maxLabels: 100 });
    expect(placed.size).toBeGreaterThan(0);
    expect(placed.size).toBeLessThanOrEqual(18);
    expectClear(cluster, placed);
    // A dot in the middle of the cluster is never named.
    expect(placed.has('c14')).toBe(false);
  });

  it('always writes a forced name, on its least crowded side, and keeps the others clear of it', () => {
    const crowd: PlacedDot[] = [
      { id: 'f', x: 300, y: 200, r: 5 },
      // Dots on every side of f, so each of its sides overlaps something.
      ...Array.from({ length: 16 }, (_, i) => ({
        id: `n${i}`,
        x: 300 + 30 * Math.cos((i / 16) * 2 * Math.PI),
        y: 200 + 20 * Math.sin((i / 16) * 2 * Math.PI),
        r: 5,
      })),
    ];
    const placed = placeLabels(crowd, [], { measure, plot: PLOT, forced: ['f'] });
    expect(placed.has('f')).toBe(true);
    // Not in the order and not forced: never named.
    expect(placed.size).toBe(1);
  });

  it('writes forced names first even when the order puts them later', () => {
    const two: PlacedDot[] = [
      { id: 'a', x: 100, y: 100, r: 5 },
      { id: 'b', x: 150, y: 100, r: 5 },
    ];
    const placed = placeLabels(two, ['a', 'b'], { measure, plot: PLOT, forced: ['b'] });
    expect(placed.get('b')?.side).toBe('right');
    expect(placed.has('b')).toBe(true);
    expectClear(two, placed);
  });

  it('lets a forced name cover a dot rather than another name', () => {
    // A thin plot: only the sides left and right fit. b's left side would cover a's name, its right side covers c.
    const plot = { left: 0, top: 88, width: 600, height: 24 };
    const row: PlacedDot[] = [
      { id: 'a', x: 100, y: 100, r: 5 },
      { id: 'b', x: 160, y: 100, r: 5 },
      { id: 'c', x: 190, y: 100, r: 5 },
    ];
    const placed = placeLabels(row, ['a', 'b'], { measure, plot, forced: ['a', 'b'] });
    expect(placed.get('a')?.side).toBe('right');
    expect(placed.get('b')?.side).toBe('right');
  });

  it('never writes a name outside the plot', () => {
    const edges: PlacedDot[] = [
      { id: 'tl', x: 2, y: 2, r: 5 },
      { id: 'tr', x: 598, y: 2, r: 5 },
      { id: 'bl', x: 2, y: 398, r: 5 },
      { id: 'br', x: 598, y: 398, r: 5 },
      { id: 'mid', x: 300, y: 200, r: 5 },
    ];
    const placed = placeLabels(
      edges,
      edges.map((d) => d.id),
      { measure, plot: PLOT },
    );
    for (const spot of placed.values()) {
      expect(insidePlot(spot.box)).toBe(true);
    }
    expect(placed.has('mid')).toBe(true);
    // A dot in a corner still finds the side facing into the plot.
    expect(placed.get('tr')?.side).toBe('bottomLeft');
  });

  it('a forced name stays inside the plot when a side inside is free', () => {
    const edge: PlacedDot[] = [{ id: 'e', x: 595, y: 200, r: 5 }];
    const placed = placeLabels(edge, [], { measure, plot: PLOT, forced: ['e'] });
    expect(insidePlot(placed.get('e')!.box)).toBe(true);
  });

  it('caps how many names a plot takes', () => {
    const placed = placeLabels(
      spread,
      spread.map((d) => d.id),
      { measure, plot: PLOT, maxLabels: 5, forced: ['p23'] },
    );
    // Five free names plus the forced one; the order decides which five.
    expect(placed.size).toBe(6);
    expect([...placed.keys()]).toEqual(['p23', 'p0', 'p1', 'p2', 'p3', 'p4']);
    // The default cap: one name per 9,000 px² of plot (240,000 px² → 26).
    expect(
      placeLabels(
        spread,
        spread.map((d) => d.id),
        { measure, plot: PLOT },
      ).size,
    ).toBe(24);
    const small = { left: 0, top: 0, width: 600, height: 120 };
    expect(
      placeLabels(
        spread.slice(0, 6),
        spread.map((d) => d.id),
        { measure, plot: small },
      ).size,
    ).toBe(6);
    expect(
      placeLabels(
        spread,
        spread.map((d) => d.id),
        { measure, plot: PLOT, areaPerLabel: 60_000 },
      ).size,
    ).toBe(4);
  });

  it('is deterministic', () => {
    const cloud: PlacedDot[] = Array.from({ length: 200 }, (_, i) => ({
      id: `q${i}`,
      x: (i * 37) % 600,
      y: (i * 53) % 400,
      r: 4,
    }));
    const order = cloud.map((d) => d.id).reverse();
    const once = placeLabels(cloud, order, { measure, plot: PLOT, forced: ['q7'] });
    const again = placeLabels(cloud, order, { measure, plot: PLOT, forced: ['q7'] });
    expect([...again.entries()]).toEqual([...once.entries()]);
    expect(once.has('q7')).toBe(true);
    const free = new Map([...once].filter(([id]) => id !== 'q7'));
    expectClear(cloud, free);
  });

  it('puts each side’s box beside the dot, the gap from its edge', () => {
    const dot = { id: 'd', x: 100, y: 100, r: 5 };
    const size = { width: 40, height: 12 };
    expect(labelBox(dot, 'right', size, 4)).toEqual({ left: 109, top: 94, width: 40, height: 12 });
    expect(labelBox(dot, 'left', size, 4)).toEqual({ left: 51, top: 94, width: 40, height: 12 });
    expect(labelBox(dot, 'top', size, 4)).toEqual({ left: 80, top: 79, width: 40, height: 12 });
    expect(labelBox(dot, 'bottom', size, 4)).toEqual({ left: 80, top: 109, width: 40, height: 12 });
  });
});
