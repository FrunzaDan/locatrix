import { ExpressionSpecification } from 'maplibre-gl';
import { OverlayCollection } from '../../../interfaces/catalog';
import { drawnTest, FeatureTest } from '../overlay-kinds';
import { MapFeatureLayer, MapTileSource } from './map-types';

/**
 * Which features of a layer are drawn (its year and the kinds the reader left on), of which kind each is, and whether
 * those that overlap are drawn as one. Pure functions of the layer's options. `shownFilter` and `layerTest` are one rule in two languages: a group's count is the number of features the filter would show.
 */

/** The archive of a tiled layer; null for one drawn from GeoJSON. */
export function tileSource(layer: MapFeatureLayer): MapTileSource | null {
  return 'url' in layer.data ? layer.data : null;
}

/** Points that move with a clock: always drawn, never grouped, and given new data on every tick. */
export function isMoving(layer: MapFeatureLayer): boolean {
  return layer.headingBy !== undefined;
}

/** The colours by value of a category property; null for a single colour and for colours of a numeric value. */
export function categoryColors(layer: MapFeatureLayer): {
  readonly property: string;
  readonly colors: Readonly<Record<string, string>>;
  readonly fallback: string;
} | null {
  const color = layer.color;
  return typeof color === 'object' && !('bands' in color) && !('breaks' in color) ? color : null;
}

/** Each feature's kind as a number: the place of its value among the layer's category colours, past the last for others. */
export function kindIndex(layer: MapFeatureLayer): ExpressionSpecification | null {
  const categories = categoryColors(layer);
  const values = Object.keys(categories?.colors ?? {});
  return categories && values.length > 0
    ? ([
        'match',
        ['coalesce', ['get', categories.property], ''],
        ...values.flatMap((value, i) => [value, i]),
        values.length,
      ] as unknown as ExpressionSpecification)
    : null;
}

/** From how many points on a layer groups those that overlap: with an icon, and as plain dots (which take less room). */
const GROUP_FROM = { icon: 30, dot: 300 } as const;

/**
 * Whether a layer's overlapping points are drawn as one marker with their count. Never those that move, those whose
 * size, colour or opacity is a value of their own (one marker cannot show several), and those from tiles (each tile
 * knows only its own points).
 */
export function groupsPoints(layer: MapFeatureLayer): boolean {
  const { color, data } = layer;
  if (
    layer.kind !== 'point' ||
    'url' in data ||
    isMoving(layer) ||
    layer.sizeBy ||
    layer.opacityBy ||
    (typeof color === 'object' && !categoryColors(layer))
  ) {
    return false;
  }
  return layer.group ?? data.features.length >= (layer.icon ? GROUP_FROM.icon : GROUP_FROM.dot);
}

/** The property whose values {@link MapFeatureLayer.hidden} lists; null when the layer has no kinds. */
function hiddenProperty(layer: MapFeatureLayer): string | null {
  return (
    categoryColors(layer)?.property ?? (typeof layer.icon === 'object' ? layer.icon.property : null)
  );
}

/** {@link shownFilter} for features the browser has: the test of `drawnTest`. */
export function layerTest(layer: MapFeatureLayer): FeatureTest | undefined {
  const property = hiddenProperty(layer);
  return drawnTest(
    layer.filter,
    property && layer.hidden?.length ? { property, values: layer.hidden } : undefined,
  );
}

/** Several filters as one; undefined for none. */
export function allOf(
  ...filters: readonly (ExpressionSpecification | undefined)[]
): ExpressionSpecification | undefined {
  const set = filters.filter((f) => f !== undefined);
  return set.length > 1 ? (['all', ...set] as unknown as ExpressionSpecification) : set[0];
}

/** The MapLibre filter of the features drawn: of the year shown (`filter`) and of no kind switched off (`hidden`). */
export function shownFilter(layer: MapFeatureLayer): ExpressionSpecification | undefined {
  const { filter, hidden } = layer;
  const property = hiddenProperty(layer);
  return allOf(
    filter
      ? [
          '==',
          ['slice', ['to-string', ['get', filter.property]], 0, filter.prefix.length],
          filter.prefix,
        ]
      : undefined,
    hidden?.length && property !== null
      ? ([
          '!',
          ['in', ['to-string', ['get', property]], ['literal', [...hidden]]],
        ] as unknown as ExpressionSpecification)
      : undefined,
  );
}

/** The features of a GeoJSON layer that are drawn, by the same rule; the collection itself when all are. */
export function shownFeatures(layer: MapFeatureLayer): OverlayCollection {
  const data = layer.data as OverlayCollection;
  const test = layerTest(layer);
  return test ? { ...data, features: data.features.filter(test) } : data;
}
