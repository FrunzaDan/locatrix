import { heldFrame, periodShown, prefetchPeriod } from './place-overview-time';

describe('place overview time helpers', () => {
  const periods = ['2024', '2023', '2022'];

  it('prefetches the next newer period', () => {
    expect(prefetchPeriod(periods, '2022')).toBe('2023');
    expect(prefetchPeriod(periods, '2023')).toBe('2024');
  });

  it('prefetches nothing at the latest period or for an unknown one', () => {
    expect(prefetchPeriod(periods, '2024')).toBeUndefined();
    expect(prefetchPeriod(periods, '1999')).toBeUndefined();
    expect(prefetchPeriod(periods, undefined)).toBeUndefined();
    expect(prefetchPeriod([], '2024')).toBeUndefined();
  });

  it('shows the picked period only when it is published', () => {
    expect(periodShown(periods, '2023', '2024')).toBe('2023');
    expect(periodShown(periods, '1999', '2024')).toBe('2024');
    expect(periodShown(periods, undefined, '2024')).toBe('2024');
    expect(periodShown([], '2023', undefined)).toBeUndefined();
  });

  it('holds the last frame of the same indicator while the next loads', () => {
    const last = { key: 'a/b', n: 1 };
    expect(heldFrame(null, last, 'a/b')).toBe(last);
    expect(heldFrame({ key: 'a/b', n: 2 }, last, 'a/b')?.n).toBe(2);
  });

  it('drops the held frame when the indicator changes or there is none', () => {
    expect(heldFrame(null, { key: 'a/b' }, 'c/d')).toBeNull();
    expect(heldFrame(null, undefined, 'a/b')).toBeNull();
    expect(heldFrame(null, { key: 'a/b' }, null)).toBeNull();
  });
});
