/**
 * The timetable clock on the map (ADR-0051): the trains scheduled at a date and time as map features, a point where
 * the timetable puts each train and a straight segment between the two stops it is scheduled between (never the
 * track: no OpenStreetMap line is used), and the same trains as table rows. Scheduled, never live.
 */
import type { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import type { TimetableArtifact, TimetableStation } from '../../../interfaces/timetable';
import {
  hasPosition,
  runningTrains,
  scheduledPosition,
  ScheduledPosition,
  stationIndex,
} from './timetable-clock';

/** A train the timetable has under way at the clock's time. */
export interface ScheduledTrain {
  /** `operator|number|service date`: unique among the trains of one moment. */
  readonly id: string;
  /** Category and number, "IR-N 1644". */
  readonly label: string;
  readonly operator: string;
  readonly serviceDate: string;
  readonly origin: TimetableStation;
  readonly destination: TimetableStation;
  /** Null when a stop's station is unknown. */
  readonly position: ScheduledPosition | null;
}

/** The trains scheduled at `seconds` on `date`, by label. */
export function scheduledTrains(
  timetable: TimetableArtifact,
  date: string,
  seconds: number,
): ScheduledTrain[] {
  const stations = stationIndex(timetable);
  const trains: ScheduledTrain[] = [];
  for (const { train, serviceDate, time } of runningTrains(timetable, date, seconds)) {
    const origin = stations.get(train.stops[0]?.station ?? '');
    const destination = stations.get(train.stops[train.stops.length - 1]?.station ?? '');
    if (!origin || !destination) {
      continue;
    }
    trains.push({
      id: `${train.operator}|${train.number}|${serviceDate}`,
      label: `${train.category} ${train.number}`.trim(),
      operator: train.operator,
      serviceDate,
      origin,
      destination,
      position: scheduledPosition(train, time, stations),
    });
  }
  return trains.sort(
    (a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true }) || a.id.localeCompare(b.id),
  );
}

/** Whether a train can be drawn: its position and, between two stops, both stops' positions are known. */
export function isDrawn(train: ScheduledTrain): boolean {
  return train.position?.lonLat !== undefined;
}

/** A point per drawn train, with its label, operator, destination and the stops it is at or between. */
export function trainPoints(trains: readonly ScheduledTrain[]): OverlayCollection {
  const features: OverlayFeature[] = [];
  for (const t of trains) {
    const p = t.position;
    if (!p?.lonLat) {
      continue;
    }
    features.push({
      type: 'Feature',
      id: t.id,
      properties: {
        id: t.id,
        name: t.label,
        operator: t.operator,
        destination: t.destination.name,
        from: p.from.name,
        to: p.to.name,
        state: p.state,
        suspect: p.from.positionSuspect || p.to.positionSuspect ? 1 : 0,
      },
      geometry: { type: 'Point', coordinates: [round(p.lonLat[0]), round(p.lonLat[1])] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** A straight segment per train between two stops: from the stop it left to the next one. */
export function trainSegments(trains: readonly ScheduledTrain[]): OverlayCollection {
  const features: OverlayFeature[] = [];
  for (const t of trains) {
    const p = t.position;
    if (!p || p.state !== 'between' || !hasPosition(p.from) || !hasPosition(p.to)) {
      continue;
    }
    features.push({
      type: 'Feature',
      id: `segment:${t.id}`,
      properties: { id: `segment:${t.id}`, name: t.label, from: p.from.name, to: p.to.name },
      geometry: {
        type: 'LineString',
        coordinates: [
          [p.from.longitude, p.from.latitude],
          [p.to.longitude, p.to.latitude],
        ],
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

function round(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}
