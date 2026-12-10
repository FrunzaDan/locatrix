import { consecutivePeriods, missingPeriods } from './period-steps';

describe('period steps', () => {
  it('knows consecutive periods in the dataset’s frequency', () => {
    expect(consecutivePeriods('2023', '2024', 'annual')).toBe(true);
    expect(consecutivePeriods('2022', '2024', 'annual')).toBe(false);
    expect(consecutivePeriods('2024-2025', '2025-2026', 'annual')).toBe(true);
    expect(consecutivePeriods('2020-2021', '2024-2025', 'annual')).toBe(false);
    expect(consecutivePeriods('1971-2000', '2021-2050', 'annual')).toBe(false);
    expect(consecutivePeriods('2023-Q4', '2024-Q1', 'quarterly')).toBe(true);
    expect(consecutivePeriods('2023-Q2', '2023-Q4', 'quarterly')).toBe(false);
    expect(consecutivePeriods('2023-12', '2024-01', 'monthly')).toBe(true);
    expect(consecutivePeriods('2023-10', '2023-12', 'monthly')).toBe(false);
    // A snapshot has no frequency; a shape the resolution does not have is not consecutive.
    expect(consecutivePeriods('2011', '2012', 'snapshot')).toBe(false);
    expect(consecutivePeriods('2023-11', '2023-12', 'annual')).toBe(false);
  });

  it('lists the periods the frequency expects between two published ones', () => {
    expect(missingPeriods('2019', '2022', 'annual')).toEqual(['2020', '2021']);
    expect(missingPeriods('2020', '2021', 'annual')).toEqual([]);
    expect(missingPeriods('2020-2021', '2023-2024', 'annual')).toEqual(['2021-2022', '2022-2023']);
    expect(missingPeriods('2023-Q3', '2024-Q2', 'quarterly')).toEqual(['2023-Q4', '2024-Q1']);
    expect(missingPeriods('2023-11', '2024-02', 'monthly')).toEqual(['2023-12', '2024-01']);
  });

  it('expects nothing without a frequency, across shapes, backwards or between long windows', () => {
    expect(missingPeriods('2011', '2021', 'snapshot')).toEqual([]);
    expect(missingPeriods('2019', '2022-2023', 'annual')).toEqual([]);
    expect(missingPeriods('2022', '2019', 'annual')).toEqual([]);
    expect(missingPeriods('1971-2000', '2021-2050', 'annual')).toEqual([]);
    expect(missingPeriods('2023-11', '2024-02', 'annual')).toEqual([]);
  });
});
