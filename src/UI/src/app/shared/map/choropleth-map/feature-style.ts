import {
  CircleLayerSpecification,
  ExpressionSpecification,
  LineLayerSpecification,
} from 'maplibre-gl';
import { MISSING_POINT_RADIUS, POINT_RADIUS } from '../overlay-format';
import { ColorTheme, themedColor } from '../../../core/theme/palette';
import { MapBand, MapFeatureLayer } from './map-types';

/**
 * How a feature layer (points, lines, polygons above the fill) is drawn: MapLibre expressions for its colour, size,
 * opacity, order and year filter. Pure functions of the layer's options.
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

/** The MapLibre filter of a layer's `filter`: its property, as text, starts with the prefix. */
export function shownFilter(layer: MapFeatureLayer): ExpressionSpecification | undefined {
  const f = layer.filter;
  return f
    ? ['==', ['slice', ['to-string', ['get', f.property]], 0, f.prefix.length], f.prefix]
    : undefined;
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

/** A point's radius: by band, by having a value, from `sizeBy` over its domain, or fixed. */
export function radiusExpression(layer: MapFeatureLayer): number | ExpressionSpecification {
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
    return 5;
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

/** Points' draw order: larger and higher values (worse bands) draw on top, so they are not hidden under neighbours. */
export function pointLayout(layer: MapFeatureLayer): CircleLayerSpecification['layout'] {
  const sortKey =
    typeof layer.color === 'object' && 'bands' in layer.color
      ? bandExpression(layer.color, (b) => b.rank, -1)
      : (layer.sizeBy?.property ??
        (typeof layer.color === 'object' && 'breaks' in layer.color ? layer.color.property : null));
  return typeof sortKey === 'string'
    ? { 'circle-sort-key': ['coalesce', ['to-number', ['get', sortKey]], -1] }
    : sortKey
      ? { 'circle-sort-key': sortKey }
      : {};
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
