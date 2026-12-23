/**
 * A place along a line on the map (a railway track, a street): the point and the direction at a distance from its start.
 * Read for every vehicle on every tick of the clock, so the lengths are added up once per line and a place on it is a
 * binary search.
 */
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import { bearingBetween } from './bearing';

const RADIANS = Math.PI / 180;
/** Metres in a degree of latitude (a mean Earth radius of 6,371,008.8 m). */
const DEGREE_METRES = 111_195.08;
/** How far behind and ahead of a point its direction is read, in metres: a train's; what turns shorter gives its own. */
const DIRECTION_REACH = 75;

/** A point on a line and the way along it there, in whole degrees clockwise from north (null on a line of no length). */
export interface LinePosition {
  readonly lonLat: MapPosition;
  readonly bearing: number | null;
}

/** Metres between two points a few kilometres apart at most: on a plane that touches the Earth there. */
export function metresBetween(a: MapPosition, b: MapPosition): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RADIANS);
  return Math.hypot(x, b[1] - a[1]) * DEGREE_METRES;
}

/** A line of at least two points, measured on first use. */
export class MeasuredLine {
  private sums?: Float64Array;
  private back?: readonly MapPosition[];

  constructor(readonly points: readonly MapPosition[]) {}

  /** The points from the last to the first, always the same array. */
  get reversed(): readonly MapPosition[] {
    return (this.back ??= [...this.points].reverse());
  }

  /** Metres from its first point to its last. */
  get length(): number {
    const sums = this.lengths();
    return sums[sums.length - 1];
  }

  /** The point `metres` from its start; one of its ends when that is off the line. */
  pointAt(metres: number): MapPosition {
    const sums = this.lengths();
    // The stretch it is on, by halves.
    let low = 0;
    let high = sums.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (sums[middle] <= metres) {
        low = middle;
      } else {
        high = middle;
      }
    }
    const [a, b] = [this.points[low], this.points[high]];
    const stretch = sums[high] - sums[low];
    const share = stretch > 0 ? Math.min(Math.max((metres - sums[low]) / stretch, 0), 1) : 0;
    return [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share];
  }

  /**
   * The point `metres` from its start and the direction there; the opposite one for who comes from its end. The direction
   * is that from `reach` metres behind to as many ahead, so that it turns little by little through a bend.
   */
  positionAt(metres: number, fromEnd = false, reach = DIRECTION_REACH): LinePosition {
    const length = this.length;
    const at = Math.min(Math.max(metres, 0), length);
    const behind = this.pointAt(at - reach);
    const ahead = this.pointAt(at + reach);
    const [a, b] = fromEnd ? [ahead, behind] : [behind, ahead];
    return { lonLat: this.pointAt(at), bearing: bearingBetween(a[0], a[1], b[0], b[1]) };
  }

  /** The part of the line between two distances from its start. */
  cut(from: number, to: number): readonly MapPosition[] {
    const sums = this.lengths();
    const inside = this.points.filter((_, i) => sums[i] > from && sums[i] < to);
    return [this.pointAt(from), ...inside, this.pointAt(to)];
  }

  /** Metres from the first point to each point. */
  private lengths(): Float64Array {
    if (!this.sums) {
      const sums = new Float64Array(this.points.length);
      for (let i = 1; i < sums.length; i++) {
        sums[i] = sums[i - 1] + metresBetween(this.points[i - 1], this.points[i]);
      }
      this.sums = sums;
    }
    return this.sums;
  }
}
