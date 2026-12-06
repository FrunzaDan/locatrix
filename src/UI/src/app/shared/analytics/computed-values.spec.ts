import { percentChange, percentChanges } from './computed-values';

describe('computed values (ADR-0030)', () => {
  it('computes the % change as (b − a) / a × 100', () => {
    expect(percentChange(200, 250)).toBe(25);
    expect(percentChange(200, 150)).toBe(-25);
    expect(percentChange(0.5, 0.5)).toBe(0);
  });

  it('has no % change from a base of 0 or below', () => {
    expect(percentChange(0, 10)).toBeNull();
    expect(percentChange(-4, 2)).toBeNull();
    expect(percentChange(Number.NaN, 2)).toBeNull();
  });

  it('computes each place’s change and counts the places left out, by reason', () => {
    const from = new Map([
      ['A', 100],
      ['B', 0],
      ['C', 50],
      ['D', 10],
      ['G', 5],
    ]);
    const to = new Map([
      ['A', 110],
      ['B', 7],
      ['E', 3],
      ['D', 5],
      ['G', 6],
    ]);
    const result = percentChanges(from, to, new Set(['G']));
    expect([...result.values]).toEqual([
      ['A', 10],
      ['D', -50],
    ]);
    // C has no later value, E no earlier one; G is a coverage gap reported elsewhere.
    expect(result.missing).toBe(2);
    expect(result.nonPositiveBase).toBe(1);
  });
});
