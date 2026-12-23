/**
 * City vehicles on their streets and rails (ADR-0111): where on the route published with the timetable a trip is, and
 * the piece of it between two stops. A line is measured once and a piece cut once, for all the trips on it: the clock
 * can tick every frame.
 */
import type { TransitWay } from '../../../interfaces/transit';
import type { MapPosition } from '../../../shared/map/choropleth-map/map-types';
import { LinePosition, MeasuredLine } from '../timetable/along-line';

/**
 * How far behind and ahead of a vehicle its direction is read, in metres: a street turns at a corner, so far less than
 * for a railway.
 */
const DIRECTION_REACH = 15;

const lines = new WeakMap<TransitWay['points'], MeasuredLine>();
const legs = new WeakMap<TransitWay, (readonly MapPosition[])[]>();

function lineOf({ points }: TransitWay): MeasuredLine {
  let line = lines.get(points);
  if (!line) {
    line = new MeasuredLine(points);
    lines.set(points, line);
  }
  return line;
}

/** Where a vehicle is at `share` (0 to 1) of the way from stop `from` to the next one, and the direction it goes there. */
export function placeOnWay(way: TransitWay, from: number, share: number): LinePosition {
  const start = way.along[from];
  const length = (way.along[from + 1] ?? start) - start;
  return lineOf(way).positionAt(start + length * share, false, DIRECTION_REACH);
}

/** The points from stop `from` to the next one, in the order driven: always the same array. */
export function legOf(way: TransitWay, from: number): readonly MapPosition[] {
  let cut = legs.get(way);
  if (!cut) {
    cut = [];
    legs.set(way, cut);
  }
  return (cut[from] ??= lineOf(way).cut(way.along[from], way.along[from + 1]));
}
