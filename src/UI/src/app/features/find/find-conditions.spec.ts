import {
  findPlaces,
  IndicatorValues,
  mostRestrictive,
  outcome,
  conditionTest,
  sortRows,
  tenthCutoff,
} from './find-conditions';
import { FindCondition } from './find-query';

const data = (
  values: Record<string, number>,
  countryValue?: number,
  others: Record<string, number> = {},
): IndicatorValues => ({
  period: '2024',
  values: new Map(Object.entries(values)),
  countryValue,
  valueOf: (id) => others[id] ?? values[id],
});

const cond = (op: FindCondition['op'], value?: number): FindCondition => ({
  datasetId: 'xx-a',
  indicatorId: 'v',
  op,
  ...(value === undefined ? {} : { value }),
});

describe('find-conditions', () => {
  it('cuts the highest and lowest tenth at the ⌈n/10⌉-th value from each end', () => {
    const values = Array.from({ length: 25 }, (_, i) => i + 1); // 1…25: ⌈2.5⌉ = 3 places per tenth
    expect(tenthCutoff(values, 'top')).toBe(23);
    expect(tenthCutoff(values, 'bottom')).toBe(3);
    expect(tenthCutoff([7], 'top')).toBe(7);
    expect(tenthCutoff([], 'top')).toBeUndefined();
  });

  it('tests a number, the country, the parent and the tenths', () => {
    const d = data({ A: 10, B: 4 }, 6, { P: 8 });
    const a = { id: 'A', parentId: 'P' };
    const b = { id: 'B', parentId: 'P' };
    const test = (c: FindCondition, p: { id: string; parentId?: string }) =>
      outcome(c, conditionTest(c, d), d, p);
    expect(test(cond('gt', 5), a)).toBe(true);
    expect(test(cond('gt', 10), a)).toBe(false);
    expect(test(cond('lt', 5), b)).toBe(true);
    expect(test(cond('gt-country'), a)).toBe(true);
    expect(test(cond('lt-country'), a)).toBe(false);
    expect(test(cond('gt-parent'), a)).toBe(true);
    expect(test(cond('lt-parent'), b)).toBe(true);
    expect(test(cond('top-tenth'), a)).toBe(true);
    expect(test(cond('top-tenth'), b)).toBe(false);
    expect(test(cond('bottom-tenth'), b)).toBe(true);
  });

  it('cannot tell without a value, a country value or a parent', () => {
    const d = data({ A: 10 });
    expect(outcome(cond('gt', 1), conditionTest(cond('gt', 1), d), d, { id: 'Z' })).toBeNull();
    expect(
      outcome(cond('gt-country'), conditionTest(cond('gt-country'), d), d, { id: 'A' }),
    ).toBeNull();
    expect(
      outcome(cond('gt-parent'), conditionTest(cond('gt-parent'), d), d, { id: 'A' }),
    ).toBeNull();
  });

  it('joins conditions with "and": a failure wins over a missing value', () => {
    const places = [{ id: 'A' }, { id: 'B' }, { id: 'C' }, { id: 'D' }];
    const first = data({ A: 10, B: 10, C: 1, D: 10 });
    const second = data({ A: 5, B: 1, C: 5 });
    const result = findPlaces(places, [cond('gt', 5), cond('gt', 2)], [first, second]);
    expect(result.matches).toEqual(['A']);
    expect(result.outcomes.get('B')).toBe(false);
    expect(result.outcomes.get('C')).toBe(false);
    expect(result.outcomes.get('D')).toBeNull();
    expect(result.unknown).toEqual(['D']);
    expect(result.metAlone).toEqual([3, 2]);
    // Without the first, A and C meet the second; without the second, A, B and D meet the first.
    expect(result.withoutIt).toEqual([2, 3]);
  });

  it('is met by every place without conditions', () => {
    const result = findPlaces([{ id: 'A' }, { id: 'B' }], [], []);
    expect(result.matches).toEqual(['A', 'B']);
    expect(result.unknown).toEqual([]);
  });

  it('names the condition that leaves out the most places', () => {
    expect(mostRestrictive({ metAlone: [4, 1, 1], withoutIt: [0, 2, 3] })).toEqual({
      index: 1,
      met: 1,
      without: 2,
    });
    expect(mostRestrictive({ metAlone: [0], withoutIt: [0] })).toEqual({
      index: 0,
      met: 0,
      without: null,
    });
    expect(mostRestrictive({ metAlone: [], withoutIt: [] })).toBeNull();
  });

  it('sorts by name, parent or value, places without a value last', () => {
    const rows = [
      { name: 'Beta', parentName: 'North', values: [2] },
      { name: 'Alpha', parentName: 'South', values: [undefined] },
      { name: 'Gamma', parentName: 'North', values: [9] },
    ];
    const cmp = (a: string, b: string) => a.localeCompare(b);
    const names = (r: readonly { name: string }[]) => r.map((x) => x.name);
    expect(names(sortRows(rows, 'name', false, cmp))).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(names(sortRows(rows, 'parent', false, cmp))).toEqual(['Beta', 'Gamma', 'Alpha']);
    expect(names(sortRows(rows, 0, true, cmp))).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(names(sortRows(rows, 0, false, cmp))).toEqual(['Beta', 'Gamma', 'Alpha']);
    const far = [{ ...rows[0], km: 12 }, rows[1], { ...rows[2], km: 3 }];
    expect(names(sortRows(far, 'distance', false, cmp))).toEqual(['Gamma', 'Beta', 'Alpha']);
    expect(names(sortRows(far, 'distance', true, cmp))).toEqual(['Beta', 'Gamma', 'Alpha']);
  });
});
