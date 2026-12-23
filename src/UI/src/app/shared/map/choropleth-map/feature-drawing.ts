import {
  CircleLayerSpecification,
  ExpressionSpecification,
  FillLayerSpecification,
  GeoJSONSource,
  LineLayerSpecification,
  SourceSpecification,
  SymbolLayerSpecification,
} from 'maplibre-gl';
import { OverlayFeature } from '../../../interfaces/catalog';
import { lineWidth, LINE_HIGHLIGHT_EXTRA } from '../line-layer';
import { chartInk, ColorTheme, MAP_INK, themedColor } from '../../../core/theme/palette';
import { GROUPED_ONLY, groupColor, groupRadiusExpression, groupSource } from './feature-groups';
import {
  allOf,
  groupsPoints,
  isMoving,
  shownFeatures,
  shownFilter,
  tileSource,
} from './feature-kinds';
import {
  colorExpression,
  headingOffset,
  headingSizeExpression,
  iconLayout,
  iconMinZoom,
  iconSizeExpression,
  inkExpression,
  lineLayout,
  pointLayout,
  pointOpacity,
  radiusExpression,
  themedExpression,
} from './feature-style';
import { countImage, discImage, hasIcon, iconImage } from './map-icons';
import { MapFeatureLayer } from './map-types';
import {
  GROUP,
  LINE_DASH,
  LINE_ICON,
  OUTLINED_OPACITY,
  POINT_OPACITY,
  POINT_RING,
  POINTED_RING,
  SELECTED_RING,
} from './marker-style';

/**
 * What one feature layer is on the map: its sources and its MapLibre layers, bottom first, as plain specifications.
 * `feature-layers.ts` puts them on the map and keeps them up to date.
 */

/** Source ids of feature layers start with this, followed by the layer's id. */
export const FEATURE_LAYER_PREFIX = 'lx-features-';
const MARKS_PREFIX = 'lx-marks-';
/** Fill opacity of a solid feature layer: the basemap's roads and labels still show through. */
const SOLID_OPACITY = 0.75;

/** A map layer a feature layer is made of. */
export type DrawnLayer =
  | FillLayerSpecification
  | LineLayerSpecification
  | CircleLayerSpecification
  | SymbolLayerSpecification;

type Data = Parameters<GeoJSONSource['setData']>[0];

/** The source of a layer's features. */
export function sourceId(layer: Pick<MapFeatureLayer, 'id'>): string {
  return FEATURE_LAYER_PREFIX + layer.id;
}

/** The source of the features selected and pointed at, where they have their own ({@link hasMarks}). */
export function marksId(layer: Pick<MapFeatureLayer, 'id'>): string {
  return MARKS_PREFIX + layer.id;
}

/**
 * Whether the rings of the features selected and pointed at are drawn from a small source of their own: they then show
 * inside a group too, and pointing down a list does not make the map read thousands of points again. Not for tiles, whose
 * features the app does not have, nor for moving points, whose ring must move in the same frame.
 */
export function hasMarks(layer: MapFeatureLayer): boolean {
  return !tileSource(layer) && !isMoving(layer);
}

/** The features as the map's source takes them: of a grouped layer only those drawn, as its counts come from them. */
export function sourceData(layer: MapFeatureLayer): Data {
  return (groupsPoints(layer) ? shownFeatures(layer) : layer.data) as unknown as Data;
}

export function collection(features: readonly OverlayFeature[]): Data {
  return { type: 'FeatureCollection', features } as unknown as Data;
}

/** A layer's sources by id. */
export function featureSources(
  layer: MapFeatureLayer,
): readonly (readonly [string, SourceSpecification])[] {
  const attribution = layer.attribution ?? '';
  const tiles = tileSource(layer);
  if (tiles) {
    return [
      [
        sourceId(layer),
        { type: 'vector', url: `pmtiles://${tiles.url}`, promoteId: 'id', attribution },
      ],
    ];
  }
  const own: SourceSpecification = {
    type: 'geojson',
    data: sourceData(layer),
    promoteId: 'id',
    attribution,
    ...(groupsPoints(layer) ? groupSource(layer) : {}),
  };
  return [
    [sourceId(layer), own],
    ...(hasMarks(layer)
      ? [[marksId(layer), { type: 'geojson', data: collection([]), promoteId: 'id' }] as const]
      : []),
  ];
}

/** MapLibre layer ids of a feature layer; which of them exist depends on its kind and options. */
export function layerIds(layer: Pick<MapFeatureLayer, 'id'>) {
  const base = sourceId(layer);
  return {
    heading: `${base}-heading`,
    main: `${base}-main`,
    outline: `${base}-outline`,
    icon: `${base}-icon`,
    group: `${base}-group`,
    count: `${base}-count`,
    highlight: `${base}-highlight`,
    pointed: `${base}-pointed`,
  };
}

/** The ids of every map layer a feature layer may have, in drawing order, bottom first. */
export function drawnIds(layer: MapFeatureLayer): readonly string[] {
  const ids = layerIds(layer);
  // The rings of a point are around its disc; the outline of a line is a wider line, which would cover its icons.
  return layer.kind === 'line'
    ? [ids.main, ids.pointed, ids.highlight, ids.icon]
    : [
        ids.heading,
        ids.main,
        ids.outline,
        ids.icon,
        ids.group,
        ids.count,
        ids.pointed,
        ids.highlight,
      ];
}

/** The filter of the ring around one feature; none is drawn for null. */
export function markFilter(layer: MapFeatureLayer, id: string | null): ExpressionSpecification {
  const one: ExpressionSpecification = ['==', ['get', 'id'], id ?? ''];
  return id === null ? one : allOf(one, shownFilter(layer))!;
}

/** A layer's map layers, bottom first (the order of {@link drawnIds}). */
export function featureMapLayers(layer: MapFeatureLayer, theme: ColorTheme): readonly DrawnLayer[] {
  const drawn =
    layer.kind === 'polygon'
      ? areaLayers(layer, theme)
      : layer.kind === 'line'
        ? lineLayers(layer, theme)
        : pointLayers(layer, theme);
  const order = drawnIds(layer);
  return [...drawn].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

/** Where a map layer reads its features: its source, and the vector layer in it when that is tiled. */
function from(layer: MapFeatureLayer): { source: string; 'source-layer'?: string } {
  const tiles = tileSource(layer);
  return { source: sourceId(layer), ...(tiles ? { 'source-layer': tiles.layer } : {}) };
}

function fromMarks(layer: MapFeatureLayer): { source: string; 'source-layer'?: string } {
  return hasMarks(layer) ? { source: marksId(layer) } : from(layer);
}

/** A `filter` only when there is one: MapLibre takes no undefined. */
function only(filter: ExpressionSpecification | undefined): { filter?: ExpressionSpecification } {
  return filter ? { filter } : {};
}

function areaLayers(layer: MapFeatureLayer, theme: ColorTheme): readonly DrawnLayer[] {
  const { main, outline, highlight, pointed } = layerIds(layer);
  const color = themedExpression(colorExpression(layer), theme);
  const primary = chartInk(theme).primary;
  const shown = only(shownFilter(layer));
  const ring = { type: 'line', ...fromMarks(layer), filter: markFilter(layer, null) } as const;
  return [
    {
      id: main,
      type: 'fill',
      ...from(layer),
      ...shown,
      // Without antialiasing, cells that share an edge show no hairline between them.
      paint: {
        'fill-color': color,
        'fill-opacity': layer.solid ? SOLID_OPACITY : 0.28,
        'fill-antialias': !layer.solid,
      },
    },
    {
      id: outline,
      type: 'line',
      ...from(layer),
      ...shown,
      paint: {
        'line-color': color,
        'line-width': layer.solid ? 0 : 1,
        'line-opacity': layer.solid ? 0 : 0.9,
      },
    },
    {
      id: pointed,
      ...ring,
      paint: {
        'line-color': primary,
        'line-width': POINTED_RING.width,
        'line-opacity': POINTED_RING.opacity,
      },
    },
    { id: highlight, ...ring, paint: { 'line-color': primary, 'line-width': 2 } },
  ];
}

function lineLayers(layer: MapFeatureLayer, theme: ColorTheme): readonly DrawnLayer[] {
  const { main, icon, highlight, pointed } = layerIds(layer);
  const color = themedExpression(colorExpression(layer), theme);
  const primary = chartInk(theme).primary;
  const width = (extra = 0) => lineWidth(layer.sizeBy, extra) as ExpressionSpecification;
  const ring = {
    type: 'line',
    ...fromMarks(layer),
    filter: markFilter(layer, null),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  } as const;
  return [
    {
      id: main,
      type: 'line',
      ...from(layer),
      ...only(shownFilter(layer)),
      layout: lineLayout(layer),
      paint: {
        'line-color': color,
        'line-width': width(),
        'line-opacity': 0.9,
        ...(layer.dashed ? { 'line-dasharray': [...LINE_DASH] } : {}),
      },
    },
    {
      id: pointed,
      ...ring,
      paint: {
        'line-color': primary,
        'line-width': width(LINE_HIGHLIGHT_EXTRA + POINTED_RING.width),
        'line-opacity': POINTED_RING.opacity,
      },
    },
    {
      id: highlight,
      ...ring,
      paint: {
        'line-color': primary,
        'line-width': width(LINE_HIGHLIGHT_EXTRA),
        'line-opacity': 0.6,
      },
    },
    ...(layer.icon
      ? [
          {
            id: icon,
            type: 'symbol',
            ...from(layer),
            ...only(allOf(shownFilter(layer), hasIcon(layer.icon))),
            minzoom: iconMinZoom(layer),
            // Below the basemap's labels, which are placed first: an icon gives way to a name, never the reverse.
            layout: {
              'symbol-placement': 'line',
              'symbol-spacing': LINE_ICON.spacing,
              'icon-image': discImage(
                layer.icon,
                color,
                inkExpression(color, theme),
                themedColor(MAP_INK.separator, theme),
              ),
              // Upright, however the line runs.
              'icon-rotation-alignment': 'viewport',
              'icon-pitch-alignment': 'viewport',
              'icon-padding': 4,
            },
          } satisfies DrawnLayer,
        ]
      : []),
  ];
}

function pointLayers(layer: MapFeatureLayer, theme: ColorTheme): readonly DrawnLayer[] {
  const { heading, main, icon, highlight, pointed } = layerIds(layer);
  const color = themedExpression(colorExpression(layer), theme);
  const grouped = groupsPoints(layer);
  // A grouped source has only the features shown, and the groups among them, which are drawn by their own layers.
  const shown = grouped ? (['!', GROUPED_ONLY] as ExpressionSpecification) : shownFilter(layer);
  const iconed = layer.icon ? hasIcon(layer.icon) : undefined;
  const ring = (style: { extra: number; width: number; opacity: number }) =>
    ({
      type: 'circle',
      ...fromMarks(layer),
      filter: markFilter(layer, null),
      paint: {
        'circle-color': 'rgba(0,0,0,0)',
        'circle-radius': radiusExpression(layer, style.extra),
        'circle-stroke-color': chartInk(theme).primary,
        'circle-stroke-width': style.width,
        'circle-stroke-opacity': style.opacity,
      },
    }) satisfies Omit<CircleLayerSpecification, 'id'>;
  return [
    ...(layer.headingBy
      ? [
          {
            // Under the disc, so only its tip shows past the edge: the way the vehicle is heading.
            id: heading,
            type: 'symbol',
            ...from(layer),
            // Without an icon the disc does not grow, and the arrow would float beside it.
            ...only(allOf(shown, iconed, isNumber(layer.headingBy))),
            minzoom: iconMinZoom(layer),
            layout: {
              ...MOVING,
              'icon-image': iconImage('arrow_drop_up', color),
              'icon-size': headingSizeExpression(layer),
              'icon-offset': headingOffset(layer),
              'icon-rotate': ['get', layer.headingBy],
              // Turned with the map, but upright like the disc on a tilted one.
              'icon-rotation-alignment': 'map',
              'icon-pitch-alignment': 'viewport',
            },
          } satisfies DrawnLayer,
        ]
      : []),
    {
      id: main,
      type: 'circle',
      ...from(layer),
      ...only(shown),
      layout: pointLayout(layer),
      paint: layer.outlined
        ? {
            'circle-color': color,
            'circle-radius': radiusExpression(layer),
            'circle-opacity': pointOpacity(layer, OUTLINED_OPACITY),
            'circle-stroke-color': color,
            'circle-stroke-width': 2,
            'circle-stroke-opacity': pointOpacity(layer, 1),
          }
        : {
            'circle-color': color,
            'circle-radius': radiusExpression(layer),
            'circle-opacity': pointOpacity(layer, POINT_OPACITY),
            // A ring in the surface colour keeps overlapping points apart.
            'circle-stroke-color': themedColor(MAP_INK.separator, theme),
            'circle-stroke-width': POINT_RING,
          },
    },
    ...(layer.icon
      ? [
          {
            id: icon,
            type: 'symbol',
            ...from(layer),
            ...only(allOf(shown, iconed)),
            minzoom: iconMinZoom(layer),
            layout: {
              ...iconLayout(layer),
              // Standing points that overlap show one icon, not a tangle; moving ones would blink, so they keep theirs.
              ...(isMoving(layer) ? MOVING : grouped ? GROUPED_ICON : { 'icon-padding': 0 }),
              // A ring has no disc to stand out from: its icon takes its colour.
              'icon-image': iconImage(
                layer.icon,
                layer.outlined ? color : inkExpression(color, theme),
              ),
              'icon-size': iconSizeExpression(layer),
            },
            paint: { 'icon-opacity': pointOpacity(layer, 1) },
          } satisfies DrawnLayer,
        ]
      : []),
    ...(grouped ? groupLayers(layer, theme) : []),
    { id: pointed, ...ring(POINTED_RING) },
    { id: highlight, ...ring(SELECTED_RING) },
  ];
}

/** The groups of a layer's overlapping points: a disc and, on it, how many they are. */
function groupLayers(layer: MapFeatureLayer, theme: ColorTheme): readonly DrawnLayer[] {
  const { group, count } = layerIds(layer);
  const color = themedExpression(groupColor(layer), theme);
  const size: ExpressionSpecification = ['get', 'point_count'];
  return [
    {
      id: group,
      type: 'circle',
      ...from(layer),
      filter: GROUPED_ONLY,
      layout: { 'circle-sort-key': size },
      paint: {
        'circle-color': color,
        'circle-radius': groupRadiusExpression(),
        'circle-opacity': GROUP.opacity,
        'circle-stroke-color': themedColor(MAP_INK.separator, theme),
        'circle-stroke-width': GROUP.ring,
      },
    },
    {
      id: count,
      type: 'symbol',
      ...from(layer),
      filter: GROUPED_ONLY,
      layout: {
        ...MOVING,
        'symbol-sort-key': size,
        'icon-image': countImage(size, inkExpression(color, theme)),
      },
    },
  ];
}

/** Symbols that are always drawn, never pushing the basemap's labels about: what moves, and counts. */
const MOVING = { 'icon-allow-overlap': true, 'icon-ignore-placement': true } as const;

/**
 * Icons of a grouped layer never overlap each other, so each stays on its disc even where another layer's marker
 * touches it; that marker's own disc then covers what it lies over.
 */
const GROUPED_ICON = { 'icon-allow-overlap': true } as const;

function isNumber(property: string): ExpressionSpecification {
  return ['==', ['typeof', ['get', property]], 'number'];
}
