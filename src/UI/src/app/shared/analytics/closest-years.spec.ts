import { closestPair, closestTo } from './closest-years';

describe('closest years (ADR-0101)', () => {
  it('takes the newest year both have', () => {
    expect(closestPair(['2025', '2021', '2011'], ['2024', '2021', '2011'])).toEqual({
      x: '2021',
      y: '2021',
    });
  });

  it('without a common year takes the pair the fewest years apart, the newest of equals', () => {
    expect(closestPair(['2021', '2011'], ['2026', '2023', '2013'])).toEqual({
      x: '2021',
      y: '2023',
    });
    expect(closestPair(['2020'], ['2022', '2018'])).toEqual({ x: '2020', y: '2022' });
    expect(closestPair(['2022', '2018'], ['2020'])).toEqual({ x: '2022', y: '2020' });
  });

  it('counts a quarter as its year, the last one of the list first', () => {
    expect(closestPair(['2025-Q2', '2025-Q1', '2024-Q4'], ['2025'])).toEqual({
      x: '2025-Q2',
      y: '2025',
    });
    expect(closestTo(['2025-Q2', '2025-Q1', '2024-Q4', '2024-Q3'], '2024')).toBe('2024-Q4');
  });

  it('has none without periods', () => {
    expect(closestPair([], ['2025'])).toBeNull();
    expect(closestPair(['2025'], [])).toBeNull();
    expect(closestTo([], '2025')).toBeNull();
  });
});
