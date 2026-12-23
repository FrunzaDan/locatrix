import { IndicatorDefinition, OverlayCollection } from '../../../interfaces/catalog';
import { BoundaryCollection, BoundaryFeature } from '../../../interfaces/geography';
import { isCategorical } from '../../../shared/indicators/indicator-traits';
import { LiveEvent } from '../../../shared/live/live-feed';
import { MapBounds } from '../../../shared/map/choropleth-map/map-types';
import { overlayFeatureBounds } from '../../../shared/map/in-view';
import { pointPosition } from '../../../shared/map/nearby';
import { FeatureTest } from '../../../shared/map/overlay-kinds';
import { PlaceBox } from '../view-summary/view-summary';
import {
  AreaShape,
  boxMeetsShape,
  boxRelation,
  LngLat,
  pointInShape,
  ringBox,
  ringsRelation,
  shapeBox,
} from './area-geometry';

/**
 * The report of an area drawn on God's Eye (wave C, ADR-0075), worked out in the browser from files already loaded:
 * an overlay's features inside (points inside; lines and areas whose box meets the area, "in or crossing"), the places
 * of the level shown wholly or partly inside (by their outlines, or by their boxes for a level drawn from tiles), the
 * fill indicator's values there and a total when the indicator adds up, and live events inside.
 */

/** Whether two boxes meet (edges included). */
function boxesMeet(a: MapBounds, b: MapBounds): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/**
 * An overlay's features in the area, of those the map draws (the year shown, the kinds not switched off): a point when it is inside, a line or an
 * area when its box meets the area.
 */
export function featuresInShape(
  collection: OverlayCollection,
  shape: AreaShape,
  drawn?: FeatureTest,
): number {
  const area = shapeBox(shape);
  let n = 0;
  for (const feature of collection.features) {
    if (drawn && !drawn(feature)) {
      continue;
    }
    if (feature.geometry.type === 'Point') {
      const p = pointPosition(feature);
      if (p && p[0] >= area[0] && p[0] <= area[2] && p[1] >= area[1] && p[1] <= area[3]) {
        n += pointInShape(p, shape) ? 1 : 0;
      }
      continue;
    }
    const box = overlayFeatureBounds(feature);
    if (box && boxesMeet(box, area) && boxMeetsShape(box, shape)) {
      n++;
    }
  }
  return n;
}

/** A place's outer rings (one per polygon) and their box, cached per feature object. */
interface Outline {
  readonly rings: readonly (readonly LngLat[])[];
  readonly box: MapBounds;
}

const outlineCache = new WeakMap<BoundaryFeature, Outline | null>();

export function placeOutline(feature: BoundaryFeature): Outline | null {
  if (outlineCache.has(feature)) {
    return outlineCache.get(feature) ?? null;
  }
  const polygons: unknown[] =
    feature.geometry.type === 'Polygon'
      ? [feature.geometry.coordinates]
      : Array.isArray(feature.geometry.coordinates)
        ? feature.geometry.coordinates
        : [];
  const rings: LngLat[][] = [];
  for (const polygon of polygons) {
    const outer = Array.isArray(polygon) ? (polygon[0] as unknown) : null;
    if (!Array.isArray(outer)) {
      continue;
    }
    const ring = outer.filter(
      (p): p is LngLat =>
        Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p.length >= 2,
    );
    if (ring.length >= 3) {
      rings.push(ring);
    }
  }
  const outline =
    rings.length > 0
      ? {
          rings,
          box: rings
            .map(ringBox)
            .reduce<MapBounds>(
              (a, b) => [
                Math.min(a[0], b[0]),
                Math.min(a[1], b[1]),
                Math.max(a[2], b[2]),
                Math.max(a[3], b[3]),
              ],
              [Infinity, Infinity, -Infinity, -Infinity],
            ),
        }
      : null;
  outlineCache.set(feature, outline);
  return outline;
}

/** The places of a level in the area: wholly inside, partly inside, and those whose outline or box is not known. */
export interface PlacesInArea {
  readonly inside: readonly string[];
  readonly partly: readonly string[];
  readonly unknown: number;
}

/** The places of a boundary file in the area, by their outlines. */
export function placesInShape(collection: BoundaryCollection, shape: AreaShape): PlacesInArea {
  const inside: string[] = [];
  const partly: string[] = [];
  let unknown = 0;
  for (const feature of collection.features) {
    const outline = placeOutline(feature);
    if (!outline) {
      unknown++;
      continue;
    }
    const relation = ringsRelation(outline.rings, outline.box, shape);
    if (relation === 'inside') {
      inside.push(feature.id);
    } else if (relation === 'partly') {
      partly.push(feature.id);
    }
  }
  return { inside, partly, unknown };
}

/** The places of a level drawn from tiles in the area, by their boxes ("by bounds"). */
export function placesInShapeByBounds(boxes: readonly PlaceBox[], shape: AreaShape): PlacesInArea {
  const inside: string[] = [];
  const partly: string[] = [];
  let unknown = 0;
  for (const place of boxes) {
    if (!place.box) {
      unknown++;
      continue;
    }
    const relation = boxRelation(place.box, shape);
    if (relation === 'inside') {
      inside.push(place.id);
    } else if (relation === 'partly') {
      partly.push(place.id);
    }
  }
  return { inside, partly, unknown };
}

/** A place in the area and its value of the fill indicator (null: none, or a coverage gap). */
export interface PlaceValue {
  readonly id: string;
  readonly value: number | null;
}

/** The places with their values, highest first; those without a value last, by id (a stable order). */
export function placeValues(
  ids: readonly string[],
  values: ReadonlyMap<string, number>,
): PlaceValue[] {
  return ids
    .map((id) => {
      const value = values.get(id);
      return { id, value: value !== undefined && Number.isFinite(value) ? value : null };
    })
    .sort((a, b) =>
      a.value === null || b.value === null
        ? (a.value === null ? 1 : 0) - (b.value === null ? 1 : 0) || compareText(a.id, b.id)
        : b.value - a.value || compareText(a.id, b.id),
    );
}

/** Whether the indicator's values may be added up over places: a count or an absolute amount, never a rate or share. */
export function addable(
  indicator: Pick<IndicatorDefinition, 'aggregation' | 'categories'> | null | undefined,
  publishedView: boolean,
): boolean {
  return (
    !!indicator && indicator.aggregation === 'sum' && !isCategorical(indicator) && publishedView
  );
}

/** The sum over the places with a value, how many were added and how many had none. */
export interface AreaTotal {
  readonly total: number;
  readonly counted: number;
  readonly missing: number;
}

export function totalOf(
  ids: readonly string[],
  values: ReadonlyMap<string, number>,
): AreaTotal | null {
  let total = 0;
  let counted = 0;
  for (const id of ids) {
    const value = values.get(id);
    if (value !== undefined && Number.isFinite(value)) {
      total += value;
      counted++;
    }
  }
  return counted > 0 ? { total, counted, missing: ids.length - counted } : null;
}

/** Live events inside the area. */
export function eventsInShape(events: readonly LiveEvent[], shape: AreaShape): number {
  let n = 0;
  for (const e of events) {
    if (pointInShape([e.lng, e.lat], shape)) {
      n++;
    }
  }
  return n;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
