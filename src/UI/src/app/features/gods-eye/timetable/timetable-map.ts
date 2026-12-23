/**
 * The timetable clock on the map (ADR-0051, ADR-0110): the trains scheduled at a date and time as map features, a point
 * where the timetable puts each train and the line between the two stops it is scheduled between: the railway track, or
 * a straight one where the track is not known; and the same trains as table rows. Scheduled, never live.
 */
import type { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import type {
  TimetableArtifact,
  TimetableStation,
  TimetableTrain,
} from '../../../interfaces/timetable';
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import { pointsOf, RailTrack, RailTracks } from './rail-tracks';
import type { ScheduledVehicle, ScheduledVehicleStop } from './scheduled-vehicle';
import {
  runningTrains,
  scheduledPosition,
  ScheduledPosition,
  stationIndex,
  stopPoint,
} from './timetable-clock';

/** A train the timetable has under way at the clock's time. */
export interface ScheduledTrain {
  /** {@link trainId}. */
  readonly id: string;
  /** Category and number, "IR-N 1644". */
  readonly label: string;
  readonly operator: string;
  readonly serviceDate: string;
  readonly origin: TimetableStation;
  readonly destination: TimetableStation;
  /** Null when a stop's station is unknown. */
  readonly position: ScheduledPosition | null;
  /** The timetable's train (its stops, for the follow card). */
  readonly train: TimetableTrain;
}

/** Each timetable's stations by code, made once: the clock can ask for them every frame. */
const stationIndexes = new WeakMap<TimetableArtifact, ReadonlyMap<string, TimetableStation>>();

function stationsByCode(timetable: TimetableArtifact): ReadonlyMap<string, TimetableStation> {
  let stations = stationIndexes.get(timetable);
  if (!stations) {
    stations = stationIndex(timetable);
    stationIndexes.set(timetable, stations);
  }
  return stations;
}

const byNumber = new Intl.Collator(undefined, { numeric: true });

/** `operator|number|service date` (the day the train starts): unique among the trains of one moment. */
export function trainId(
  train: Pick<TimetableTrain, 'operator' | 'number'>,
  serviceDate: string,
): string {
  return `${train.operator}|${train.number}|${serviceDate}`;
}

/** The trains scheduled at `seconds` on `date`, by label; on their `tracks` where there are any. */
export function scheduledTrains(
  timetable: TimetableArtifact,
  date: string,
  seconds: number,
  tracks: RailTracks | null = null,
): ScheduledTrain[] {
  const stations = stationsByCode(timetable);
  const trains: ScheduledTrain[] = [];
  for (const { train, serviceDate, time } of runningTrains(timetable, date, seconds)) {
    const origin = stations.get(train.stops[0]?.station ?? '');
    const destination = stations.get(train.stops[train.stops.length - 1]?.station ?? '');
    if (!origin || !destination) {
      continue;
    }
    trains.push({
      id: trainId(train, serviceDate),
      label: `${train.category} ${train.number}`.trim(),
      operator: train.operator,
      serviceDate,
      origin,
      destination,
      position: scheduledPosition(train, time, stations, tracks?.waysOf(train)),
      train,
    });
  }
  return trains.sort((a, b) => byNumber.compare(a.label, b.label) || a.id.localeCompare(b.id));
}

/** Whether a train can be drawn: the timetable puts it on a known track or between two stops with a position. */
export function isDrawn(train: ScheduledTrain): boolean {
  return train.position?.lonLat !== undefined;
}

/** A point per drawn train, with its label, operator, destination, the stops it is at or between and its bearing. */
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
        bearing: p.bearing,
        suspect: p.from.positionSuspect || p.to.positionSuspect ? 1 : 0,
      },
      geometry: { type: 'Point', coordinates: [round(p.lonLat[0]), round(p.lonLat[1])] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** The line a train between two stops is on: its track, else the two ends, whichever way it runs; null for none. */
function lineIdOf({ way, straight }: ScheduledPosition): string | null {
  if (way) {
    return `segment:track:${way.track.id}`;
  }
  return straight ? `segment:${straight.map(String).sort().join('|')}` : null;
}

/**
 * Which trains are on which line, as text: while it is the same, so is every line of {@link trainSegments}, and the
 * clock (which can tick every frame) need not build them again.
 */
export function segmentsKey(trains: readonly ScheduledTrain[]): string {
  let key = '';
  for (const t of trains) {
    const line = t.position && lineIdOf(t.position);
    if (line) {
      key += `${t.id}>${line};`;
    }
  }
  return key;
}

/**
 * The line from the stop each train left to its next one: the track (`track` 1), or a straight one where it is not
 * known. A line several trains are on is drawn once, with all their names, and so are rails that several tracks share
 * (with the longest): dashes drawn over others would run into a full line.
 */
export function trainSegments(trains: readonly ScheduledTrain[]): OverlayCollection {
  const lines = new Map<string, TrainLine>();
  for (const { position, label } of trains) {
    const id = position && lineIdOf(position);
    if (!id) {
      continue;
    }
    const line = lines.get(id);
    if (line) {
      line.names.push(label);
    } else {
      lines.set(id, { id, first: position, names: [label] });
    }
  }
  const length = ({ first }: TrainLine) => first.way?.track.line.length ?? 0;
  const drawn = new Set<number>();
  const features = [...lines.values()]
    .sort((a, b) => length(b) - length(a))
    .map((line) => lineFeature(line, drawn))
    .filter((feature) => feature !== null);
  return { type: 'FeatureCollection', features };
}

/** A line to draw: where its first train is, and the names of all on it. */
interface TrainLine {
  readonly id: string;
  readonly first: ScheduledPosition;
  readonly names: string[];
}

/** A line without the rails already `drawn` (it adds its own); null when nothing of it is left. */
function lineFeature({ id, first, names }: TrainLine, drawn: Set<number>): OverlayFeature | null {
  const { from, to, way, straight } = first;
  const parts = way ? newParts(way.track, drawn) : straight ? [straight] : [];
  if (parts.length === 0) {
    return null;
  }
  return {
    type: 'Feature',
    id,
    properties: {
      id,
      name: names.join(', '),
      from: from.name,
      to: to.name,
      track: way ? 1 : 0,
    },
    geometry:
      parts.length === 1
        ? { type: 'LineString', coordinates: parts[0] }
        : { type: 'MultiLineString', coordinates: parts },
  };
}

/** The parts of a track on rails not `drawn` yet, which then are. */
function newParts({ line, stretches }: RailTrack, drawn: Set<number>): (readonly MapPosition[])[] {
  const parts: (readonly MapPosition[])[] = [];
  let start = 0;
  for (let i = 0; i <= stretches.length; i++) {
    if (i < stretches.length && !drawn.has(stretches[i])) {
      drawn.add(stretches[i]);
      continue;
    }
    if (i > start) {
      parts.push(i - start === stretches.length ? line.points : line.points.slice(start, i + 1));
    }
    start = i + 1;
  }
  return parts;
}

/**
 * The trains as vehicles for the follow card (`ScheduledVehicle`, wave B): label, operator, destination, where the
 * timetable puts each and, read on first use only (the clock can tick every frame), its stops with their times. A stop
 * time is its arrival, else its departure (the first stop). `layerId` is the map layer the trains are drawn in, `tracks`
 * the ones they were placed on.
 */
export function trainVehicles(
  trains: readonly ScheduledTrain[],
  timetable: TimetableArtifact,
  layerId: string,
  tracks: RailTracks | null = null,
): ScheduledVehicle[] {
  const stations = stationsByCode(timetable);
  const sources = new Map(timetable.operators.map((o) => [o.name, o.sourceId]));
  return trains.map((t) => {
    let stops: readonly ScheduledVehicleStop[] | undefined;
    const lonLat = t.position?.lonLat;
    return {
      id: t.id,
      layerId,
      kind: 'train',
      label: t.label,
      operator: t.operator,
      mode: 'train',
      destination: t.destination.name,
      position: lonLat ? ([round(lonLat[0]), round(lonLat[1])] as MapPosition) : null,
      ...(t.position ? { place: { state: t.position.state, share: t.position.fraction } } : {}),
      get stops(): readonly ScheduledVehicleStop[] {
        stops ??= trainStops(t.train, stations, tracks);
        return stops;
      },
      sourceId: sources.get(t.operator) ?? '',
    };
  });
}

function trainStops(
  train: TimetableTrain,
  stations: ReadonlyMap<string, TimetableStation>,
  tracks: RailTracks | null,
): ScheduledVehicleStop[] {
  const stops: ScheduledVehicleStop[] = [];
  const ways = tracks?.waysOf(train);
  train.stops.forEach((stop, i) => {
    const station = stations.get(stop.station);
    if (!station) {
      return;
    }
    // The track from the stop before, unless that one was left out just above.
    const way = stations.has(train.stops[i - 1]?.station ?? '') ? ways?.[i - 1] : null;
    const point = stopPoint(station, ways?.[i - 1], ways?.[i]);
    stops.push({
      name: station.name,
      position: point ? [round(point[0]), round(point[1])] : null,
      time: stop.arrival ?? stop.departure ?? 0,
      ...(way ? { track: pointsOf(way) } : {}),
    });
  });
  return stops;
}

function round(value: number): number {
  return Math.round(value * 1e5) / 1e5;
}
