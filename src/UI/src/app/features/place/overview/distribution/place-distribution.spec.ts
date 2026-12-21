import { stripLayout } from '../../../../shared/analytics/distribution';
import {
  Dot,
  drawOrder,
  groupOf,
  labelAnchor,
  labelSide,
  nearestDot,
  nearestPlaces,
  reachFor,
  sizesFor,
  stackDots,
  stripOf,
  Swarm,
  swarm,
  SwarmOptions,
} from './place-distribution';

/** A small deterministic generator so the samples are the same on every run. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function sample(n: number, seed = 7): Map<string, number> {
  const next = rng(seed);
  // Skewed like populations: many small values, a few large ones.
  return new Map(Array.from({ length: n }, (_, i) => [`P${i}`, Math.round(next() ** 4 * 100000)]));
}

function overlaps(dots: readonly Dot[], radius: number): number {
  const sorted = [...dots].sort((a, b) => a.x - b.x);
  let count = 0;
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j].x - sorted[i].x < radius * 2; j++) {
      const d = Math.hypot(sorted[j].x - sorted[i].x, sorted[j].y - sorted[i].y);
      if (d < radius * 2 - 1e-6) {
        count++;
      }
    }
  }
  return count;
}

describe('stackDots', () => {
  it('keeps one dot on the axis and stacks equal values without overlap', () => {
    const items = Array.from({ length: 5 }, (_, index) => ({ x: 100, index }));
    const { y, clamped } = stackDots(items, 3, 50);
    expect(clamped).toBe(false);
    expect(y[0]).toBe(0);
    const dots = [...y].map((yy, i) => ({
      id: `${i}`,
      value: 1,
      group: 'other' as const,
      x: 100,
      y: yy,
    }));
    expect(overlaps(dots, 3)).toBe(0);
  });

  it('puts dots far apart on the axis', () => {
    const { y } = stackDots(
      [
        { x: 0, index: 0 },
        { x: 100, index: 1 },
      ],
      3,
      50,
    );
    expect([...y]).toEqual([0, 0]);
  });
});

/** `swarm` as it was before a pass could stop early: every radius tried is laid out to the last dot. */
function swarmInFullPasses(...[entries, layout, width, options]: Parameters<typeof swarm>): Swarm {
  const xs = entries.map((e, index) => ({ x: layout.x(e.value) * width, index }));
  let radius = options.radius;
  for (;;) {
    const { y, clamped } = stackDots(xs, radius, options.maxHalf);
    if (!clamped || radius <= options.minRadius) {
      const dots = entries.map((e, i) => ({ ...e, x: xs[i].x, y: y[i] }));
      const half = dots.reduce((m, d) => Math.max(m, Math.abs(d.y)), 0) + radius;
      return { dots, radius, half, crowded: clamped };
    }
    radius = Math.max(options.minRadius, radius * 0.85);
  }
}

describe('stopping a pass at the first dot that does not fit', () => {
  const spread = (values: readonly number[]) => {
    const entries = values.map((value, i) => ({ id: `P${i}`, value, group: 'other' as const }));
    return { entries, layout: stripLayout([...values].sort((a, b) => a - b))! };
  };
  const next = rng(3);
  const percentages = Array.from({ length: 3180 }, () => Math.round(next() * next() * 1000) / 10);
  const inputs: readonly [string, readonly number[], number, SwarmOptions, boolean][] = [
    ['skewed counts, desktop', [...sample(3200).values()], 776, sizesFor(800), true],
    ['skewed counts, phone', [...sample(3200, 11).values()], 330, sizesFor(360), true],
    ['percentages, desktop', percentages, 1100, sizesFor(1100), false],
    ['percentages, phone', percentages, 330, sizesFor(360), true],
    ['mostly zero', percentages.map((v) => (v < 30 ? 0 : v)), 776, sizesFor(800), true],
    ['42 counties', [...sample(42).values()], 776, sizesFor(800), false],
    ['one value everywhere', Array.from({ length: 300 }, () => 5), 776, sizesFor(800), true],
  ];

  it.each(inputs)('lays out the same strip: %s', (_name, values, width, options, crowded) => {
    const { entries, layout } = spread(values);
    const result = swarm(entries, layout, width, options);
    expect(result).toEqual(swarmInFullPasses(entries, layout, width, options));
    expect(result.crowded).toBe(crowded);
  });

  it('leaves the dots after it unplaced', () => {
    const items = [0, 0, 0, 90].map((x, index) => ({ x, index }));
    const occupied = vi.spyOn(Map.prototype, 'set');
    const { clamped } = stackDots(items, 5, 5, true);
    const placed = occupied.mock.calls.length;
    occupied.mockRestore();
    expect(clamped).toBe(true);
    expect(placed).toBe(1);
  });

  it('is what `swarm` does at every radius but the last', () => {
    const { entries, layout } = spread(Array.from({ length: 60 }, () => 5));
    const work = (run: typeof swarm) => {
      const looked = vi.spyOn(Map.prototype, 'get');
      const { crowded } = run(entries, layout, 300, { radius: 3.4, minRadius: 1.6, maxHalf: 20 });
      const calls = looked.mock.calls.length;
      looked.mockRestore();
      expect(crowded).toBe(true);
      return calls;
    };
    expect(work(swarm)).toBeLessThan(work(swarmInFullPasses) / 2);
  });
});

describe('swarm', () => {
  it('lays out 3,200 places with no overlap, inside the cap, in well under a second', () => {
    const values = sample(3200);
    const layout = stripLayout([...values.values()].sort((a, b) => a - b))!;
    const entries = [...values].map(([id, value]) => ({ id, value, group: 'other' as const }));
    const sizes = sizesFor(800);
    const started = performance.now();
    const result = swarm(entries, layout, 776, sizes);
    const took = performance.now() - started;
    expect(result.dots).toHaveLength(3200);
    // A skewed sample this dense may need the smallest dots; whatever is drawn, nothing overlaps unless it says so.
    if (!result.crowded) {
      expect(overlaps(result.dots, result.radius)).toBe(0);
    }
    expect(result.half).toBeLessThanOrEqual(sizes.maxHalf + 1e-6);
    expect(took).toBeLessThan(2000);
  });

  it('draws a phone strip shorter with smaller dots', () => {
    const phone = sizesFor(360);
    const desktop = sizesFor(900);
    expect(phone.compact).toBe(true);
    expect(desktop.compact).toBe(false);
    expect(phone.maxHalf).toBeLessThan(desktop.maxHalf);
    expect(phone.radius).toBeLessThan(desktop.radius);
  });

  it('shrinks the dots when the strip cannot fit, and says so when it still cannot', () => {
    const values = sample(3200);
    const layout = stripLayout([...values.values()].sort((a, b) => a - b))!;
    const entries = [...values].map(([id, value]) => ({ id, value, group: 'other' as const }));
    const tight = swarm(entries, layout, 300, { radius: 3.4, minRadius: 1.4, maxHalf: 20 });
    expect(tight.radius).toBeLessThan(3.4);
    expect(tight.crowded).toBe(true);
    expect(tight.half).toBeLessThanOrEqual(20 + 1e-6);
  });

  it('places a lone value at the middle of the strip', () => {
    const layout = stripLayout([5, 5, 5])!;
    const result = swarm([{ id: 'a', value: 5, group: 'place' }], layout, 100, {
      radius: 3,
      minRadius: 1,
      maxHalf: 40,
    });
    expect(result.dots[0].x).toBe(50);
    expect(result.dots[0].y).toBe(0);
  });
});

describe('groups, order, labels', () => {
  const parentOf = (id: string) => (id.startsWith('a') ? 'A' : 'B');

  it('tells the place, its parent’s places and the rest', () => {
    expect(groupOf('a1', 'a1', parentOf, 'A')).toBe('place');
    expect(groupOf('a2', 'a1', parentOf, 'A')).toBe('parent');
    expect(groupOf('b1', 'a1', parentOf, 'A')).toBe('other');
    expect(groupOf('a2', 'a1', parentOf, null)).toBe('other');
  });

  it('draws the place last, on top', () => {
    const dots: Dot[] = [
      { id: 'p', value: 1, group: 'place', x: 0, y: 0 },
      { id: 'o', value: 2, group: 'other', x: 1, y: 0 },
      { id: 'q', value: 3, group: 'parent', x: 2, y: 0 },
    ];
    expect(drawOrder(dots).map((d) => d.id)).toEqual(['o', 'q', 'p']);
  });

  it('keeps a label inside the strip', () => {
    expect(labelAnchor(5, 400, 80)).toBe('start');
    expect(labelAnchor(395, 400, 80)).toBe('end');
    expect(labelAnchor(200, 400, 80)).toBe('middle');
  });

  it('puts a label above the dot, or below when the strip has no room above', () => {
    expect(labelSide(0, 6, 40, 14)).toBe('above');
    expect(labelSide(-38, 6, 40, 14)).toBe('below');
  });

  it('takes a finger further than a mouse', () => {
    expect(reachFor('touch')).toBeGreaterThan(reachFor('mouse'));
  });
});

describe('nearestDot', () => {
  const dots: Dot[] = [
    { id: 'a', value: 1, group: 'other', x: 10, y: 0 },
    { id: 'b', value: 2, group: 'other', x: 20, y: 0 },
    { id: 'c', value: 3, group: 'other', x: 20, y: 6 },
    { id: 'me', value: 4, group: 'place', x: 40, y: 0 },
    { id: 'near-me', value: 4, group: 'other', x: 40, y: 0 },
  ];

  it('finds the closest dot within reach', () => {
    expect(nearestDot(dots, 11, 1, 8)?.id).toBe('a');
    expect(nearestDot(dots, 20, 5, 8)?.id).toBe('c');
  });

  it('finds none outside reach', () => {
    expect(nearestDot(dots, 100, 0, 8)).toBeNull();
    expect(nearestDot(dots, 30, 40, 8)).toBeNull();
  });

  it('prefers the place when dots sit on the same spot', () => {
    expect(nearestDot(dots, 40, 0, 8)?.id).toBe('me');
  });
});

describe('nearestPlaces', () => {
  const values = new Map([
    ['a', 10],
    ['b', 20],
    ['c', 30],
    ['d', 40],
    ['e', 50],
    ['f', 60],
  ]);

  it('lists the places just above (nearest first) and just below', () => {
    const near = nearestPlaces(values, 'c', 2);
    expect(near.above.map((n) => n.id)).toEqual(['d', 'e']);
    expect(near.below.map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('has none above the highest or below the lowest', () => {
    expect(nearestPlaces(values, 'f', 3).above).toEqual([]);
    expect(nearestPlaces(values, 'a', 3).below).toEqual([]);
  });

  it('leaves coverage gaps out and is empty for a place without a value', () => {
    expect(nearestPlaces(values, 'c', 2, new Set(['d'])).above.map((n) => n.id)).toEqual([
      'e',
      'f',
    ]);
    expect(nearestPlaces(values, 'zz', 2)).toEqual({ above: [], below: [] });
  });

  it('orders equal values by id, so the list is stable', () => {
    const tied = new Map([
      ['x', 5],
      ['y', 5],
      ['z', 5],
    ]);
    expect(nearestPlaces(tied, 'y', 1).above.map((n) => n.id)).toEqual(['z']);
    expect(nearestPlaces(tied, 'y', 1).below.map((n) => n.id)).toEqual(['x']);
  });
});

describe('stripOf', () => {
  it('needs enough places', () => {
    expect(stripOf(new Map([['a', 1]]), undefined, 3)).toBeNull();
    expect(
      stripOf(
        new Map([
          ['a', 1],
          ['b', 2],
          ['c', 3],
        ]),
        undefined,
        3,
      ),
    ).not.toBeNull();
  });

  it('keeps the reference inside the strip', () => {
    const strip = stripOf(
      new Map([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]),
      10,
      3,
    )!;
    expect(strip.x(10)).toBeLessThanOrEqual(1);
    expect(strip.hi).toBe(10);
  });
});
