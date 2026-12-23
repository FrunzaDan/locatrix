/**
 * A trip by train on the map (ADR-0115): each train's way on the railway track where it is known and as a dashed straight
 * line where it is not, and the stations where the traveller gets on, changes and arrives.
 */
import { formatUtcDate } from '../../../core/i18n/format';
import { MAP_INK } from '../../../core/theme/palette';
import type { OverlayCollection, OverlayFeature } from '../../../interfaces/catalog';
import type { TimetableStation } from '../../../interfaces/timetable';
import type { FooterLayer } from '../../../shared/export/image-credits';
import type { MapFeatureLayer, MapPosition } from '../../../shared/map/choropleth-map/map-types';
import type { TrainRide } from '../../../shared/timetable/connection-scan';
import { clockText } from '../../../shared/timetable/timetable-days';
import type { TrainTrip } from '../../../shared/timetable/train-trips';
import { NOT_LIVE, trainLabel } from '../station/station-map';
import { pointsOf, RailTracks } from '../timetable/rail-tracks';
import { stopPoint } from '../timetable/timetable-clock';
import { TRAIN_COLOR } from '../timetable/timetable-clock.service';

/** Map layer ids of the trip (no catalog overlay has them). */
export const TRIP_TRACK_LAYER = 'train-trip-track';
export const TRIP_STRAIGHT_LAYER = 'train-trip-straight';
export const TRIP_STATIONS_LAYER = 'train-trip-stations';

/** A station where the traveller changes trains is in the map's ink: no value and no kind of thing has it (ADR-0095). */
export const CHANGE_COLOR = MAP_INK.line;
export const CHANGE_ICON = 'swap_vert';

/** The few stations of a trip show their icon at the zoom of the whole country. */
const TRIP_ICON_ZOOM = 5;

type Line = readonly MapPosition[];
type Stations = ReadonlyMap<string, TimetableStation>;

/** What a trip looks like on the map. */
export interface TripDrawing {
  readonly tracks: OverlayCollection;
  readonly straight: OverlayCollection;
  readonly stations: OverlayCollection;
  /** Stations of the trip that cannot be drawn, by name. */
  readonly unplaced: readonly string[];
  /** Everything drawn, as [west, south, east, north]; null when nothing is. */
  readonly box: readonly [number, number, number, number] | null;
}

/** A trip's lines and stations; `ends`: the stations asked about, drawn when there is no trip. */
export function drawTrip(
  trip: TrainTrip | null,
  ends: readonly TimetableStation[],
  stations: Stations,
  railTracks: RailTracks | null,
): TripDrawing {
  const tracks: OverlayFeature[] = [];
  const straight: OverlayFeature[] = [];
  const points: OverlayFeature[] = [];
  const unplaced: string[] = [];
  const mark = (
    station: TimetableStation,
    point: MapPosition | undefined,
    role: 'end' | 'change',
    text: string,
  ): void => {
    if (!point) {
      unplaced.push(station.name);
      return;
    }
    const id = `${points.length}:${station.code}`;
    points.push({
      type: 'Feature',
      id,
      properties: { id, name: station.name, role, text, suspect: station.positionSuspect ? 1 : 0 },
      geometry: { type: 'Point', coordinates: point },
    });
  };
  const rides = trip?.rides ?? [];
  if (rides.length === 0) {
    ends.forEach((station) => mark(station, stopPoint(station, null, null), 'end', ''));
  }
  rides.forEach((ride, i) => {
    const ways = railTracks?.waysOf(ride.train);
    const next = rides.at(i + 1);
    if (i === 0) {
      const from = stopPoint(ride.from, null, ways?.[ride.fromStop]);
      mark(ride.from, from, 'end', leavesText(ride));
    }
    const to = stopPoint(ride.to, ways?.[ride.toStop - 1], null);
    mark(ride.to, to, next ? 'change' : 'end', next ? changeText(ride, next) : arrivesText(ride));
    const lines = rideLines(ride, stations, railTracks);
    tracks.push(...rideFeature(ride, i, lines.tracks));
    straight.push(...rideFeature(ride, i, lines.straight));
  });
  return {
    tracks: { type: 'FeatureCollection', features: tracks },
    straight: { type: 'FeatureCollection', features: straight },
    stations: { type: 'FeatureCollection', features: points },
    unplaced,
    box: boxOf([...tracks, ...straight, ...points]),
  };
}

/** The lines of one train from getting on to getting off: its tracks, and straight ones over what is not known. */
export function rideLines(
  { train, fromStop, toStop }: TrainRide,
  stations: Stations,
  railTracks: RailTracks | null,
): { readonly tracks: readonly Line[]; readonly straight: readonly Line[] } {
  const ways = railTracks?.waysOf(train) ?? [];
  const tracks: Line[] = [];
  const straight: Line[] = [];
  let open: MapPosition[] = [];
  const end = (): void => {
    if (open.length > 1) {
      straight.push(open);
    }
    open = [];
  };
  const add = (point: MapPosition | undefined): void => {
    if (point) {
      open.push(point);
    }
  };
  for (let i = fromStop; i < toStop; i++) {
    const way = ways[i];
    if (way) {
      end();
      tracks.push(pointsOf(way));
      continue;
    }
    // A stop without a position is passed over: the line goes on to the next one that has one.
    if (open.length === 0) {
      const from = stations.get(train.stops[i].station);
      add(from && stopPoint(from, ways[i - 1], null));
    }
    const to = stations.get(train.stops[i + 1].station);
    add(to && stopPoint(to, null, ways[i + 1]));
  }
  end();
  return { tracks, straight };
}

function rideFeature(ride: TrainRide, index: number, lines: readonly Line[]): OverlayFeature[] {
  if (lines.length === 0) {
    return [];
  }
  const id = `ride:${index}`;
  return [
    {
      type: 'Feature',
      id,
      properties: { id, name: trainLabel(ride.train), from: ride.from.name, to: ride.to.name },
      geometry:
        lines.length === 1
          ? { type: 'LineString', coordinates: lines[0] }
          : { type: 'MultiLineString', coordinates: lines },
    },
  ];
}

function boxOf(features: readonly OverlayFeature[]): TripDrawing['box'] {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  const visit = (node: unknown): void => {
    if (!Array.isArray(node)) {
      return;
    }
    const [x, y] = node as unknown[];
    if (typeof x === 'number' && typeof y === 'number') {
      west = Math.min(west, x);
      south = Math.min(south, y);
      east = Math.max(east, x);
      north = Math.max(north, y);
    } else {
      node.forEach(visit);
    }
  };
  features.forEach((f) => visit(f.geometry.coordinates));
  return west <= east ? [west, south, east, north] : null;
}

/** The map layers of a drawing: the tracks, the straight lines, the stations above them. */
export function tripLayers(drawing: TripDrawing, trackAttribution: string): MapFeatureLayer[] {
  const line = { kind: 'line', color: TRAIN_COLOR, noCard: true } as const;
  return [
    ...(drawing.tracks.features.length > 0
      ? [
          {
            ...line,
            id: TRIP_TRACK_LAYER,
            data: drawing.tracks,
            describe: describeTrack,
            attribution: trackAttribution,
          } satisfies MapFeatureLayer,
        ]
      : []),
    ...(drawing.straight.features.length > 0
      ? [
          {
            ...line,
            id: TRIP_STRAIGHT_LAYER,
            data: drawing.straight,
            describe: describeStraight,
            dashed: true,
          } satisfies MapFeatureLayer,
        ]
      : []),
    ...(drawing.stations.features.length > 0
      ? [
          {
            id: TRIP_STATIONS_LAYER,
            kind: 'point',
            data: drawing.stations,
            color: { property: 'role', colors: { change: CHANGE_COLOR }, fallback: TRAIN_COLOR },
            icon: { property: 'role', icons: { change: CHANGE_ICON }, fallback: 'train' },
            iconZoom: TRIP_ICON_ZOOM,
            group: false,
            describe: describeStation,
          } satisfies MapFeatureLayer,
        ]
      : []),
  ];
}

/** The trip in a downloaded image of the map. */
export function tripImageLegend(
  from: string,
  to: string,
  date: string | null,
  drawing: TripDrawing,
): FooterLayer {
  return {
    title: date
      ? $localize`:Heading in a downloaded map image with a trip by train; from and to are stations@@trainTrip.image.title:Trip by train from ${from}:from: to ${to}:to: on ${formatUtcDate(date)}:date:, by the timetable, not live`
      : $localize`:Heading in a downloaded map image with the two stations of a trip by train while no trip is chosen@@trainTrip.image.ends:Stations of a trip by train: ${from}:from:, ${to}:to:`,
    marks: [
      { shape: 'disc', color: TRAIN_COLOR, icon: 'train', label: START_OR_END },
      ...(drawing.stations.features.some((f) => f.properties['role'] === 'change')
        ? [{ shape: 'disc', color: CHANGE_COLOR, icon: CHANGE_ICON, label: CHANGE } as const]
        : []),
      ...(drawing.straight.features.length > 0
        ? [{ shape: 'dashes', color: TRAIN_COLOR, label: STRAIGHT } as const]
        : []),
    ],
  };
}

const START_OR_END = $localize`:Legend entry of a trip by train on the map@@trainTrip.map.end:Start or end of the trip`;
const CHANGE = $localize`:Legend entry of a trip by train on the map@@trainTrip.map.change:Change of trains`;
const TRACK = $localize`:Map tooltip of the line of one train of a trip, on the railway@@trainTrip.map.track:Along the railway line, as mapped in OpenStreetMap`;
const STRAIGHT = $localize`:Map tooltip and legend of the dashed line of one train of a trip where the railway is not known@@trainTrip.map.straight:Straight line between the stops, not the track`;

const leavesText = (ride: TrainRide): string =>
  $localize`:Map tooltip of the station a trip starts from; train is its name (IR 1644)@@trainTrip.map.leaves:Leaves at ${clockText(ride.departs)}:time: with ${trainLabel(ride.train)}:train:`;
const arrivesText = (ride: TrainRide): string =>
  $localize`:Map tooltip of the station a trip ends at; train is its name (IR 1644)@@trainTrip.map.arrives:Arrives at ${clockText(ride.arrives)}:time: with ${trainLabel(ride.train)}:train:`;
const changeText = (before: TrainRide, next: TrainRide): string =>
  $localize`:Map tooltip of the station where the trains of a trip change; trains are names (IR 1644)@@trainTrip.map.changes:Change of trains: ${trainLabel(before.train)}:before: arrives at ${clockText(before.arrives)}:arrives:, ${trainLabel(next.train)}:next: leaves at ${clockText(next.departs)}:departs:`;

type Properties = Parameters<MapFeatureLayer['describe']>[0];

function betweenText(p: Properties): string {
  return `${p['from']} → ${p['to']}`;
}
function describeTrack(p: Properties): readonly string[] {
  return [betweenText(p), TRACK, NOT_LIVE];
}
function describeStraight(p: Properties): readonly string[] {
  return [betweenText(p), STRAIGHT, NOT_LIVE];
}
function describeStation(p: Properties): readonly string[] {
  return [
    ...(p['text'] ? [String(p['text']), NOT_LIVE] : []),
    ...(p['suspect']
      ? [
          $localize`:Map tooltip, a station position may be off@@timetable.clock.suspect:A station position here may be off (see the update report)`,
        ]
      : []),
  ];
}
