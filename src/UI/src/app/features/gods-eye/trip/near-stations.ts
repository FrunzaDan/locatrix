import type { TimetableStation } from '../../../interfaces/timetable';
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import { metresBetween } from '../timetable/along-line';

/** How near, in a straight line, another station is named beside the one chosen (assumed: a short walk). */
export const NEAR_STATION_METRES = 1000;

export interface NearStation {
  readonly station: TimetableStation;
  /** In a straight line. */
  readonly metres: number;
}

/** The stations close to one, the nearest first. A position in doubt, its own or theirs, gives no distance. */
export function nearStations(
  stations: Iterable<TimetableStation>,
  station: TimetableStation,
): NearStation[] {
  const own = surePosition(station);
  if (!own) {
    return [];
  }
  return [...stations]
    .flatMap((other) => {
      const position = other.code === station.code ? null : surePosition(other);
      const metres = position ? metresBetween(own, position) : Infinity;
      return metres <= NEAR_STATION_METRES ? [{ station: other, metres }] : [];
    })
    .sort((a, b) => a.metres - b.metres);
}

function surePosition(s: TimetableStation): MapPosition | null {
  return s.longitude !== undefined && s.latitude !== undefined && !s.positionSuspect
    ? [s.longitude, s.latitude]
    : null;
}
