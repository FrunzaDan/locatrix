import {
  partialCorrelation,
  rSquaredTwoPredictors,
  spearman,
} from '../../../shared/analytics/stats';
import { explain, explainVerdict, solve } from './explain-model';

/** A fixed pseudo-random sequence (linear congruential), so the cases are the same on every run. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function series(n: number, seed: number): number[] {
  const next = generator(seed);
  return Array.from({ length: n }, () => next());
}

describe('explain-model', () => {
  it('solves a small system by hand', () => {
    // 2a + b = 5, a + 3b = 10 → a = 1, b = 3.
    const x = solve(
      [
        [2, 1],
        [1, 3],
      ],
      [5, 10],
    )!;
    expect(x[0]).toBeCloseTo(1, 12);
    expect(x[1]).toBeCloseTo(3, 12);
    expect(
      solve(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });

  it('with one X: its partial ρ is Spearman ρ and R² is ρ²', () => {
    const x = series(40, 1);
    const y = x.map((v, i) => v + series(40, 2)[i]);
    const result = explain({ y, xs: [x] });
    const rho = spearman(x, y)!;
    expect(result.status).toBe('ok');
    expect(result.n).toBe(40);
    expect(result.terms[0].rho).toBeCloseTo(rho, 10);
    expect(result.terms[0].partial).toBeCloseTo(rho, 10);
    expect(result.rSquared).toBeCloseTo(rho * rho, 10);
    expect(result.terms[0].step).toBeCloseTo(rho * rho, 10);
    expect(result.terms[0].drop).toBeCloseTo(rho * rho, 10);
  });

  it('with two X: the partial ρ and R² of the three-correlation formulas', () => {
    const a = series(50, 3);
    const b = a.map((v, i) => v + 2 * series(50, 4)[i]);
    const y = a.map((v, i) => v - b[i] / 3 + series(50, 5)[i]);
    const result = explain({ y, xs: [a, b] });
    const rya = spearman(y, a)!;
    const ryb = spearman(y, b)!;
    const rab = spearman(a, b)!;
    expect(result.terms[0].partial).toBeCloseTo(partialCorrelation(rya, rab, ryb)!, 10);
    expect(result.terms[1].partial).toBeCloseTo(partialCorrelation(ryb, rab, rya)!, 10);
    expect(result.rSquared).toBeCloseTo(rSquaredTwoPredictors(rya, rab, ryb)!, 10);
    // Steps grow in the order chosen and each drop is what the other alone leaves.
    expect(result.terms[0].step).toBeCloseTo(rya * rya, 10);
    expect(result.terms[1].step).toBeCloseTo(result.rSquared!, 10);
    expect(result.terms[1].drop).toBeCloseTo(result.rSquared! - rya * rya, 10);
  });

  it('a control enters every model and gives the base R²', () => {
    const c = series(60, 6);
    const x = c.map((v, i) => v + series(60, 7)[i] / 4);
    const y = c.map((v, i) => v + series(60, 8)[i]);
    const result = explain({ y, xs: [x], controls: [c] });
    const ryc = spearman(y, c)!;
    expect(result.base).toBeCloseTo(ryc * ryc, 10);
    expect(result.terms[0].partial).toBeCloseTo(
      partialCorrelation(spearman(y, x)!, spearman(x, c)!, ryc)!,
      10,
    );
  });

  it('an X that repeats one before it is a notice, not NaN', () => {
    const a = series(40, 9);
    const twice = a.map((v) => 2 * v + 1);
    const y = series(40, 10);
    const result = explain({ y, xs: [a, twice] });
    expect(result.status).toBe('collinear');
    expect(result.collinear).toEqual([1]);
    expect(result.terms.every((t) => t.partial === null)).toBe(true);
  });

  it('an X that does not vary is a notice', () => {
    const y = series(40, 11);
    const result = explain({ y, xs: [series(40, 12), y.map(() => 3)] });
    expect(result.status).toBe('constant');
    expect(result.constant).toEqual([1]);
    expect(result.constantY).toBe(false);
  });

  it('a Y that does not vary is said, not an empty list', () => {
    const x = series(40, 12);
    const result = explain({ y: x.map(() => 0), xs: [x] });
    expect(result.status).toBe('constant');
    expect(result.constantY).toBe(true);
    expect(result.constant).toEqual([]);
  });

  it('uses only places with every value and refuses too few', () => {
    const x = series(40, 13);
    const y: (number | null)[] = series(40, 14);
    y[0] = null;
    expect(explain({ y, xs: [x] }).n).toBe(39);
    expect(explain({ y, xs: [x], minPlaces: 45 }).status).toBe('too-few');
  });

  it('within parents: a pattern across parents that reverses inside each is seen as it is inside', () => {
    // Two parents; across them X and Y rise together (B is higher on both), inside each Y falls as X rises.
    const x: number[] = [];
    const y: number[] = [];
    const groups: string[] = [];
    for (const [g, shift] of [
      ['A', 0],
      ['B', 100],
    ] as const) {
      for (let i = 0; i < 20; i++) {
        x.push(shift + i);
        y.push(shift + 20 - i);
        groups.push(g);
      }
    }
    expect(explain({ y, xs: [x] }).terms[0].rho!).toBeGreaterThan(0.4);
    const within = explain({ y, xs: [x], groups });
    expect(within.terms[0].rho!).toBeCloseTo(-1, 10);
    expect(explainVerdict(within.terms[0])).toBe('keeps');
  });

  it('words a partial ρ: keeps, turns, loses or never had a link', () => {
    expect(explainVerdict({ rho: 0.5, partial: 0.3, step: null, drop: null })).toBe('keeps');
    expect(explainVerdict({ rho: 0.5, partial: -0.3, step: null, drop: null })).toBe('turns');
    expect(explainVerdict({ rho: 0.5, partial: 0.05, step: null, drop: null })).toBe('loses');
    expect(explainVerdict({ rho: 0.05, partial: -0.3, step: null, drop: null })).toBe('keeps');
    expect(explainVerdict({ rho: 0.02, partial: 0.02, step: null, drop: null })).toBe('none');
    expect(explainVerdict({ rho: -0.09, partial: 0.05, step: null, drop: null })).toBe('none');
    expect(explainVerdict({ rho: null, partial: null, step: null, drop: null })).toBe('none');
  });
});
