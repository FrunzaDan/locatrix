/**
 * The direction from one point to another, for the arrow of a scheduled vehicle on the map (ADR-0051, ADR-0074): between
 * its two stops, or along the track or street around it (`along-line.ts`). It comes from the timetable and the line alone:
 * never a measured heading, and nothing live.
 */

const RADIANS = Math.PI / 180;

/**
 * The initial great-circle bearing from a point to another, in whole degrees clockwise from north (0–359); null when the
 * two are at the same position, so there is no direction to show. Runs for every vehicle on every tick of the clock:
 * plain numbers in and out.
 */
export function bearingBetween(
  fromLongitude: number,
  fromLatitude: number,
  toLongitude: number,
  toLatitude: number,
): number | null {
  if (fromLongitude === toLongitude && fromLatitude === toLatitude) {
    return null;
  }
  const a = fromLatitude * RADIANS;
  const b = toLatitude * RADIANS;
  const across = (toLongitude - fromLongitude) * RADIANS;
  const east = Math.sin(across) * Math.cos(b);
  const north = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(across);
  return (Math.round(Math.atan2(east, north) / RADIANS) + 360) % 360;
}
