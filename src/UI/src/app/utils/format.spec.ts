import { formatUtcDate } from './format';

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
