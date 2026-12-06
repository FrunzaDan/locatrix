import { OverlayFeature, OverlayInfo } from '../../interfaces/catalog';
import {
  formatOverlayTimes,
  inYear,
  overlayYear,
  overlayYears,
  parseOverlayTimes,
  yearFilter,
} from './overlay-time';

function info(period: string, time = true): OverlayInfo {
  return {
    id: 'fires',
    period,
    time: time ? { property: 'date', resolution: 'year' } : undefined,
  } as unknown as OverlayInfo;
}

function feature(date: unknown): OverlayFeature {
  return {
    type: 'Feature',
    id: 'a',
    properties: { id: 'a', name: 'A', date },
    geometry: { type: 'Point', coordinates: [0, 0] },
  } as unknown as OverlayFeature;
}

describe('overlay time', () => {
  it('lists the years of the period, latest first', () => {
    expect(overlayYears(info('2001–2004'))).toEqual(['2004', '2003', '2002', '2001']);
    expect(overlayYears(info('2025'))).toEqual(['2025']);
    expect(overlayYears(info('2001-2002'))).toEqual(['2002', '2001']);
  });

  it('has no years without time or with a period that is not years', () => {
    expect(overlayYears(info('2001–2004', false))).toEqual([]);
    expect(overlayYears(info('as of 2025-02-06'))).toEqual([]);
  });

  it('shows the year asked for when the overlay has it, else the latest', () => {
    const years = ['2025', '2024'];
    expect(overlayYear(years, '2024')).toBe('2024');
    expect(overlayYear(years, '1999')).toBe('2025');
    expect(overlayYear(years, undefined)).toBe('2025');
    expect(overlayYear([], '2024')).toBeNull();
  });

  it('reads and writes otime, skipping what is not overlay:year', () => {
    const times = parseOverlayTimes('fires:2019,bad,quakes:20x5,quakes:2005,:2001');
    expect([...times]).toEqual([
      ['fires', '2019'],
      ['quakes', '2005'],
    ]);
    expect(formatOverlayTimes(times)).toBe('fires:2019,quakes:2005');
    expect(formatOverlayTimes(new Map())).toBeNull();
    expect(parseOverlayTimes(undefined).size).toBe(0);
  });

  it('filters features by the year of their date property', () => {
    const filter = yearFilter(info('2001–2004'), '2003');
    expect(filter).toEqual({ property: 'date', prefix: '2003' });
    expect(inYear(feature('2003-07-14'), filter)).toBe(true);
    expect(inYear(feature('2003-07-14T10:00:00Z'), filter)).toBe(true);
    expect(inYear(feature('2004-01-01'), filter)).toBe(false);
    expect(inYear(feature(null), filter)).toBe(false);
    expect(inYear(feature('2004-01-01'), undefined)).toBe(true);
    expect(yearFilter(info('2001–2004', false), '2003')).toBeUndefined();
    expect(yearFilter(info('2001–2004'), null)).toBeUndefined();
  });
});
