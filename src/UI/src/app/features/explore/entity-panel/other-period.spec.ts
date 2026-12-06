import { FlaggedPoint } from '../../../shared/analytics/flags';
import { otherPeriodWithValue } from './other-period';

describe('otherPeriodWithValue', () => {
  const points: FlaggedPoint[] = [
    { period: '2019', value: 5 },
    { period: '2020', value: 7 },
    { period: '2021', value: Number.NaN },
  ];

  it('suggests the latest other period with a value that the page offers', () => {
    expect(otherPeriodWithValue(points, '2021', ['2021', '2020', '2019'])).toBe('2020');
  });

  it('skips periods the page does not offer, the shown one and non-values', () => {
    expect(otherPeriodWithValue(points, '2020', ['2020', '2021'])).toBeNull();
    expect(otherPeriodWithValue(points, '2021', ['2019'])).toBe('2019');
  });

  it('suggests nothing without points', () => {
    expect(otherPeriodWithValue([], '2021', ['2021'])).toBeNull();
  });
});
