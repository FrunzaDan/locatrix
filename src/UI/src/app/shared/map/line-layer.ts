import { OverlayFeature, OverlayGeometry, OverlayValue } from '../../interfaces/catalog';
import { formatNumber } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';

/**
 * Line overlays (ADR-0045): rivers and other lines drawn above the areas and below the points. Pure helpers of the map
 * and of the God's Eye panel, so the order, the widths and what a click selects are the same everywhere.
 */

/** Line width in pixels from the smallest to the largest value of the layer's size property. */
export const LINE_WIDTH: readonly [number, number] = [0.75, 4];

/** Width of a line overlay without a size property. */
export const FIXED_LINE_WIDTH = 1.5;

/** Extra pixels of the selection outline over the line it outlines. */
export const LINE_HIGHLIGHT_EXTRA = 3;

/** Pixels around the pointer in which a thin line still counts as hovered or clicked. */
export const LINE_HIT_SLACK = 3;

/** Pixels around the pointer in which a point still counts as hovered or clicked. */
export const POINT_HIT_SLACK = 4;

/** Drawing order of the overlay kinds: areas at the bottom, then lines, then points on top. */
export function drawOrder(kind: OverlayGeometry): number {
  switch (kind) {
    case 'polygon':
      return 0;
    case 'line':
      return 1;
    default:
      return 2;
  }
}

/** Whether a click on a feature of this kind opens its card (points and lines; an area click selects the place under it). */
export function opensCard(kind: OverlayGeometry): boolean {
  return kind === 'point' || kind === 'line';
}

/** The screen box searched for a feature of this kind around a pointer. */
export function hitBox(
  kind: OverlayGeometry,
  point: { readonly x: number; readonly y: number },
): [[number, number], [number, number]] {
  const slack = kind === 'point' ? POINT_HIT_SLACK : kind === 'line' ? LINE_HIT_SLACK : 0;
  return [
    [point.x - slack, point.y - slack],
    [point.x + slack, point.y + slack],
  ];
}

/**
 * The MapLibre `line-width` of a line overlay: linear over the size property's `domain` (clamped at both ends; a
 * feature without a value gets the smallest width), or {@link FIXED_LINE_WIDTH}.
 */
export function lineWidth(
  sizeBy: { readonly property: string; readonly domain: readonly [number, number] } | undefined,
  extra = 0,
): number | unknown[] {
  if (!sizeBy) {
    return FIXED_LINE_WIDTH + extra;
  }
  const [min, max] = sizeBy.domain;
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['to-number', ['get', sizeBy.property]], min],
    min,
    LINE_WIDTH[0] + extra,
    max,
    LINE_WIDTH[1] + extra,
  ];
}

/** "1 line", "4,917 lines": a line overlay's feature count in the plural form of the language. */
export function lineCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:Size of a line overlay (rivers), plural form "one" (English and Romanian 1)@@lines.overlay.linesOne:${count}:count: line`;
    case 'few':
      return $localize`:Size of a line overlay (rivers), plural form "few" (Romanian 0, 2–19; unused in English)@@lines.overlay.linesFew:${count}:count: lines`;
    default:
      return $localize`:Size of a line overlay (rivers), plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@lines.overlay.linesOther:${count}:count: lines`;
  }
}

/**
 * The feature a card shows for a feature picked on a tiled layer (whose GeoJSON is not loaded): its id and the
 * properties the tile carried (`id`, `name` and every declared property that has a value; tiles have no nulls).
 */
export function pickedCardFeature(pick: {
  readonly featureId: string;
  readonly properties: Readonly<Record<string, OverlayValue>>;
  readonly position?: readonly [number, number];
}): Pick<OverlayFeature, 'id' | 'properties'> & { readonly geometry?: OverlayFeature['geometry'] } {
  const name = pick.properties['name'];
  return {
    id: pick.featureId,
    properties: {
      ...pick.properties,
      id: pick.featureId,
      name: typeof name === 'string' ? name : pick.featureId,
    },
    // A point drawn from tiles keeps the position it was drawn at (wave A: its "Points nearby").
    ...(pick.position ? { geometry: { type: 'Point', coordinates: [...pick.position] } } : {}),
  };
}
