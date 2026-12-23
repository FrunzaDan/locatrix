import { ExpressionSpecification, GeoJSONSourceSpecification } from 'maplibre-gl';
import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { MAP_INK } from '../../../core/theme/palette';
import { categoryColors, kindIndex } from './feature-kinds';
import { MapFeatureLayer, MapPosition } from './map-types';
import { GROUP, GROUP_RADIUS } from './marker-style';

/**
 * Points of one layer that would overlap, drawn as one marker with their count (`groupsPoints` says for which layers).
 * MapLibre groups them when the source gets its data, for every zoom at once; the source therefore holds only the
 * features drawn (`shownFeatures`), so a count is always the number of points it stands for.
 */

/** A group under a screen point. */
export interface FeatureGroup {
  readonly id: number;
  readonly count: number;
  readonly position: MapPosition;
}

/**
 * The deepest zoom groups are made for: the map's own. Points at the very same place never part, so without groups there
 * only the top one could be reached. (A source must have tiles one zoom deeper than its groups.)
 */
const DEEPEST_ZOOM = 22;

/** The lowest and highest {@link kindIndex} in a group: equal when it has one kind. */
const KIND_LOW = 'lxKindLow';
const KIND_HIGH = 'lxKindHigh';

/** Only the groups of a grouped source. */
export const GROUPED_ONLY: ExpressionSpecification = ['has', 'point_count'];

/** The options that make a GeoJSON source group its points. */
export function groupSource(layer: MapFeatureLayer): Partial<GeoJSONSourceSpecification> {
  const kind = kindIndex(layer);
  return {
    cluster: true,
    clusterRadius: GROUP.reach,
    clusterMaxZoom: DEEPEST_ZOOM,
    maxzoom: DEEPEST_ZOOM + 1,
    ...(kind
      ? { clusterProperties: { [KIND_LOW]: ['min', kind], [KIND_HIGH]: ['max', kind] } }
      : {}),
  };
}

/** A group's colour, in light colours: that of its points when they are of one kind, else a neutral ink. */
export function groupColor(layer: MapFeatureLayer): string | ExpressionSpecification {
  const categories = categoryColors(layer);
  if (!categories) {
    return layer.color as string;
  }
  const colors = Object.values(categories.colors);
  return colors.length === 0
    ? categories.fallback
    : ([
        'case',
        ['==', ['get', KIND_LOW], ['get', KIND_HIGH]],
        ['match', ['get', KIND_LOW], ...colors.flatMap((c, i) => [i, c]), categories.fallback],
        MAP_INK.line,
      ] as unknown as ExpressionSpecification);
}

/** `groupRadius` (marker-style.ts) for the map. */
export function groupRadiusExpression(): ExpressionSpecification {
  const { base, perTenfold, most } = GROUP_RADIUS;
  return ['min', most, ['+', base, ['*', perTenfold, ['log10', ['get', 'point_count']]]]];
}

/** "12 points": how many a group stands for, in the plural form of the language. */
export function groupCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:Points drawn as one marker on the map, plural form "one" (never shown, a group has two or more)@@maps.mapGroups.pointsOne:${count}:count: point`;
    case 'few':
      return $localize`:Points drawn as one marker on the map, plural form "few" (Romanian 2 to 19; unused in English)@@maps.mapGroups.pointsFew:${count}:count: points`;
    default:
      return $localize`:Points drawn as one marker on the map, plural form "other" (English 2+; Romanian 20+, which takes "de")@@maps.mapGroups.pointsOther:${count}:count: points`;
  }
}

/** The tooltip of a group: the layer's name when it has one, how many points, and what a click does. */
export function groupTooltip(
  layer: MapFeatureLayer,
  count: number,
): { readonly title: string; readonly lines: readonly string[] } {
  const points = groupCount(count);
  const hint = $localize`:Last line of the tooltip of points drawn as one marker with their count@@maps.mapGroups.hint:Select to see them one by one`;
  return layer.name
    ? { title: layer.name, lines: [points, hint] }
    : { title: points, lines: [hint] };
}
