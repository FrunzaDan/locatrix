import { formatDelta, formatPeriod, formatRank, formatUtcDate, formatValue } from './format';

describe('formatUtcDate', () => {
  afterEach(() => {
    $localize.locale = undefined;
  });

  it('writes a calendar date in words, and a time stamp with its UTC time', () => {
    expect(formatUtcDate('2008-01-01')).toBe('1 Jan 2008');
    expect(formatUtcDate('1977-03-04T19:21:54Z')).toBe('4 Mar 1977, 19:21 UTC');
  });

  it('reads the date in UTC, so a late-evening time stamp keeps its day', () => {
    expect(formatUtcDate('2024-12-31T23:59:00Z')).toBe('31 Dec 2024, 23:59 UTC');
    expect(formatUtcDate('2024-12-31T23:30:00-02:00')).toBe('1 Jan 2025, 01:30 UTC');
  });

  it('follows the build’s language', () => {
    $localize.locale = 'ro';
    expect(formatUtcDate('2008-01-01')).toBe('1 ian. 2008');
    expect(formatUtcDate('1977-03-04T19:21:54Z')).toBe('4 mar. 1977, 19:21 UTC');
  });

  it('returns text that is not a date as it is', () => {
    expect(formatUtcDate('soon')).toBe('soon');
    expect(formatUtcDate('')).toBe('');
  });
});

describe('format', () => {
  it('formats periods', () => {
    expect(formatPeriod('2026-06')).toBe('Jun 2026');
    expect(formatPeriod('2024')).toBe('2024');
    expect(formatPeriod('2024-Q2')).toBe('Q2 2024');
  });

  it('formats values with units', () => {
    expect(formatValue(3.2, 'percent', 2)).toBe('3.20 %');
    expect(formatValue(555957, 'persons')).toBe('555,957 people');
    expect(formatValue(1, 'persons')).toBe('1 person');
    expect(formatValue(undefined, 'persons')).toBe('–');
  });

  it('formats ranks with English ordinals and says what rank 1 is', () => {
    expect(formatRank(1, 42)).toBe('highest of 42');
    expect(formatRank(2, 42)).toBe('2nd highest of 42');
    expect(formatRank(3, 42)).toBe('3rd highest of 42');
    expect(formatRank(11, 42)).toBe('11th highest of 42');
    expect(formatRank(22, 42)).toBe('22nd highest of 42');
    expect(formatRank(null, 42)).toBe('–');
    expect(formatRank(3002, 3181)).toBe('3,002nd highest of 3,181');
    expect(formatRank(1, 42, 'best')).toBe('best of 42');
    expect(formatRank(5, 42, 'best')).toBe('5th best of 42');
  });

  it('formats signed deltas', () => {
    expect(formatDelta(1.234, '%')).toBe('+1.2 %');
    expect(formatDelta(-0.4, 'pp')).toBe('−0.4 pp');
  });
});
