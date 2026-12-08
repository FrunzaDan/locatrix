import { yearOf } from '../../../core/data/observation-parts';
import { defaultPeriod, KindOf } from '../../../core/data/indicator-kind';
import { formatPeriod } from '../../../core/i18n/format';
import { IndicatorDirection, OverlayCollection } from '../../../interfaces/catalog';
import { BoundaryFeature } from '../../../interfaces/geography';
import { rankMap, rankValues } from '../../../shared/analytics/insights';
import { distanceKm } from '../../../shared/live/live-near';
import { MapBounds } from '../../../shared/map/choropleth-map/map-types';
import { pointPosition } from '../../../shared/map/nearby';
import { inYear, YearFilter } from '../../../shared/map/overlay-time';
import { featureHolds } from './coordinates';

/**
 * What the command box's analyst questions compute in the browser from loaded files (wave C, ADR-0075): points inside
 * a polygon or a box, a place's centroid, straight-line (great-circle) distances, the period a question means, and
 * ranks as the app ranks elsewhere. Pure; `analyst-answer.ts` words the results.
 */

/** Where points are counted: inside a place's polygon, or inside a box (a tiled level's place, or the view). */
export type CountRegion =
  | { readonly kind: 'polygon'; readonly feature: BoundaryFeature }
  | { readonly kind: 'box'; readonly box: MapBounds };

/** A layer's points inside the region (the year shown, for a layer by year), and those without coordinates. */
export function countPoints(
  collection: OverlayCollection,
  region: CountRegion,
  filter?: YearFilter,
): { readonly count: number; readonly unplaced: number } {
  let count = 0;
  let unplaced = 0;
  for (const feature of collection.features) {
    if (!inYear(feature, filter)) {
      continue;
    }
    const position = pointPosition(feature);
    if (!position) {
      unplaced++;
      continue;
    }
    const [lng, lat] = position;
    const inside =
      region.kind === 'box'
        ? lng >= region.box[0] &&
          lng <= region.box[2] &&
          lat >= region.box[1] &&
          lat <= region.box[3]
        : featureHolds(region.feature, { lat, lng });
    if (inside) {
      count++;
    }
  }
  return { count, unplaced };
}

type Ring = readonly (readonly number[])[];

/**
 * A place's centroid [lng, lat]: the area-weighted centre of its outer rings (planar in degrees, which is close enough
 * for a place of a country), or the mean of its corners when the rings have no area; null without coordinates.
 */
export function polygonCentroid(feature: BoundaryFeature): readonly [number, number] | null {
  const coordinates = feature.geometry.coordinates;
  if (!Array.isArray(coordinates)) {
    return null;
  }
  const polygons =
    feature.geometry.type === 'Polygon'
      ? [coordinates as readonly Ring[]]
      : (coordinates as readonly (readonly Ring[])[]);
  let area = 0;
  let x = 0;
  let y = 0;
  let sumX = 0;
  let sumY = 0;
  let corners = 0;
  for (const rings of polygons) {
    const ring = rings[0] ?? [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const cross = xj * yi - xi * yj;
      area += cross;
      x += (xj + xi) * cross;
      y += (yj + yi) * cross;
      sumX += xi;
      sumY += yi;
      corners++;
    }
  }
  if (corners === 0) {
    return null;
  }
  return Math.abs(area) > 1e-12
    ? [x / (3 * area), y / (3 * area)]
    : [sumX / corners, sumY / corners];
}

/** The centre [lng, lat] of a [west, south, east, north] box. */
export function boxCentre(box: MapBounds): readonly [number, number] {
  return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
}

/** A point of a layer and its straight-line distance. */
export interface NearPoint {
  readonly id: string;
  readonly name: string;
  readonly km: number;
  readonly position: readonly [number, number];
}

/** The `k` points nearest to `from` [lng, lat] (great-circle, straight line), ties by name then id. */
export function nearestPoints(
  collection: OverlayCollection,
  from: readonly [number, number],
  filter?: YearFilter,
  k = 3,
): { readonly points: readonly NearPoint[]; readonly unplaced: number } {
  const points: NearPoint[] = [];
  let unplaced = 0;
  for (const feature of collection.features) {
    if (!inYear(feature, filter)) {
      continue;
    }
    const position = pointPosition(feature);
    if (!position) {
      unplaced++;
      continue;
    }
    points.push({
      id: feature.properties.id,
      name: feature.properties.name,
      km: distanceKm(from[1], from[0], position[1], position[0]),
      position,
    });
  }
  points.sort(
    (a, b) =>
      a.km - b.km || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return { points: points.slice(0, k), unplaced };
}

/**
 * The period a question means: the latest period of the year asked (a monthly indicator's December), or without a
 * year the latest one (a modelled indicator's: the one holding this year, ADR-0041); null when the year has none.
 */
export function pickPeriod(
  periods: readonly string[],
  year: string | null,
  indicator: KindOf | null | undefined,
): string | null {
  const sorted = [...periods].sort();
  if (year) {
    return sorted.filter((p) => yearOf(p) === year).at(-1) ?? null;
  }
  const latestFirst = sorted.slice().reverse();
  return defaultPeriod(latestFirst, indicator, latestFirst[0]) ?? null;
}

/** "2019–2024", or the one period, for "the periods are …". */
export function periodSpan(periods: readonly string[]): string {
  const sorted = [...periods].sort();
  const first = sorted[0];
  const last = sorted.at(-1);
  return first === last ? formatPeriod(first) : `${formatPeriod(first)}–${formatPeriod(last)}`;
}

/** A place of a ranking: its value and its rank among the places with a value (ties share the better rank). */
export interface RankedPlace {
  readonly id: string;
  readonly value: number;
  readonly rank: number;
}

/**
 * The first `n` places of the ranking (`top`, rank 1 first) or the last `n` (`bottom`, the last first), ranked as the
 * app ranks elsewhere (`rankValues`, `rankMap`: rank 1 = best with a direction, else the highest). Ties by id.
 */
export function rankedPlaces(
  values: ReadonlyMap<string, number>,
  direction: IndicatorDirection | undefined,
  end: 'top' | 'bottom',
  n: number,
): RankedPlace[] {
  const finite = new Map([...values].filter(([, v]) => Number.isFinite(v)));
  const sorted = [...finite]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .reduce((m, [id, v]) => m.set(id, v), new Map<string, number>());
  const order = rankValues(sorted, direction);
  const ranks = rankMap(order);
  const list = order.map((r) => ({ id: r.geoId, value: r.value, rank: ranks.get(r.geoId)! }));
  return end === 'top' ? list.slice(0, n) : list.slice(-n).reverse();
}
