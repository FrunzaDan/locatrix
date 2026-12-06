import { levelSegments, periodTicks } from './dataset-strips';

describe('dataset strips', () => {
  it('marks the last periods as recent', () => {
    const t = periodTicks(['2018', '2019', '2020', '2021', '2022']);
    expect(t.map((x) => x.recent)).toEqual([false, false, true, true, true]);
  });
  it('handles fewer periods than the recent count and none', () => {
    expect(periodTicks(['2022']).every((x) => x.recent)).toBe(true);
    expect(periodTicks([])).toEqual([]);
  });
  it('covers the levels the dataset lists, in the country order', () => {
    const s = levelSegments(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
      ],
      ['c', 'a'],
    );
    expect(s.map((x) => x.covered)).toEqual([true, false, true]);
  });
});
