import { rankSteps, tabEnterClass, tabTravel } from './compare-motion';
import { RankPoint } from '../../../shared/analytics/rank-history';

const point = (period: string, rank: number): RankPoint => ({ period, rank, of: 40, value: 1 });

describe('tabTravel', () => {
  it('goes from the right to a later tab and from the left to an earlier one', () => {
    expect(tabTravel(0, 2)).toBe('from-right');
    expect(tabTravel(2, 1)).toBe('from-left');
  });
  it('does not travel on a first show or no change', () => {
    expect(tabTravel(null, 1)).toBe('none');
    expect(tabTravel(1, 1)).toBe('none');
  });
  it('maps travel to the enter classes', () => {
    expect(tabEnterClass('from-right')).toBe('lx-enter-right');
    expect(tabEnterClass('from-left')).toBe('lx-enter-left');
    expect(tabEnterClass('none')).toBe('lx-enter-fade');
  });
});

describe('rankSteps', () => {
  it('counts places gained as positive and lost as negative, against the previous ranked period', () => {
    const steps = rankSteps([
      point('2020', 9),
      point('2021', 5),
      point('2023', 8),
      point('2024', 8),
    ]);
    expect(steps.get('2021')).toBe(4);
    expect(steps.get('2023')).toBe(-3);
    expect(steps.get('2024')).toBe(0);
    expect(steps.has('2020')).toBe(false);
  });
  it('makes no step across a break in the series', () => {
    const steps = rankSteps([
      point('2022', 9),
      { ...point('2023', 5), changed: '2023' },
      point('2024', 4),
    ]);
    expect([...steps]).toEqual([['2024', 1]]);
  });
  it('is empty for one or no point', () => {
    expect(rankSteps([point('2020', 1)]).size).toBe(0);
    expect(rankSteps([]).size).toBe(0);
  });
});
