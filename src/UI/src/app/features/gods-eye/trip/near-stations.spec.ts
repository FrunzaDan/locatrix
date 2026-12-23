import type { TimetableStation } from '../../../interfaces/timetable';
import { nearStations } from './near-stations';

const station = (code: string, longitude?: number, more: Partial<TimetableStation> = {}) =>
  ({ code, name: code, longitude, latitude: longitude && 45, ...more }) as TimetableStation;

describe('nearStations', () => {
  // 0.001° of longitude is about 79 m at 45° north.
  const A = station('A', 25);
  const all = [
    A,
    station('far', 25.013),
    station('second', 25.012),
    station('first', 24.995),
    station('unsure', 25.001, { positionSuspect: true }),
    station('nowhere'),
  ];

  it('lists those within 1,000 m, the nearest first, without itself or a position in doubt', () => {
    expect(nearStations(all, A).map((n) => [n.station.code, Math.round(n.metres / 10)])).toEqual([
      ['first', 39],
      ['second', 94],
    ]);
  });

  it('says nothing beside a station whose own position is in doubt or not known', () => {
    expect(nearStations(all, all[4])).toEqual([]);
    expect(nearStations(all, all[5])).toEqual([]);
  });
});
