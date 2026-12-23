import {
  CircleLayerSpecification,
  ExpressionSpecification,
  LineLayerSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl';
import { MISSING_POINT_RADIUS, POINT_RADIUS } from '../overlay-format';
import { ColorTheme, glyphInk, themedColor } from '../../../core/theme/palette';
import { groupsPoints, isMoving, kindIndex } from './feature-kinds';
import { hasIcon, ICON_PX } from './map-icons';
import { MapBand, MapFeatureLayer } from './map-types';
import {
  FIXED_POINT_RADIUS,
  HEADING_GAP,
  HEADING_SCALE,
  ICON_GROWTH,
  ICON_PER_RADIUS,
} from './marker-style';

/**
 * How a feature layer (points, lines, polygons above the fill) is drawn: MapLibre expressions for its colour, size,
 * opacity and order. Pure functions of the layer's options; the sizes are in marker-style.ts.
 */

/** An expression with every palette colour in it drawn in `theme` ({@link themedColor}); other strings untouched. */
export function themedExpression<T>(expression: T, theme: ColorTheme): T {
  if (typeof expression === 'string') {
    return themedColor(expression, theme) as T;
  }
  return Array.isArray(expression)
    ? (expression.map((part: unknown) => themedExpression(part, theme)) as T)
    : expression;
}

/** The ink of the icon on each of a (themed) colour expression's discs ({@link glyphInk}); its other parts untouched. */
export function inkExpression<T>(color: T, theme: ColorTheme): T {
  if (typeof color === 'string') {
    return (/^#[0-9a-f]{6}$/i.test(color) ? glyphInk(color, theme) : color) as T;
  }
  return Array.isArray(color)
    ? (color.map((part: unknown) => inkExpression(part, theme)) as T)
    : color;
}

/** Every feature's colour (see {@link MapFeatureLayer.color}), in light colours. */
export function colorExpression(layer: MapFeatureLayer): string | ExpressionSpecification {
  const color = layer.color;
  if (typeof color === 'string') {
    return color;
  }
  if ('bands' in color) {
    return bandExpression(color, (b) => b.color, color.fallback);
  }
  if ('breaks' in color) {
    const value = ['get', color.property];
    const steps = color.breaks.flatMap((b, i) => [b, color.colors[i + 1]]);
    return [
      'case',
      ['==', ['typeof', value], 'number'],
      steps.length > 0 ? ['step', value, color.colors[0], ...steps] : color.colors[0],
      color.fallback,
    ] as unknown as ExpressionSpecification;
  }
  const pairs = Object.entries(color.colors).flat();
  return pairs.length === 0
    ? color.fallback
    : ([
        'match',
        ['coalesce', ['get', color.property], ''],
        ...pairs,
        color.fallback,
      ] as unknown as ExpressionSpecification);
}

/** One output per band: the first band whose bound the value does not exceed; `missing` when there is no number. */
function bandExpression<T extends string | number>(
  color: { readonly property: string; readonly bands: readonly MapBand[] },
  pick: (band: MapBand) => T,
  missing: T,
): ExpressionSpecification {
  const value = ['get', color.property];
  const bounded = color.bands.filter((b) => b.upTo !== null);
  const open = color.bands.find((b) => b.upTo === null) ?? color.bands[color.bands.length - 1];
  return [
    'case',
    ['!=', ['typeof', value], 'number'],
    missing,
    ...bounded.flatMap((b) => [['<=', value, b.upTo], pick(b)]),
    pick(open),
  ] as unknown as ExpressionSpecification;
}

/** A point layer's opacity: `full` times its `opacityBy` property (0–1) when it has one. */
export function pointOpacity(
  layer: MapFeatureLayer,
  full: number,
): number | ExpressionSpecification {
  return layer.opacityBy
    ? ['*', full, ['coalesce', ['to-number', ['get', layer.opacityBy]], 1]]
    : full;
}

/** Zoom levels a point's growth, to have room for its icon, takes. */
const ICON_GROWTH_ZOOMS = 1.5;
/** Where icons start to show when a layer does not say. */
const DEFAULT_ICON_ZOOM = 10;
/** Where they do at the latest on a layer whose points are grouped: none overlap there, however many there are. */
const GROUPED_ICON_ZOOM = 4;

/** The zoom where a layer of `count` points shows icons: a few across a country at once, thousands only in a town. */
export function iconZoomFor(count: number): number {
  const steps: readonly (readonly [number, number])[] = [
    [200, 5],
    [1000, 8],
    [3000, 9.5],
    [10000, 10.5],
  ];
  return steps.find(([most]) => count <= most)?.[1] ?? 12;
}

/** The zoom where a layer's icons start to grow in. */
function iconZoom(layer: MapFeatureLayer): number {
  const zoom = layer.iconZoom ?? DEFAULT_ICON_ZOOM;
  return groupsPoints(layer) ? Math.min(zoom, GROUPED_ICON_ZOOM) : zoom;
}

/** The zoom an icon is first drawn at: half grown, as a smaller one is only a speck in its dot. */
export function iconMinZoom(layer: MapFeatureLayer): number {
  return iconZoom(layer) + ICON_GROWTH_ZOOMS / 2;
}

/** From `from` where the icons start to show to `to` where they are full size. */
function overIconZooms(
  layer: MapFeatureLayer,
  from: number | ExpressionSpecification,
  to: number | ExpressionSpecification,
): ExpressionSpecification {
  const start = iconZoom(layer);
  return [
    'interpolate',
    ['linear'],
    ['zoom'],
    start,
    from,
    start + ICON_GROWTH_ZOOMS,
    to,
  ] as ExpressionSpecification;
}

/** A point's radius as drawn: its own ({@link pointSize}), room for its icon closer in, and `extra` (a ring around it). */
export function radiusExpression(
  layer: MapFeatureLayer,
  extra = 0,
): number | ExpressionSpecification {
  const own = pointSize(layer);
  const size =
    typeof own === 'number'
      ? own + extra
      : extra > 0
        ? (['+', own, extra] as ExpressionSpecification)
        : own;
  if (!layer.icon) {
    return size;
  }
  const grown = ['+', size, ICON_GROWTH] as ExpressionSpecification;
  const only = hasIcon(layer.icon);
  return overIconZooms(
    layer,
    size,
    only ? (['case', only, grown, size] as ExpressionSpecification) : grown,
  );
}

/** The `icon-size` of a point's icon: it grows with its disc. */
export function iconSizeExpression(layer: MapFeatureLayer): ExpressionSpecification {
  const full = ['*', ['+', pointSize(layer), ICON_GROWTH], ICON_PER_RADIUS / ICON_PX];
  return overIconZooms(layer, 0, full as ExpressionSpecification);
}

export function headingSizeExpression(layer: MapFeatureLayer): ExpressionSpecification {
  return overIconZooms(layer, 0, HEADING_SCALE);
}

/** From the point's middle to the arrow's, in the icon's own pixels: straight up (north) before it is turned; only for points of a fixed size, which moving ones are. */
export function headingOffset(layer: MapFeatureLayer): [number, number] {
  const size = pointSize(layer);
  const radius = (typeof size === 'number' ? size : FIXED_POINT_RADIUS) + ICON_GROWTH;
  return [0, -(radius + HEADING_GAP) / HEADING_SCALE];
}

/** A point's own radius: by band, by having a value, from `sizeBy` over its domain, or fixed. */
function pointSize(layer: MapFeatureLayer): number | ExpressionSpecification {
  const size = layer.sizeBy;
  const color = layer.color;
  if (!size && typeof color === 'object' && 'bands' in color) {
    return bandExpression(color, (b) => b.radius, MISSING_POINT_RADIUS);
  }
  if (!size && typeof color === 'object' && 'breaks' in color) {
    // Coloured by a value: features without one stay visible but recede.
    return ['case', ['==', ['typeof', ['get', color.property]], 'number'], 6, MISSING_POINT_RADIUS];
  }
  if (!size) {
    return FIXED_POINT_RADIUS;
  }
  const [min, max] = size.domain;
  return [
    'interpolate',
    ['linear'],
    ['coalesce', ['to-number', ['get', size.property]], min],
    min,
    POINT_RADIUS[0],
    max,
    POINT_RADIUS[1],
  ];
}

/**
 * Points' draw order, higher on top: by band, size or value (larger and worse ones are not hidden under neighbours), else
 * by kind, so that discs and icons that overlap agree on which of two kinds is on top. Null: as in the data.
 */
function pointOrder(layer: MapFeatureLayer): ExpressionSpecification | null {
  const color = layer.color;
  if (typeof color === 'object' && 'bands' in color) {
    return bandExpression(color, (b) => b.rank, -1);
  }
  const property =
    layer.sizeBy?.property ??
    (typeof color === 'object' && 'breaks' in color ? color.property : null);
  return property === null
    ? kindIndex(layer)
    : (['coalesce', ['to-number', ['get', property]], -1] as ExpressionSpecification);
}

export function pointLayout(layer: MapFeatureLayer): CircleLayerSpecification['layout'] {
  const order = pointOrder(layer);
  return order ? { 'circle-sort-key': order } : {};
}

/**
 * The order of the points' icons, as that of their discs: icons that may not overlap are placed lowest key first and the
 * first one stays, so theirs is the opposite; moving ones all stay and are drawn as discs are.
 */
export function iconLayout(layer: MapFeatureLayer): SymbolLayerSpecification['layout'] {
  const order = pointOrder(layer);
  return order ? { 'symbol-sort-key': isMoving(layer) ? order : ['*', -1, order] } : {};
}

/** Lines' layout: round caps and joins; longer (wider) lines first, so short ones stay visible on top of them. */
export function lineLayout(layer: MapFeatureLayer): LineLayerSpecification['layout'] {
  const layout = {
    'line-cap': 'round' as const,
    'line-join': 'round' as const,
    ...(layer.sizeBy
      ? { 'line-sort-key': ['coalesce', ['to-number', ['get', layer.sizeBy.property]], 0] }
      : {}),
  };
  return layout as LineLayerSpecification['layout'];
}
