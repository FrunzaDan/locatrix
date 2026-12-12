import { formatNumber } from '../../../core/i18n/format';
import { BoundaryCollection, BoundaryFeature } from '../../../interfaces/geography';

/**
 * Coordinates typed in God's Eye's place search and command box (wave A, ADR-0073): decimal degrees as `lat, lng`,
 * `lat lng` (dot or comma decimals: "45.75, 21.23", "45,75 21,23"), optionally with ° and N/S/E/W, or a `geo:` URI
 * (RFC 5870: "geo:45.75,21.23"). Pure; the page flies there and selects a place only when a loaded polygon holds it.
 */
export interface CoordinatePoint {
  readonly lat: number;
  readonly lng: number;
}

const NUMBER_DOT = String.raw`[-+]?\d{1,3}(?:\.\d+)?`;
const NUMBER_COMMA = String.raw`[-+]?\d{1,3}(?:,\d+)?`;
const LAT_SIDE = String.raw`\s*°?\s*([NS])?`;
const LNG_SIDE = String.raw`\s*°?\s*([EWV])?`;
/** "45.75, 21.23", "45.75 21.23", "45.75;21.23", "45.75° N, 21.23° E". */
const DOT_PAIR = new RegExp(
  String.raw`^(${NUMBER_DOT})${LAT_SIDE}\s*(?:[,;]\s*|\s+)(${NUMBER_DOT})${LNG_SIDE}$`,
  'i',
);
/**
 * "45,75 21,23", "45,75; 21,23" (a comma is the decimal mark, so the pair is split by a space or a semicolon), and
 * "45,74887° N, 21,22724° E" as the app writes it in Romanian: a comma and a space after the N or S letter.
 */
const COMMA_PAIR = new RegExp(
  String.raw`^(${NUMBER_COMMA})${LAT_SIDE}\s*(?:;\s*|(?<=[NS]),\s+|\s+)(${NUMBER_COMMA})${LNG_SIDE}$`,
  'i',
);
/** "geo:45.75,21.23", "geo:45.75,21.23,120;u=35" (altitude and parameters ignored). */
const GEO_URI = new RegExp(
  String.raw`^geo:\s*(${NUMBER_DOT}),\s*(${NUMBER_DOT})(?:,[^;?]*)?(?:[;?].*)?$`,
  'i',
);

/** The point typed, or null when the text is not a pair of decimal coordinates on Earth. */
export function parseCoordinates(text: string): CoordinatePoint | null {
  const value = text.trim();
  const geo = GEO_URI.exec(value);
  if (geo) {
    return onEarth(Number(geo[1]), Number(geo[2]));
  }
  const pair = DOT_PAIR.exec(value) ?? COMMA_PAIR.exec(value);
  if (!pair) {
    return null;
  }
  const number = (s: string) => Number(s.replace(',', '.'));
  const lat = number(pair[1]) * (pair[2]?.toUpperCase() === 'S' ? -1 : 1);
  const lngSide = pair[4]?.toUpperCase();
  const lng = number(pair[3]) * (lngSide === 'W' || lngSide === 'V' ? -1 : 1);
  return onEarth(lat, lng);
}

function onEarth(lat: number, lng: number): CoordinatePoint | null {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null;
}

/** "45.75000° N, 21.23000° E" (five decimals, about a metre; the build's decimal mark). */
export function coordinateText(point: CoordinatePoint): string {
  const lat = `${formatNumber(Math.abs(point.lat), 5)}° ${point.lat < 0 ? SOUTH : NORTH}`;
  const lng = `${formatNumber(Math.abs(point.lng), 5)}° ${point.lng < 0 ? WEST : EAST}`;
  return `${lat}, ${lng}`;
}

const NORTH = $localize`:Letter for north after a latitude (45.75° N)@@command.coordinates.north:N`;
const SOUTH = $localize`:Letter for south after a latitude (45.75° S)@@command.coordinates.south:S`;
const EAST = $localize`:Letter for east after a longitude (21.23° E)@@command.coordinates.east:E`;
const WEST = $localize`:Letter for west after a longitude (21.23° W)@@command.coordinates.west:W`;

/** Whether the point lies in a [west, south, east, north] box (edges included). */
export function inBox(
  point: CoordinatePoint,
  box: readonly [number, number, number, number],
): boolean {
  return point.lng >= box[0] && point.lng <= box[2] && point.lat >= box[1] && point.lat <= box[3];
}

/**
 * The id of the first feature of `collection` whose polygon holds the point (even-odd rule, holes excluded), or null.
 * Never the nearest: a point between polygons (or at sea) holds none.
 */
export function placeAt(point: CoordinatePoint, collection: BoundaryCollection): string | null {
  return collection.features.find((f) => featureHolds(f, point))?.id ?? null;
}

type Ring = readonly (readonly number[])[];

/** Whether a place's polygon holds the point (even-odd rule, holes excluded). */
export function featureHolds(feature: BoundaryFeature, point: CoordinatePoint): boolean {
  const coordinates = feature.geometry.coordinates;
  if (!Array.isArray(coordinates)) {
    return false;
  }
  const polygons =
    feature.geometry.type === 'Polygon'
      ? [coordinates as readonly Ring[]]
      : (coordinates as readonly (readonly Ring[])[]);
  return polygons.some(
    (rings) =>
      rings.length > 0 &&
      ringHolds(rings[0], point) &&
      !rings.slice(1).some((hole) => ringHolds(hole, point)),
  );
}

/** Ray casting: whether a closed ring of [lng, lat] positions holds the point. */
function ringHolds(ring: Ring, { lat, lng }: CoordinatePoint): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}
