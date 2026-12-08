import { distanceKm } from '../../../shared/live/live-near';
import { MapBounds } from '../../../shared/map/choropleth-map/map-types';

/**
 * The geometry of an area drawn on God's Eye (wave C, ADR-0075), worked out in the browser: whether a point, a box or
 * a place's outline is inside a circle or a polygon, the area in km², straight-line (great-circle) distances, and the
 * area's text in the link. Pure functions; positions are [longitude, latitude] in degrees.
 */

/** A position as [longitude, latitude]. */
export type LngLat = readonly [number, number];

/** A finished area: a circle (centre and radius) or a polygon (its corners, not closed). */
export type AreaShape =
  | { readonly kind: 'circle'; readonly center: LngLat; readonly radiusKm: number }
  | { readonly kind: 'polygon'; readonly ring: readonly LngLat[] };

/** Corners of a polygon and points of a measured line, at most (also the most a link may carry). */
export const MAX_VERTICES = 50;
/** The largest radius a link may carry, in km: more than any country God's Eye draws. */
export const MAX_RADIUS_KM = 5000;

const EARTH_RADIUS_KM = 6371.0088;
const KM_PER_DEGREE = (Math.PI * EARTH_RADIUS_KM) / 180;
const rad = (deg: number): number => (deg * Math.PI) / 180;
const deg = (r: number): number => (r * 180) / Math.PI;

/** Straight-line (great-circle) distance between two positions in km. */
export function greatCircleKm(a: LngLat, b: LngLat): number {
  return distanceKm(a[1], a[0], b[1], b[0]);
}

/** A measured line: each leg's straight-line length and the total, in km. */
export interface MeasuredPath {
  readonly legs: readonly number[];
  readonly totalKm: number;
}

export function measurePath(points: readonly LngLat[]): MeasuredPath {
  const legs: number[] = [];
  for (let i = 1; i < points.length; i++) {
    legs.push(greatCircleKm(points[i - 1], points[i]));
  }
  return { legs, totalKm: legs.reduce((sum, km) => sum + km, 0) };
}

/** Whether a position lies inside a ring (even-odd rule on longitude and latitude, as GeoJSON is drawn). */
export function pointInRing(p: LngLat, ring: readonly LngLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Whether a position lies inside the area (a circle by great-circle distance). */
export function pointInShape(p: LngLat, shape: AreaShape): boolean {
  return shape.kind === 'circle'
    ? greatCircleKm(shape.center, p) <= shape.radiusKm
    : pointInRing(p, shape.ring);
}

/** The area's [west, south, east, north]. */
export function shapeBox(shape: AreaShape): MapBounds {
  if (shape.kind === 'polygon') {
    return ringBox(shape.ring);
  }
  const [lng, lat] = shape.center;
  const dLat = shape.radiusKm / KM_PER_DEGREE;
  const cos = Math.max(Math.cos(rad(lat)), 1e-6);
  const dLng = Math.min(180, dLat / cos);
  return [lng - dLng, Math.max(-90, lat - dLat), lng + dLng, Math.min(90, lat + dLat)];
}

export function ringBox(ring: readonly LngLat[]): MapBounds {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [x, y] of ring) {
    west = Math.min(west, x);
    south = Math.min(south, y);
    east = Math.max(east, x);
    north = Math.max(north, y);
  }
  return [west, south, east, north];
}

/** The area in km²: a circle as a spherical cap, a polygon on the sphere (the ring area of RFC 7946 tools). */
export function areaKm2(shape: AreaShape): number {
  if (shape.kind === 'circle') {
    return 2 * Math.PI * EARTH_RADIUS_KM ** 2 * (1 - Math.cos(shape.radiusKm / EARTH_RADIUS_KM));
  }
  const ring = shape.ring;
  const n = ring.length;
  if (n < 3) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const c = ring[(i + 2) % n];
    sum += (rad(c[0]) - rad(a[0])) * Math.sin(rad(b[1]));
  }
  return Math.abs((sum * EARTH_RADIUS_KM ** 2) / 2);
}

/** A circle as a closed ring of `steps` corners (for drawing it), each at the radius from the centre. */
export function circleRing(center: LngLat, radiusKm: number, steps = 64): LngLat[] {
  const lat1 = rad(center[1]);
  const lng1 = rad(center[0]);
  const d = radiusKm / EARTH_RADIUS_KM;
  const ring: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (2 * Math.PI * (i % steps)) / steps;
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing),
    );
    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(d) * Math.cos(lat1),
        Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
      );
    ring.push([deg(lng2), deg(lat2)]);
  }
  return ring;
}

/** Whether segments ab and cd cross or touch (in longitude and latitude). */
export function segmentsMeet(a: LngLat, b: LngLat, c: LngLat, d: LngLat): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) {
    return true;
  }
  return (
    (o1 === 0 && onSegment(a, c, b)) ||
    (o2 === 0 && onSegment(a, d, b)) ||
    (o3 === 0 && onSegment(c, a, d)) ||
    (o4 === 0 && onSegment(c, b, d))
  );
}

function orient(a: LngLat, b: LngLat, c: LngLat): number {
  const v = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
  return v === 0 ? 0 : v > 0 ? 1 : 2;
}

function onSegment(a: LngLat, b: LngLat, c: LngLat): boolean {
  return (
    b[0] <= Math.max(a[0], c[0]) &&
    b[0] >= Math.min(a[0], c[0]) &&
    b[1] <= Math.max(a[1], c[1]) &&
    b[1] >= Math.min(a[1], c[1])
  );
}

/** Whether any edge of ring `a` crosses an edge of ring `b` (both taken as closed). */
function edgesCross(a: readonly LngLat[], b: readonly LngLat[]): boolean {
  for (let i = 0; i < a.length; i++) {
    const p = a[i];
    const q = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segmentsMeet(p, q, b[j], b[(j + 1) % b.length])) {
        return true;
      }
    }
  }
  return false;
}

/** Shortest distance in km from a point to segment ab, on a flat projection around the point (small areas). */
function pointToSegmentKm(p: LngLat, a: LngLat, b: LngLat): number {
  const cos = Math.cos(rad(p[1]));
  const ax = (a[0] - p[0]) * cos * KM_PER_DEGREE;
  const ay = (a[1] - p[1]) * KM_PER_DEGREE;
  const bx = (b[0] - p[0]) * cos * KM_PER_DEGREE;
  const by = (b[1] - p[1]) * KM_PER_DEGREE;
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** How a place lies in the area. */
export type Relation = 'inside' | 'partly' | 'outside';

/** The corners of a box as a ring. */
export function boxRing(box: MapBounds): LngLat[] {
  const [w, s, e, n] = box;
  return [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ];
}

/** Whether a [west, south, east, north] box meets the area (a line's or an area's box "in or crossing" it). */
export function boxMeetsShape(box: MapBounds, shape: AreaShape): boolean {
  return boxRelation(box, shape) !== 'outside';
}

/** How a box lies in the area: wholly inside, partly (it meets the area) or outside. */
export function boxRelation(box: MapBounds, shape: AreaShape): Relation {
  return ringsRelation([boxRing(box)], box, shape);
}

/**
 * How a place's outline lies in the area. `rings` are the outer rings of its polygons; `box` their box. Wholly inside
 * when every corner is inside and (for a polygon) no edge of the area crosses the outline; partly when they meet.
 */
export function ringsRelation(
  rings: readonly (readonly LngLat[])[],
  box: MapBounds,
  shape: AreaShape,
): Relation {
  const area = shapeBox(shape);
  if (!(box[0] <= area[2] && area[0] <= box[2] && box[1] <= area[3] && area[1] <= box[3])) {
    return 'outside';
  }
  let inside = 0;
  let total = 0;
  for (const ring of rings) {
    for (const p of ring) {
      total++;
      if (pointInShape(p, shape)) {
        inside++;
      }
    }
  }
  if (total === 0) {
    return 'outside';
  }
  if (shape.kind === 'circle') {
    if (inside === total) {
      return 'inside';
    }
    if (inside > 0 || rings.some((r) => pointInRing(shape.center, r))) {
      return 'partly';
    }
    return rings.some((ring) =>
      ring.some(
        (p, i) => pointToSegmentKm(shape.center, p, ring[(i + 1) % ring.length]) <= shape.radiusKm,
      ),
    )
      ? 'partly'
      : 'outside';
  }
  const crossing = rings.some((r) => edgesCross(r, shape.ring));
  if (inside === total && !crossing) {
    return 'inside';
  }
  if (inside > 0 || crossing || shape.ring.some((p) => rings.some((r) => pointInRing(p, r)))) {
    return 'partly';
  }
  return 'outside';
}

/**
 * Whether two positions are the same point on screen at a zoom (within `pixels`): a second click there is the
 * double-click that finishes a polygon or a measure. MapLibre's world is 512 px wide at zoom 0.
 */
export function samePoint(a: LngLat, b: LngLat, zoom: number, pixels = 6): boolean {
  const metresPerPixel = (40075016.686 * Math.cos(rad(a[1]))) / (512 * 2 ** zoom);
  return greatCircleKm(a, b) * 1000 <= pixels * Math.max(metresPerPixel, 0.01);
}

// ── The link: `c:<lng>,<lat>,<radius km>` or `p:<lng> <lat>;<lng> <lat>;… ` ──

/** A coordinate as the link writes it: at most 5 decimals (about a metre), no trailing zeros. */
function coordinate(value: number): string {
  return String(Number(value.toFixed(5)));
}

/** The area as the link's `area` value. */
export function formatAreaParam(shape: AreaShape): string {
  if (shape.kind === 'circle') {
    const [lng, lat] = shape.center;
    return `c:${coordinate(lng)},${coordinate(lat)},${String(Number(shape.radiusKm.toFixed(3)))}`;
  }
  return `p:${shape.ring
    .slice(0, MAX_VERTICES)
    .map(([lng, lat]) => `${coordinate(lng)} ${coordinate(lat)}`)
    .join(';')}`;
}

/** The link's `area` value as an area; null when it is absent or not a valid one. */
export function parseAreaParam(text: string | null | undefined): AreaShape | null {
  if (!text) {
    return null;
  }
  if (text.startsWith('c:')) {
    const parts = text.slice(2).split(',');
    if (parts.length !== 3) {
      return null;
    }
    const [lng, lat, radius] = parts.map(strictNumber);
    if (!validPosition(lng, lat) || !(radius > 0 && radius <= MAX_RADIUS_KM)) {
      return null;
    }
    return { kind: 'circle', center: [lng, lat], radiusKm: radius };
  }
  if (text.startsWith('p:')) {
    const corners = text.slice(2).split(';');
    if (corners.length < 3 || corners.length > MAX_VERTICES) {
      return null;
    }
    const ring: LngLat[] = [];
    for (const corner of corners) {
      const parts = corner.trim().split(/\s+/);
      if (parts.length !== 2) {
        return null;
      }
      const [lng, lat] = parts.map(strictNumber);
      if (!validPosition(lng, lat)) {
        return null;
      }
      ring.push([lng, lat]);
    }
    // Corners on one line (or all at one point) enclose nothing.
    return planarArea(ring) > 0 ? { kind: 'polygon', ring } : null;
  }
  return null;
}

/** Whether a polygon's corners enclose something (not all on one line). */
export function enclosesArea(ring: readonly LngLat[]): boolean {
  return ring.length >= 3 && planarArea(ring) > 0;
}

/** Twice the area of a ring in degrees² (shoelace): 0 when its corners are on one line. */
function planarArea(ring: readonly LngLat[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum);
}

function strictNumber(text: string): number {
  return /^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : NaN;
}

function validPosition(lng: number, lat: number): boolean {
  return (
    Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90
  );
}

/** Whether two areas are the same (as the link writes them). */
export function sameShape(a: AreaShape | null, b: AreaShape | null): boolean {
  return a === b || (!!a && !!b && formatAreaParam(a) === formatAreaParam(b));
}
