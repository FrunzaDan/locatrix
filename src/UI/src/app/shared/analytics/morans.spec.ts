import { MORANS_FIXTURE } from '../../testing/analytics-fixtures';
import {
  categoryOf,
  erfc,
  localMoran,
  moransI,
  MoranInput,
  mulberry32,
  PERMUTATIONS,
  quadrantOf,
  seedOf,
  twoSidedNormalP,
} from './morans';

/** The shared fixture (ADR-0086) as the browser reads a clusters file: sorted ids, neighbours by index. */
function fixtureInput(): MoranInput {
  const ids: string[] = [...MORANS_FIXTURE.ids];
  const at = new Map<string, number>(ids.map((id, i) => [id, i]));
  const neighbours = ids.map((id) =>
    (MORANS_FIXTURE.neighbours[id as keyof typeof MORANS_FIXTURE.neighbours] as readonly string[])
      .map((n) => at.get(n)!)
      .sort((a, b) => a - b),
  );
  const values = new Map<string, number>();
  for (const [id, v] of Object.entries(MORANS_FIXTURE.values)) {
    if (v !== null) {
      values.set(id, v);
    }
  }
  return { ids, neighbours, values };
}

describe('moransI', () => {
  const expected = MORANS_FIXTURE.expected;

  it('reproduces the shared fixture to 1e-9 (the C# step computes the same numbers)', () => {
    const r = moransI(fixtureInput())!;
    expect(r.ids).toEqual([...expected.counted]);
    expect(r.n).toBe(expected.n);
    expect(Math.abs(r.moransI - expected.moransI)).toBeLessThan(1e-9);
    expect(Math.abs(r.expectedI - expected.expectedI)).toBeLessThan(1e-9);
    expect(Math.abs(r.variance - expected.variance)).toBeLessThan(1e-9);
    expect(Math.abs(r.zScore - expected.zScore)).toBeLessThan(1e-9);
    expect(Math.abs(r.pValue - expected.pValue)).toBeLessThan(1e-9);
  });

  it('gives the fixture spatial lags and local I', () => {
    const r = moransI(fixtureInput())!;
    r.ids.forEach((id, i) => {
      const key = id as keyof typeof expected.spatialLag;
      expect(Math.abs(r.lag[i] - expected.spatialLag[key])).toBeLessThan(1e-9);
      expect(Math.abs(r.localI[i] - expected.localI[key])).toBeLessThan(1e-9);
    });
  });

  it('counts the places left out: E has no value, H is an island', () => {
    const r = moransI(fixtureInput())!;
    expect(r.noValue).toBe(1);
    expect(r.noNeighbour).toBe(1);
  });

  it('is null for fewer than three counted places or no spread', () => {
    const input = fixtureInput();
    expect(
      moransI({
        ...input,
        values: new Map([
          ['A', 1],
          ['B', 2],
        ]),
      }),
    ).toBeNull();
    expect(
      moransI({ ...input, values: new Map(input.ids.map((id) => [id, 5] as const)) }),
    ).toBeNull();
  });

  it('agrees with the mean of the local I (row-standardised weights: I = Σ I_i / N)', () => {
    const r = moransI(fixtureInput())!;
    const meanLocal = r.localI.reduce((s, v) => s + v, 0) / r.n;
    expect(Math.abs(meanLocal - r.moransI)).toBeLessThan(1e-12);
  });
});

describe('erfc and the normal p', () => {
  it('matches known values', () => {
    expect(erfc(0)).toBe(1);
    expect(Math.abs(erfc(0.5) - 0.4795001221869535)).toBeLessThan(1e-14);
    expect(Math.abs(erfc(1) - 0.15729920705028513)).toBeLessThan(1e-14);
    expect(Math.abs(erfc(2.5) - 0.000406952017444959)).toBeLessThan(1e-15);
    expect(Math.abs(erfc(3) - 2.209049699858544e-5) / 2.209049699858544e-5).toBeLessThan(1e-10);
    expect(Math.abs(erfc(5) - 1.5374597944280349e-12) / 1.5374597944280349e-12).toBeLessThan(1e-10);
    expect(Math.abs(erfc(-1) - (2 - 0.15729920705028513))).toBeLessThan(1e-14);
  });

  it('gives the two-sided p of z = 1.96 and 2.576', () => {
    expect(twoSidedNormalP(1.959963984540054)).toBeCloseTo(0.05, 12);
    expect(twoSidedNormalP(-2.5758293035489)).toBeCloseTo(0.01, 12);
  });
});

describe('seeded generator', () => {
  it('repeats its sequence for a seed and stays in [0, 1)', () => {
    const a = mulberry32(seedOf('xx-a/a|2024|nuts3'));
    const b = mulberry32(seedOf('xx-a/a|2024|nuts3'));
    const values = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(values);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('hashes different keys to different seeds', () => {
    expect(seedOf('xx-a/a|2024|nuts3')).not.toBe(seedOf('xx-a/a|2023|nuts3'));
    expect(seedOf('')).toBe(0x811c9dc5);
  });
});

describe('localMoran', () => {
  it('gives each counted place its quadrant, lag and a pseudo p in (0, 1], the same for the same seed', () => {
    const r = moransI(fixtureInput())!;
    const first = localMoran(r, mulberry32(42));
    const again = localMoran(r, mulberry32(42));
    expect(again).toEqual(first);
    expect(first.map((p) => p.id)).toEqual([...MORANS_FIXTURE.expected.counted]);
    for (const p of first) {
      expect(p.pseudoP).toBeGreaterThanOrEqual(1 / (PERMUTATIONS + 1));
      expect(p.pseudoP).toBeLessThanOrEqual(0.5 + 1 / (PERMUTATIONS + 1));
    }
    expect(first.find((p) => p.id === 'G')!.quadrant).toBe('high-high');
    expect(first.find((p) => p.id === 'A')!.quadrant).toBe('low-low');
    expect(first.find((p) => p.id === 'D')!.quadrant).toBe('high-low');
  });

  it('gives a two-block grid a high I, the west edge of a gradient a Low–Low cluster, a checkerboard a negative I', () => {
    // A 10 × 10 grid (rook neighbours): the left half low, the right half high.
    const side = 10;
    const ids = Array.from({ length: side * side }, (_, i) => `P${String(i).padStart(3, '0')}`);
    const neighbours = ids.map((_, i) => {
      const r = Math.floor(i / side);
      const c = i % side;
      return [
        r > 0 ? i - side : -1,
        c > 0 ? i - 1 : -1,
        c < side - 1 ? i + 1 : -1,
        r < side - 1 ? i + side : -1,
      ].filter((j) => j >= 0);
    });
    const halves = new Map(ids.map((id, i) => [id, i % side < side / 2 ? 1 : 10] as const));
    const clustered = moransI({ ids, neighbours, values: halves })!;
    expect(clustered.moransI).toBeGreaterThan(0.7);
    expect(clustered.pValue).toBeLessThan(1e-6);
    // A gradient from west to east: a place near the west edge sits among low values.
    const gradient = new Map(ids.map((id, i) => [id, i % side] as const));
    const smooth = moransI({ ids, neighbours, values: gradient })!;
    const local = localMoran(smooth, mulberry32(seedOf('grid')));
    const west = local.find((p) => p.id === 'P051')!;
    expect(west.quadrant).toBe('low-low');
    expect(categoryOf(west, 0.01)).toBe('low-low');
    const middle = local.find((p) => p.id === 'P054')!;
    expect(categoryOf(middle, 0.05)).toBe('not-significant');
    const board = new Map(
      ids.map((id, i) => [id, (Math.floor(i / side) + (i % side)) % 2 === 0 ? 1 : 10] as const),
    );
    const checker = moransI({ ids, neighbours, values: board })!;
    expect(checker.moransI).toBeLessThan(-0.9);
  });

  it('runs 999 permutations for 3,181 places in well under a second', () => {
    // A municipality-sized level: 3,181 places on a 57 × 56 grid with queen neighbours (up to 8) and random values.
    const cols = 57;
    const count = 3181;
    const ids = Array.from({ length: count }, (_, i) => `L${i}`);
    const neighbours = ids.map((_, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const list: number[] = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const j = (r + dr) * cols + (c + dc);
          if ((dr || dc) && c + dc >= 0 && c + dc < cols && j >= 0 && j < count) {
            list.push(j);
          }
        }
      }
      return list;
    });
    const random = mulberry32(7);
    const values = new Map(ids.map((id) => [id, random() * 100] as const));
    const started = performance.now();
    const result = moransI({ ids, neighbours, values })!;
    const local = localMoran(result, mulberry32(seedOf('lau')));
    const elapsed = performance.now() - started;
    console.info(
      `localMoran: ${count} places × ${PERMUTATIONS} permutations in ${elapsed.toFixed(0)} ms`,
    );
    expect(local.length).toBe(count);
    // Random values: the folded pseudo p looks at the nearer tail, so about 2 × 5 % of places come out at p ≤ 0.05.
    const significant = local.filter((p) => p.pseudoP <= 0.05).length / count;
    expect(significant).toBeGreaterThan(0.07);
    expect(significant).toBeLessThan(0.13);
    expect(elapsed).toBeLessThan(3000);
  });
});

describe('quadrantOf', () => {
  it('counts zero as low', () => {
    expect(quadrantOf(1, 1)).toBe('high-high');
    expect(quadrantOf(0, 0)).toBe('low-low');
    expect(quadrantOf(1, -1)).toBe('high-low');
    expect(quadrantOf(-1, 1)).toBe('low-high');
  });
});
