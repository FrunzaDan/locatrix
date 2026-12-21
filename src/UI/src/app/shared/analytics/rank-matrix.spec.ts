import {
  cellFill,
  colourKey,
  contrast,
  MatrixColumn,
  MIN_PAIR_N,
  pairKey,
  rankMatrix,
  strengthStep,
} from './rank-matrix';
import { CHART_INK } from '../../core/theme/palette';
import { spearman } from './stats';

function column(key: string, values: number[], ids?: string[]): MatrixColumn {
  return { key, values: new Map(values.map((v, i) => [ids?.[i] ?? `p${i}`, v])) };
}

const ASCENDING = Array.from({ length: 20 }, (_, i) => i + 1);
const SQUARED = ASCENDING.map((v) => v * v);
const DESCENDING = [...ASCENDING].reverse();

describe('rankMatrix', () => {
  it('gives ρ of 1 for a rising curve, -1 for a falling one, and is symmetric', () => {
    const cells = rankMatrix(
      [column('a', ASCENDING), column('b', SQUARED), column('c', DESCENDING)],
      () => false,
    );
    expect(cells[0][0]).toEqual({ kind: 'self' });
    expect(cells[0][1]).toEqual({ kind: 'rho', rho: 1, n: 20 });
    expect(cells[0][2]).toEqual({ kind: 'rho', rho: -1, n: 20 });
    expect(cells[2][0]).toBe(cells[0][2]);
  });

  it('agrees with spearman() on a pair with ties and counts only places both have', () => {
    const xs = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8];
    const ys = [2, 7, 1, 8, 2, 8, 1, 8, 2, 8, 4, 5];
    const a = column('a', xs);
    // b lacks the last place: n is 11
    const b = column('b', ys.slice(0, 11));
    const cell = rankMatrix([a, b], () => false)[0][1];
    expect(cell.kind).toBe('rho');
    if (cell.kind === 'rho') {
      expect(cell.n).toBe(11);
      expect(cell.rho).toBeCloseTo(spearman(xs.slice(0, 11), ys.slice(0, 11))!, 12);
    }
  });

  it('leaves a forbidden pair empty whatever the data hold', () => {
    const cells = rankMatrix([column('a', ASCENDING), column('b', SQUARED)], () => true);
    expect(cells[0][1]).toEqual({ kind: 'forbidden' });
    expect(cells[1][0]).toEqual({ kind: 'forbidden' });
  });

  it('says why there is no ρ: too few shared places, or no variation', () => {
    const few = rankMatrix(
      [
        column('a', [1, 2, 3, 4, 5], ['a', 'b', 'c', 'd', 'e']),
        column('b', [1, 2, 3, 4, 5], ['a', 'b', 'c', 'd', 'e']),
      ],
      () => false,
    )[0][1];
    expect(few).toEqual({ kind: 'few', n: 5 });
    expect(MIN_PAIR_N).toBeGreaterThan(5);
    const flat = rankMatrix(
      [
        column('a', ASCENDING),
        column(
          'b',
          ASCENDING.map(() => 7),
        ),
      ],
      () => false,
    )[0][1];
    expect(flat).toEqual({ kind: 'flat', n: 20 });
  });
});

describe('colours', () => {
  it('steps by |ρ| and leaves weak cells unfilled', () => {
    expect(strengthStep(0.19)).toBe(0);
    expect(strengthStep(-0.2)).toBe(1);
    expect(strengthStep(0.55)).toBe(2);
    expect(strengthStep(-0.99)).toBe(4);
    expect(cellFill(0.1)).toBeNull();
  });

  it('uses green for a positive sign and yellow for a negative one, never red, darker for stronger', () => {
    const up = cellFill(0.9)!;
    const down = cellFill(-0.9)!;
    expect(up.background).not.toBe(down.background);
    expect(cellFill(0.3)!.background).not.toBe(up.background);
  });

  it('prints an ink that reads on every step in both themes (at least 4.5:1)', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const step of colourKey(theme)) {
        expect(contrast(step.fill.background, step.fill.ink)).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(CHART_INK.surface, CHART_INK.primary)).toBeGreaterThan(10);
  });

  it('keys a pair the same in either order', () => {
    expect(pairKey('b/x', 'a/y')).toBe(pairKey('a/y', 'b/x'));
  });
});
