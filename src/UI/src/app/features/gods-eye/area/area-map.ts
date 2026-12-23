import { formatNumber } from '../../../core/i18n/format';
import { CATEGORICAL } from '../../../core/theme/palette';
import { OverlayCollection, OverlayFeature, OverlayValue } from '../../../interfaces/catalog';
import { MapFeatureLayer } from '../../../shared/map/choropleth-map/map-types';
import { AreaShape, areaKm2, circleRing, LngLat, measurePath } from './area-geometry';

/**
 * How the area and the measured line are drawn on God's Eye (wave C, ADR-0075): the area as a light fill with an
 * outline, the lines (a polygon being drawn, the measured legs) and the points clicked. Three layers with fixed ids,
 * colours and tooltips, so a new click only gives the map new data (no rebuild of the layers).
 */

/** Map layer ids of the area drawn: the area, its lines, its points. */
export const AREA_SHAPE_LAYER = 'area-shape';
export const AREA_LINES_LAYER = 'area-lines';
export const AREA_POINTS_LAYER = 'area-points';

/**
 * One accent for everything drawn: a categorical slot (themed on the dark surface), never a rating colour, nor the
 * trains' violet or the live layers' red.
 */
export const AREA_COLOR = CATEGORICAL[4];

/** "12.4 km": a straight-line distance, finer when short. */
export function kmText(km: number): string {
  const decimals = km < 1 ? 2 : km < 100 ? 1 : 0;
  return $localize`:A straight-line distance in kilometres, e.g. "12.4 km"@@area.text.km:${formatNumber(km, decimals)}:km: km`;
}

/** "452.3 km²": an area, finer when small. */
export function km2Text(km2: number): string {
  const decimals = km2 < 10 ? 2 : km2 < 1000 ? 1 : 0;
  return $localize`:An area in square kilometres, e.g. "452.3 km²"@@area.text.km2:${formatNumber(km2, decimals)}:km2: km²`;
}

const AREA_NAME = $localize`:Tooltip title of the area drawn on God's Eye's map@@area.map.areaName:Drawn area`;
const LINE_NAME = $localize`:Tooltip title of a line drawn on God's Eye's map (a polygon's sides or a measured leg)@@area.map.lineName:Drawn line`;
const STRAIGHT = $localize`:Said after a distance on God's Eye's map, as it is not by road@@area.map.straight:straight-line distance`;

/** Every tooltip of the drawing reads its line from the feature, so the layer's function never changes. */
const describeDetail = (properties: Readonly<Record<string, OverlayValue>>): readonly string[] =>
  typeof properties['detail'] === 'string' && properties['detail'] !== ''
    ? [properties['detail']]
    : [];

/** What is drawn: the finished area, the points of the tool in use and the measured line. */
export interface AreaDrawing {
  readonly shape: AreaShape | null;
  /** The circle's centre or the polygon's corners while drawing. */
  readonly draft: readonly LngLat[];
  /** Whether the draft is a polygon's corners (else a circle's centre). */
  readonly draftPolygon: boolean;
  readonly measure: readonly LngLat[];
  /** The point whose surroundings are listed. */
  readonly around: LngLat | null;
}

/** The three layers of the drawing; none when nothing is drawn and no tool is on (`visible` false). */
export function areaLayers(drawing: AreaDrawing, visible: boolean): MapFeatureLayer[] {
  if (!visible) {
    return [];
  }
  const shapes: OverlayFeature[] = [];
  const lines: OverlayFeature[] = [];
  const points: OverlayFeature[] = [];
  if (drawing.shape) {
    const ring =
      drawing.shape.kind === 'circle'
        ? circleRing(drawing.shape.center, drawing.shape.radiusKm)
        : [...drawing.shape.ring, drawing.shape.ring[0]];
    shapes.push(
      feature('area', AREA_NAME, km2Text(areaKm2(drawing.shape)), {
        type: 'Polygon',
        coordinates: [ring],
      }),
    );
  }
  drawing.draft.forEach((p, i) =>
    points.push(
      feature(`draft-${i}`, drawing.draftPolygon ? cornerName(i + 1) : CENTRE_NAME, '', {
        type: 'Point',
        coordinates: p,
      }),
    ),
  );
  if (drawing.draftPolygon && drawing.draft.length >= 2) {
    lines.push(
      feature('draft-line', LINE_NAME, '', {
        type: 'LineString',
        coordinates: drawing.draft,
      }),
    );
  }
  if (drawing.around) {
    points.push(feature('around', AROUND_NAME, '', { type: 'Point', coordinates: drawing.around }));
  }
  const legs = measurePath(drawing.measure).legs;
  drawing.measure.forEach((p, i) =>
    points.push(feature(`measure-${i}`, pointName(i + 1), '', { type: 'Point', coordinates: p })),
  );
  legs.forEach((km, i) =>
    lines.push(
      feature(`leg-${i}`, LINE_NAME, `${kmText(km)}, ${STRAIGHT}`, {
        type: 'LineString',
        coordinates: [drawing.measure[i], drawing.measure[i + 1]],
      }),
    ),
  );
  const common = { color: AREA_COLOR, describe: describeDetail, noCard: true } as const;
  return [
    { id: AREA_SHAPE_LAYER, kind: 'polygon', data: collection(shapes), ...common },
    { id: AREA_LINES_LAYER, kind: 'line', data: collection(lines), ...common },
    { id: AREA_POINTS_LAYER, kind: 'point', data: collection(points), ...common },
  ];
}

const AROUND_NAME = $localize`:Tooltip title of the point on God's Eye's map whose surroundings are listed@@area.map.around:Your point`;
const CENTRE_NAME = $localize`:Tooltip title of the centre clicked for a circle on God's Eye's map@@area.map.centre:Centre`;

function cornerName(n: number): string {
  return $localize`:Tooltip title of a corner clicked for a polygon on God's Eye's map, e.g. "Corner 3"@@area.map.corner:Corner ${formatNumber(n)}:n:`;
}

function pointName(n: number): string {
  return $localize`:Tooltip title of a point clicked to measure on God's Eye's map, e.g. "Point 3"@@area.map.point:Point ${formatNumber(n)}:n:`;
}

function feature(
  id: string,
  name: string,
  detail: string,
  geometry: { readonly type: OverlayFeature['geometry']['type']; readonly coordinates: unknown },
): OverlayFeature {
  return { type: 'Feature', id, properties: { id, name, detail }, geometry };
}

function collection(features: OverlayFeature[]): OverlayCollection {
  return { type: 'FeatureCollection', features };
}
