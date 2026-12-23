/**
 * The railway track between two consecutive stops (`timetables/<CC>.tracks.json`, lines from OpenStreetMap, ADR-0110):
 * which one a train takes and where on it the train is.
 */
import type { TimetableLeg, TimetableTracks, TimetableTrain } from '../../../interfaces/timetable';
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import { LinePosition, MeasuredLine } from './along-line';

/** One track of the file. */
export class RailTrack {
  readonly line: MeasuredLine;
  /** Station code → metres from the line's start, of the timed points on it. */
  readonly via: ReadonlyMap<string, number>;
  private numbers?: Float64Array;

  constructor(
    /** Unique in the file, the same for both ways. */
    readonly id: string,
    leg: TimetableLeg,
    /** The file's points by their place, numbered as they are met. */
    private readonly pointNumbers: Map<number, number>,
  ) {
    this.line = new MeasuredLine(leg.line as unknown as readonly MapPosition[]);
    this.via = new Map(leg.via);
  }

  /**
   * A number for each stretch from a point to the next, the same for tracks that share the rails there (the file gives
   * those the same points), whichever way.
   */
  get stretches(): Float64Array {
    if (!this.numbers) {
      const ids = this.line.points.map((p) => this.numberOf(p));
      this.numbers = Float64Array.from(
        ids.slice(1),
        (id, i) => Math.min(id, ids[i]) * 2 ** 26 + Math.max(id, ids[i]),
      );
    }
    return this.numbers;
  }

  private numberOf([longitude, latitude]: MapPosition): number {
    const place = Math.round(longitude * 1e5) * 2 ** 26 + Math.round(latitude * 1e5);
    let id = this.pointNumbers.get(place);
    if (id === undefined) {
      id = this.pointNumbers.size;
      this.pointNumbers.set(place, id);
    }
    return id;
  }
}

/** A track as a train runs it: `reversed` when it goes from the leg's `to` to its `from`. */
export interface TrackWay {
  readonly track: RailTrack;
  readonly reversed: boolean;
  /** When the train is where on the way, at the timed points between its two stops; absent when there are none. */
  readonly timing?: readonly WayPoint[];
}

/** A time of the train's own count and the share (0 to 1) of the way it has done by then. */
export interface WayPoint {
  readonly time: number;
  readonly share: number;
}

interface PairTracks {
  usual: RailTrack | null;
  /** By `<operator>|<number>`, for the trains that take another way. */
  readonly byTrain: Map<string, RailTrack>;
}

/** The tracks of a timetable, by the two stations they join. */
export class RailTracks {
  private readonly pairs = new Map<string, PairTracks>();
  private readonly pointNumbers = new Map<number, number>();
  private readonly ways = new WeakMap<TimetableTrain, readonly (TrackWay | null)[]>();

  constructor(file: TimetableTracks) {
    file.legs.forEach((leg, i) => this.add(leg, String(i)));
  }

  /**
   * The track a train takes from each of its stops to the next (one fewer than its stops): the way listed for it, else
   * the usual one, null where the file has none.
   */
  waysOf(train: TimetableTrain): readonly (TrackWay | null)[] {
    let ways = this.ways.get(train);
    if (!ways) {
      const name = `${train.operator}|${train.number}`;
      ways = train.stops
        .slice(1)
        .map((stop, i) =>
          timed(this.wayBetween(train.stops[i].station, stop.station, name), train, i),
        );
      this.ways.set(train, ways);
    }
    return ways;
  }

  private add(leg: TimetableLeg, id: string): void {
    if (leg.line.length < 2) {
      return;
    }
    const key = `${leg.from}|${leg.to}`;
    let pair = this.pairs.get(key);
    if (!pair) {
      pair = { usual: null, byTrain: new Map() };
      this.pairs.set(key, pair);
    }
    const track = new RailTrack(id, leg, this.pointNumbers);
    if (leg.trains) {
      for (const train of leg.trains) {
        pair.byTrain.set(train, track);
      }
    } else {
      pair.usual = track;
    }
  }

  private wayBetween(from: string, to: string, train: string): TrackWay | null {
    const ahead = this.pairs.get(`${from}|${to}`);
    const back = this.pairs.get(`${to}|${from}`);
    const way = (track: RailTrack | null | undefined, reversed: boolean): TrackWay | null =>
      track ? { track, reversed } : null;
    return (
      way(ahead?.byTrain.get(train), false) ??
      way(back?.byTrain.get(train), true) ??
      way(ahead?.usual, false) ??
      way(back?.usual, true)
    );
  }
}

/**
 * A way with the timed points the train goes through after its stop `index`. One the track does not have, or that would
 * send the train back, is left out: it then runs evenly past it.
 */
function timed(way: TrackWay | null, train: TimetableTrain, index: number): TrackWay | null {
  const passes = train.passes?.filter(([after]) => after === index) ?? [];
  if (!way || passes.length === 0) {
    return way;
  }
  const { line, via } = way.track;
  const timing: WayPoint[] = [];
  let last: WayPoint = { time: train.stops[index].departure ?? 0, share: 0 };
  const end = train.stops[index + 1].arrival ?? Infinity;
  for (const [, station, arrival, departure = arrival] of passes) {
    const metres = via.get(station);
    if (metres === undefined) {
      continue;
    }
    const along = Math.min(metres / line.length, 1);
    const share = way.reversed ? 1 - along : along;
    if (arrival > last.time && share > last.share && share < 1 && departure < end) {
      timing.push({ time: arrival, share });
      last = { time: departure, share };
      if (departure > arrival) {
        timing.push(last);
      }
    }
  }
  return timing.length > 0 ? { ...way, timing } : way;
}

/** The share of a way a train that left at `leaves` and arrives at `arrives` has done by `time`, evenly between points. */
export function shareAt(way: TrackWay, leaves: number, arrives: number, time: number): number {
  let from: WayPoint = { time: leaves, share: 0 };
  for (const point of way.timing ?? []) {
    if (time < point.time) {
      return between(from, point, time);
    }
    from = point;
  }
  return between(from, { time: arrives, share: 1 }, time);
}

function between(from: WayPoint, to: WayPoint, time: number): number {
  return from.share + ((to.share - from.share) * (time - from.time)) / (to.time - from.time);
}

/** Where a train is at `share` (0 to 1) of a way's length, and the direction it goes there. */
export function positionAlong({ track, reversed }: TrackWay, share: number): LinePosition {
  const line = track.line;
  return line.positionAt((reversed ? 1 - share : share) * line.length, reversed);
}

/** The points of a way in the order the train passes them. */
export function pointsOf({ track, reversed }: TrackWay): readonly MapPosition[] {
  return reversed ? track.line.reversed : track.line.points;
}
