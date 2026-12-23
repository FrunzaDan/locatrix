/**
 * Reach by train on the map (ADR-0113): a point per station reached, coloured by the hours it takes, and the way to one
 * of them as straight lines between the trains' stops. Stations, never areas.
 */
import { ratingColor } from '../../../core/theme/palette';
import type { OverlayCollection, OverlayFeature, OverlayInfo } from '../../../interfaces/catalog';
import type { TimetableStation, TimetableTrain } from '../../../interfaces/timetable';
import { overlayFeatureIcons, thingIcon } from '../../../shared/indicators/thing-icons';
import type { MapFeatureLayer } from '../../../shared/map/choropleth-map/map-types';
import { clockText } from '../../../shared/timetable/timetable-days';
import type { TrainRide } from '../../../shared/timetable/connection-scan';
import type { ReachedStation, TrainReach } from '../../../shared/timetable/train-reach';
import { hasPosition } from '../timetable/timetable-clock';
import { TRAIN_COLOR } from '../timetable/timetable-clock.service';

/** Map layer ids of the reach (no catalog overlay has them). */
export const REACH_LAYER = 'station-reach';
export const REACH_WAY_LAYER = 'station-reach-way';

/** The property of a stations' overlay that holds the timetable's station code. */
const CODE_PROPERTY = 'code';

/** The zoom the reached stations show their icon from. */
const REACH_ICON_ZOOM = 9;

/**
 * Colours of the hours. Less time is better (as the catalog has it for distances), so sooner is greener. The last class
 * is the neutral yellow, never red: no cited limit says that three hours are too long (ADR-0095).
 */
export const REACH_COLORS: Readonly<Record<string, string>> = {
  '1': ratingColor(1),
  '2': ratingColor(0.4),
  '3': ratingColor(0),
};

/** Whether an overlay's points are railway stations with the timetable's codes: by what it shows, never by its id. */
export function isStationLayer(
  info: Pick<OverlayInfo, 'id' | 'style' | 'geometry' | 'properties'>,
): boolean {
  return (
    info.geometry === 'point' &&
    overlayFeatureIcons(info) === thingIcon('rail') &&
    info.properties.some((p) => p.id === CODE_PROPERTY)
  );
}

/** A station feature's code in the timetable; null when it gives none. */
export function stationCode(properties: Readonly<Record<string, unknown>>): string | null {
  const code = properties[CODE_PROPERTY];
  return typeof code === 'string' && code !== '' ? code : null;
}

/** "IR 1644". */
export function trainLabel(train: Pick<TimetableTrain, 'category' | 'number'>): string {
  return `${train.category} ${train.number}`.trim();
}

/** The trains of a way: "IR 1644, R 3001". */
export function trainsText(rides: readonly TrainRide[]): string {
  return rides.map((r) => trainLabel(r.train)).join(', ');
}

/** "45 min", "2 h", "1 h 28 min". */
export function durationText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) {
    return $localize`:A duration in minutes@@station.duration.minutes:${m}:minutes: min`;
  }
  return m === 0
    ? $localize`:A duration in whole hours@@station.duration.hours:${h}:hours: h`
    : $localize`:A duration in hours and minutes@@station.duration.hoursMinutes:${h}:hours: h ${m}:minutes: min`;
}

/** The seconds between two times as they are shown, in whole minutes: so "10:00" to "10:06" is never "7 min". */
export function shownSeconds(from: number, to: number): number {
  return (Math.floor(to / 60) - Math.floor(from / 60)) * 60;
}

/** Whether a reached station can be drawn. */
export function onMap({ station }: Pick<ReachedStation, 'station'>): boolean {
  return hasPosition(station);
}

/** The map layers of a reach: the way chosen under the stations. `hidden`: the hours switched off in the legend. */
export function reachLayers(
  reach: TrainReach,
  way: ReachedStation | null,
  stations: ReadonlyMap<string, TimetableStation>,
  hidden: readonly string[],
): MapFeatureLayer[] {
  return [
    ...(way
      ? [
          {
            id: REACH_WAY_LAYER,
            kind: 'line',
            data: wayLines(way.rides, stations),
            color: TRAIN_COLOR,
            describe: describeWay,
            dashed: true,
            noCard: true,
          } satisfies MapFeatureLayer,
        ]
      : []),
    {
      id: REACH_LAYER,
      kind: 'point',
      data: reachPoints(reach),
      color: { property: 'hours', colors: REACH_COLORS, fallback: REACH_COLORS['3'] },
      icon: 'train',
      iconZoom: REACH_ICON_ZOOM,
      hidden,
      // Each station's colour must show: a group would have none.
      group: false,
      describe: describeReached,
    },
  ];
}

/** A point per reached station with a position. */
export function reachPoints(reach: TrainReach): OverlayCollection {
  const features: OverlayFeature[] = [];
  for (const { station, arrives, takes, hours, rides } of reach.reached) {
    if (!hasPosition(station)) {
      continue;
    }
    features.push({
      type: 'Feature',
      id: station.code,
      properties: {
        id: station.code,
        name: station.name,
        hours: String(hours),
        arrives: clockText(arrives),
        takes: durationText(takes),
        since: clockText(reach.seconds),
        trains: trainsText(rides),
        suspect: station.positionSuspect ? 1 : 0,
      },
      geometry: { type: 'Point', coordinates: [station.longitude, station.latitude] },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** A line per train of a way, through the stops with a position between getting on and off. */
export function wayLines(
  rides: readonly TrainRide[],
  stations: ReadonlyMap<string, TimetableStation>,
): OverlayCollection {
  const features: OverlayFeature[] = rides.flatMap((ride, i) => {
    const points = ride.train.stops
      .slice(ride.fromStop, ride.toStop + 1)
      .map((s) => stations.get(s.station))
      .filter((s) => s !== undefined)
      .filter(hasPosition)
      .map((s) => [s.longitude, s.latitude]);
    const id = `way:${i}`;
    return points.length < 2
      ? []
      : [
          {
            type: 'Feature',
            id,
            properties: {
              id,
              name: trainLabel(ride.train),
              from: ride.from.name,
              to: ride.to.name,
            },
            geometry: { type: 'LineString', coordinates: points },
          } satisfies OverlayFeature,
        ];
  });
  return { type: 'FeatureCollection', features };
}

/** Map tooltip line under whatever the timetable alone says. */
export const NOT_LIVE = $localize`:Map tooltip line of what the timetable says@@station.map.notLive:From the published timetable, not live`;

function describeReached(p: Readonly<Record<string, unknown>>): readonly string[] {
  return [
    $localize`:Map tooltip of a station reached by train; takes is a duration such as 1 h 28 min, since the time it is counted from@@station.map.arrives:Arrival at ${p['arrives']}:time:, ${p['takes']}:takes: after ${p['since']}:since:`,
    $localize`:Map tooltip of a station reached by train; trains are their names, separated by commas@@station.map.with:By train: ${p['trains']}:trains:`,
    ...(p['suspect']
      ? [
          $localize`:Map tooltip, a station position may be off@@timetable.clock.suspect:A station position here may be off (see the update report)`,
        ]
      : []),
    NOT_LIVE,
  ];
}

function describeWay(p: Readonly<Record<string, unknown>>): readonly string[] {
  return [
    $localize`:Map tooltip of the dashed line of one train of a way@@station.map.ride:${p['from']}:from: → ${p['to']}:to:, straight lines between the stops, not the track`,
    NOT_LIVE,
  ];
}
