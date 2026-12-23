import { BoundaryFeature } from '../../../interfaces/geography';

/**
 * Pure helpers of the small maps (`lx-small-map`, UX wave 3, ADR-0079): boundary polygons drawn as plain SVG paths, so a
 * page can show six maps without six MapLibre maps. Nothing here reads data or says anything about a value.
 */

/** One place as the small map draws it: its SVG path and its box in the map's own units. */
export interface SmallMapShape {
  readonly id: string;
  readonly name: string;
  /** The SVG path of every ring (holes drawn with `fill-rule: evenodd`). */
  readonly d: string;
  /** [minX, minY, maxX, maxY] in the map's units (y down). */
  readonly box: readonly [number, number, number, number];
}

/** Every place of a boundary file laid out in one frame `width` wide. */
export interface SmallMapLayout {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly SmallMapShape[];
  /** Where a position falls: its units from the west and north edges are `x` and `y` per degree. Absent when empty. */
  readonly frame?: {
    readonly west: number;
    readonly north: number;
    readonly x: number;
    readonly y: number;
  };
}

/** A circle to draw over a small map: its centre [lng, lat] and its radius in km. */
export interface SmallMapCircle {
  readonly center: readonly [number, number];
  readonly radiusKm: number;
}

/** The width of a small map in its own units (its `viewBox`); the drawing scales to any size on the page. */
export const SMALL_MAP_WIDTH = 320;
/** Points closer than this (in map units) to the last kept one are left out: under 0.4 % of the width, unseen. */
const MIN_STEP = 1.2;

type Position = readonly [number, number];

/** Each polygon's rings of a Polygon or MultiPolygon, as positions; anything else is skipped. */
export function featureRings(feature: BoundaryFeature): Position[][] {
  const isPosition = (p: unknown): p is Position =>
    Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number';
  const isRing = (r: unknown): r is Position[] => Array.isArray(r) && r.every(isPosition);
  const polygons: unknown[] =
    feature.geometry.type === 'MultiPolygon'
      ? ((feature.geometry.coordinates as unknown[]) ?? [])
      : [feature.geometry.coordinates];
  return polygons.flatMap((polygon) =>
    Array.isArray(polygon) ? polygon.filter(isRing).filter((r) => r.length >= 3) : [],
  );
}

/**
 * Lays out the features in one frame `width` wide: an equirectangular projection with the longitude shrunk by the
 * cosine of the middle latitude (true shapes for a country-sized area), north up. Each ring is a path rounded to 0.1
 * unit, with points closer than {@link MIN_STEP} to the last one dropped. Empty for features without coordinates.
 */
export function layoutShapes(
  features: readonly BoundaryFeature[],
  width = SMALL_MAP_WIDTH,
): SmallMapLayout {
  const rings = features.map((f) => featureRings(f));
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const ring of rings.flat(2)) {
    minLon = Math.min(minLon, ring[0]);
    maxLon = Math.max(maxLon, ring[0]);
    minLat = Math.min(minLat, ring[1]);
    maxLat = Math.max(maxLat, ring[1]);
  }
  if (!Number.isFinite(minLon) || maxLon === minLon || maxLat === minLat) {
    return { width, height: 0, shapes: [] };
  }
  const shrink = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const k = width / ((maxLon - minLon) * shrink);
  const height = round((maxLat - minLat) * k);
  const project = (p: Position): Position => [
    round((p[0] - minLon) * shrink * k),
    round((maxLat - p[1]) * k),
  ];
  const shapes = features.flatMap((feature, i): SmallMapShape[] => {
    const projected = rings[i].map((ring) => thin(ring.map(project)));
    const points = projected.flat();
    if (points.length === 0) {
      return [];
    }
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return [
      {
        id: feature.properties?.id ?? feature.id,
        name: feature.properties?.name ?? feature.id,
        d: projected.map(ringPath).join(''),
        box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      },
    ];
  });
  return { width, height, shapes, frame: { west: minLon, north: maxLat, x: shrink * k, y: k } };
}

/** The ring without the points closer than {@link MIN_STEP} to the last kept one (the last point always kept). */
export function thin(ring: readonly Position[]): Position[] {
  const kept: Position[] = [];
  ring.forEach((p, i) => {
    const last = kept.at(-1);
    if (
      !last ||
      i === ring.length - 1 ||
      Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) >= MIN_STEP
    ) {
      kept.push(p);
    }
  });
  return kept.length >= 3 ? kept : [];
}

function ringPath(ring: readonly Position[]): string {
  return ring.length === 0 ? '' : `M${ring.map((p) => `${p[0]} ${p[1]}`).join('L')}Z`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

const layouts = new WeakMap<readonly BoundaryFeature[], SmallMapLayout>();

/**
 * {@link layoutShapes} once per features array: the maps of one page share one boundary file, so it is projected once
 * (only at the default width).
 */
export function cachedLayout(features: readonly BoundaryFeature[]): SmallMapLayout {
  let layout = layouts.get(features);
  if (!layout) {
    layout = layoutShapes(features);
    layouts.set(features, layout);
  }
  return layout;
}

const KM_PER_DEGREE = (Math.PI * 6371.0088) / 180;

/** The circle in the map's units (an ellipse: the projection is true only at its middle latitude); null when empty. */
export function circleOn(
  layout: Pick<SmallMapLayout, 'frame'>,
  circle: SmallMapCircle,
): { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number } | null {
  const frame = layout.frame;
  if (!frame) {
    return null;
  }
  const [lng, lat] = circle.center;
  const degrees = circle.radiusKm / KM_PER_DEGREE;
  return {
    cx: round((lng - frame.west) * frame.x),
    cy: round((frame.north - lat) * frame.y),
    rx: round((degrees / Math.cos((lat * Math.PI) / 180)) * frame.x),
    ry: round(degrees * frame.y),
  };
}

/** Where the tooltip of a shape sits, in % of the map's box: above the middle of the shape's box. */
export function tooltipAnchor(
  shape: Pick<SmallMapShape, 'box'>,
  layout: Pick<SmallMapLayout, 'width' | 'height'>,
): { readonly left: number; readonly top: number } {
  const [x0, y0, x1] = shape.box;
  return {
    left: layout.width > 0 ? (((x0 + x1) / 2) * 100) / layout.width : 50,
    top: layout.height > 0 ? (y0 * 100) / layout.height : 0,
  };
}

/** The index a roving-focus key moves to in a list of `count` (arrows wrap, Home and End); null for other keys. */
export function rovingIndex(key: string, at: number, count: number): number | null {
  if (count === 0) {
    return null;
  }
  switch (key) {
    case 'ArrowDown':
    case 'ArrowRight':
      return (at + 1) % count;
    case 'ArrowUp':
    case 'ArrowLeft':
      return (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
