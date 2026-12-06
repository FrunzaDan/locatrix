import { daysAgo, meterFill, recentChangeIcon, relativeDate } from './place-motion';

describe('place-motion', () => {
  const now = new Date('2026-12-06T15:00:00Z');

  it('counts whole UTC days back', () => {
    expect(daysAgo('2026-12-06', now)).toBe(0);
    expect(daysAgo('2026-12-05', now)).toBe(1);
    expect(daysAgo('2026-12-07', now)).toBe(-1);
    expect(daysAgo('nope', now)).toBeNull();
  });

  it('words a date relative to now', () => {
    expect(relativeDate('2026-12-06', now, 'en')).toBe('today');
    expect(relativeDate('2026-12-05', now, 'en')).toBe('yesterday');
    expect(relativeDate('2026-11-29', now, 'en')).toBe('7 days ago');
    expect(relativeDate('2026-11-15', now, 'en')).toBe('3 weeks ago');
    expect(relativeDate('2026-08-06', now, 'en')).toBe('4 months ago');
    expect(relativeDate('2023-12-06', now, 'en')).toBe('3 years ago');
    expect(relativeDate('2027-01-01', now, 'en')).toBeNull();
    expect(relativeDate('x', now, 'en')).toBeNull();
  });

  it('picks an icon per kind of change', () => {
    expect(recentChangeIcon('added')).toBe('add_circle');
    expect(recentChangeIcon('changed')).toBe('update');
    expect(recentChangeIcon('removed')).toBe('delete');
    expect(recentChangeIcon('current')).toBe('schedule');
  });

  it('clamps the meter fill', () => {
    expect(meterFill(87)).toBeCloseTo(0.87);
    expect(meterFill(120)).toBe(1);
    expect(meterFill(-3)).toBe(0);
    expect(meterFill(null)).toBeNull();
    expect(meterFill(NaN)).toBeNull();
  });
});
