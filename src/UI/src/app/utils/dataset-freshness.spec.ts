import { isRecentVersion } from './dataset-freshness';

describe('isRecentVersion', () => {
  const now = new Date('2026-12-06T12:00:00Z');

  it('is true for a version a few days old', () => {
    expect(isRecentVersion('20261201-abc', now)).toBe(true);
  });
  it('is false for an old version', () => {
    expect(isRecentVersion('20260601-abc', now)).toBe(false);
  });
  it('is false for a version without a date or in the future', () => {
    expect(isRecentVersion('latest', now)).toBe(false);
    expect(isRecentVersion(null, now)).toBe(false);
    expect(isRecentVersion('20270101-abc', now)).toBe(false);
  });
  it('honours the day window', () => {
    expect(isRecentVersion('20261120-abc', now, 10)).toBe(false);
    expect(isRecentVersion('20261120-abc', now, 30)).toBe(true);
  });
});
