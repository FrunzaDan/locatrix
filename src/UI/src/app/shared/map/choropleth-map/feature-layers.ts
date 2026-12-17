import { Signal } from '@angular/core';
import {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  SourceSpecification,
} from 'maplibre-gl';
import { OverlayValue } from '../../../interfaces/catalog';
import { drawOrder, hitBox, LINE_HIGHLIGHT_EXTRA, lineWidth } from '../line-layer';
import { chartInk, ColorTheme, MAP_INK, themedColor } from '../../../core/theme/palette';
import {
  colorExpression,
  lineLayout,
  pointLayout,
  pointOpacity,
  radiusExpression,
  shownFilter,
  themedExpression,
} from './feature-style';
import { firstSymbolLayer } from './map-sources';
import { roundedPosition } from './map-camera';
import {
  MapFeatureLayer,
  MapFeaturePick,
  MapFeatureRef,
  MapPosition,
  MapTileSource,
} from './map-types';

/**
 * The feature layers (overlays: points, lines, polygons, by year; ADR-0045) drawn above the fill, each from its own
 * GeoJSON or PMTiles source: added, kept, given new data or rebuilt as the input changes; the selection outlined;
 * what is under a screen point.
 */

/** Source ids of feature layers start with this, followed by the layer's id. */
const FEATURE_LAYER_PREFIX = 'lx-features-';
/** Fill opacity of a solid feature layer: the basemap's roads and labels still show through. */
const SOLID_OPACITY = 0.75;

/** What the feature layers are drawn from. */
export interface FeatureLayerInputs {
  readonly featureLayers: Signal<readonly MapFeatureLayer[]>;
  readonly selectedFeature: Signal<MapFeatureRef | null>;
  readonly theme: Signal<ColorTheme>;
}

/** A feature under a screen point and the layer that drew it. */
export interface FeatureHit {
  readonly layer: MapFeatureLayer;
  readonly properties: Record<string, OverlayValue>;
  /** A point's [lng, lat] as drawn; absent for lines and areas. */
  readonly position?: MapPosition;
}

/** A drawn point's [lng, lat] (rounded like the pointer); undefined for any other geometry. */
export function drawnPosition(feature: {
  readonly geometry?: { readonly type: string; readonly coordinates?: unknown } | null;
}): MapPosition | undefined {
  const geometry = feature.geometry;
  if (geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) {
    return undefined;
  }
  const [lng, lat] = geometry.coordinates as unknown[];
  return typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat)
    ? roundedPosition(lng, lat)
    : undefined;
}

/** The feature layers on one map. */
export class FeatureLayers {
  /** The layers as drawn (input order); kept after a reset, so the next sync can still remove them from the map. */
  private uploaded: readonly MapFeatureLayer[] = [];
  /** Set by {@link reset}: the next sync re-adds every layer, after removing the ones drawn before. */
  private stale = false;
  /** "<layer>/<feature>" of the tiled selection last found in the tiles ({@link selectedInTiles}). */
  private foundSelection: string | null = null;

  constructor(private readonly inputs: FeatureLayerInputs) {}

  /**
   * The next {@link sync} adds every layer again (on top). What was drawn stays known, so that sync removes it even
   * when the input changed meanwhile: forgetting it left a layer that was switched off on the map (a scene's points
   * after "Leave scene", when the fill was re-added in the same change).
   */
  reset(): void {
    this.stale = true;
  }

  /** The feature layer whose source failed (a MapLibre `error` event's `sourceId`); null for any other source. */
  layerOfSource(sourceId: string): string | null {
    return sourceId.startsWith(FEATURE_LAYER_PREFIX)
      ? sourceId.slice(FEATURE_LAYER_PREFIX.length)
      : null;
  }

  /** Adds, removes or replaces the feature layers whose input changed; restyles the selection. */
  sync(map: MapLibreMap): void {
    const layers = this.inputs.featureLayers();
    const changed =
      this.stale ||
      layers.length !== this.uploaded.length ||
      layers.some((l, i) => l !== this.uploaded[i]);
    // A layer whose features alone changed (scheduled trains moving, ADR-0051) gets its new data, not a rebuild.
    if (changed && !this.stale && onlyFeaturesChanged(this.uploaded, layers)) {
      layers.forEach((l, i) => {
        if (l !== this.uploaded[i]) {
          (map.getSource(FEATURE_LAYER_PREFIX + l.id) as GeoJSONSource | undefined)?.setData(
            l.data as unknown as Parameters<GeoJSONSource['setData']>[0],
          );
        }
      });
      this.uploaded = layers;
    } else if (changed) {
      // Remove the previous layers and any left on the map under the new ids (e.g. after the fill was re-added).
      for (const old of [...this.uploaded, ...layers]) {
        for (const id of layerIds(old)) {
          if (map.getLayer(id)) {
            map.removeLayer(id);
          }
        }
        if (map.getSource(FEATURE_LAYER_PREFIX + old.id)) {
          map.removeSource(FEATURE_LAYER_PREFIX + old.id);
        }
      }
      const firstSymbol = firstSymbolLayer(map);
      // Polygons and lines below the place labels, points above them; all keep the input order.
      for (const layer of layers) {
        this.add(map, layer, layer.kind === 'point' ? undefined : firstSymbol);
      }
      this.uploaded = layers;
      this.stale = false;
    }
    const selected = this.inputs.selectedFeature();
    for (const layer of layers) {
      const id = selected?.layerId === layer.id ? selected.featureId : '';
      const [, , highlight] = layerIds(layer);
      map.setFilter(highlight, ['==', ['get', 'id'], id]);
    }
  }

  /** Top-most feature-layer feature at a screen point (points, then lines, then polygons; later layers first). */
  featureAt(map: MapLibreMap, point: { x: number; y: number }): FeatureHit | null {
    // Later layers are drawn on top; the sort is stable, so that order holds within each kind.
    const layers = [...this.uploaded]
      .reverse()
      .sort((a, b) => drawOrder(b.kind) - drawOrder(a.kind));
    for (const layer of layers) {
      const [main] = layerIds(layer);
      if (!map.getLayer(main)) {
        continue;
      }
      // A few pixels of slack make small points and thin lines easy to hit.
      const feature = map.queryRenderedFeatures(hitBox(layer.kind, point), { layers: [main] })[0];
      if (feature) {
        return {
          layer,
          properties: (feature.properties ?? {}) as Record<string, OverlayValue>,
          position: drawnPosition(feature),
        };
      }
    }
    return null;
  }

  /**
   * Looks for the selected feature of a tiled layer in its loaded tiles and returns it with its properties, once per
   * selection (null otherwise). A feature not in any loaded tile is looked for again at the next call (the map's next
   * idle, after a move or a zoom).
   */
  selectedInTiles(map: MapLibreMap): MapFeaturePick | null {
    const selected = this.inputs.selectedFeature();
    const key = selected ? `${selected.layerId}/${selected.featureId}` : null;
    if (!selected) {
      this.foundSelection = null;
      return null;
    }
    if (key === this.foundSelection) {
      return null;
    }
    const layer = this.uploaded.find((l) => l.id === selected.layerId);
    const tiles = layer ? tileSource(layer) : null;
    const source = FEATURE_LAYER_PREFIX + selected.layerId;
    if (!tiles || !map.getSource(source)) {
      return null;
    }
    const [feature] = map.querySourceFeatures(source, {
      sourceLayer: tiles.layer,
      filter: ['==', ['to-string', ['get', 'id']], selected.featureId],
    });
    if (!feature) {
      return null;
    }
    this.foundSelection = key;
    return {
      layerId: selected.layerId,
      featureId: selected.featureId,
      properties: (feature.properties ?? {}) as Record<string, OverlayValue>,
      position: drawnPosition(feature),
    };
  }

  private add(map: MapLibreMap, layer: MapFeatureLayer, before?: string): void {
    const source = FEATURE_LAYER_PREFIX + layer.id;
    map.addSource(source, featureSource(layer));
    // A tiled layer names its vector layer in every map layer that draws it.
    const tiles = tileSource(layer);
    const from = tiles ? { source, 'source-layer': tiles.layer } : { source };
    const shown = shownFilter(layer);
    const only = shown ? { filter: shown } : {};
    const theme = this.inputs.theme();
    const color = themedExpression(colorExpression(layer), theme);
    const primary = chartInk(theme).primary;
    const [main, outline, highlight] = layerIds(layer);
    if (layer.kind === 'polygon') {
      map.addLayer(
        {
          id: main,
          type: 'fill',
          ...from,
          ...only,
          // Without antialiasing, cells that share an edge show no hairline between them.
          paint: {
            'fill-color': color,
            'fill-opacity': layer.solid ? SOLID_OPACITY : 0.28,
            'fill-antialias': !layer.solid,
          },
        },
        before,
      );
      map.addLayer(
        {
          id: outline,
          type: 'line',
          ...from,
          ...only,
          paint: {
            'line-color': color,
            'line-width': layer.solid ? 0 : 1,
            'line-opacity': layer.solid ? 0 : 0.9,
          },
        },
        before,
      );
      map.addLayer(
        {
          id: highlight,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'line-color': primary, 'line-width': 2 },
        },
        before,
      );
      return;
    }
    if (layer.kind === 'line') {
      map.addLayer(
        {
          id: main,
          type: 'line',
          ...from,
          layout: lineLayout(layer),
          paint: {
            'line-color': color,
            'line-width': lineWidth(layer.sizeBy) as ExpressionSpecification,
            'line-opacity': 0.9,
            ...(layer.dashed ? { 'line-dasharray': [2, 2] } : {}),
          },
        },
        before,
      );
      // The selection outline sits under nothing else of the layer: it is drawn wider, after it.
      map.addLayer(
        {
          id: highlight,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': primary,
            'line-width': lineWidth(layer.sizeBy, LINE_HIGHLIGHT_EXTRA) as ExpressionSpecification,
            'line-opacity': 0.6,
          },
        },
        before,
      );
      return;
    }
    const radius = radiusExpression(layer);
    map.addLayer(
      {
        id: main,
        type: 'circle',
        ...from,
        ...only,
        layout: pointLayout(layer),
        paint: layer.outlined
          ? {
              'circle-color': color,
              'circle-radius': radius,
              'circle-opacity': pointOpacity(layer, 0.25),
              'circle-stroke-color': color,
              'circle-stroke-width': 2,
              'circle-stroke-opacity': pointOpacity(layer, 1),
            }
          : {
              'circle-color': color,
              'circle-radius': radius,
              'circle-opacity': pointOpacity(layer, 0.85),
              // A ring in the surface colour keeps overlapping points apart.
              'circle-stroke-color': themedColor(MAP_INK.separator, theme),
              'circle-stroke-width': 1,
            },
      },
      before,
    );
    // The outline slot is unused for points; the highlight ring sits above the circle.
    map.addLayer(
      {
        id: highlight,
        type: 'circle',
        ...from,
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'circle-color': 'rgba(0,0,0,0)',
          'circle-radius': radius,
          'circle-stroke-color': primary,
          'circle-stroke-width': 2.5,
        },
      },
      before,
    );
  }
}

/**
 * Whether the map can keep its feature layers and only give some of them new data: the same layers in the same
 * order, each unchanged or with only its features changed. A layer switched off or added always rebuilds (an empty
 * or shorter list must not pass, or the removed layers stay drawn).
 */
export function onlyFeaturesChanged(
  previous: readonly MapFeatureLayer[],
  next: readonly MapFeatureLayer[],
): boolean {
  return (
    previous.length === next.length &&
    next.every((l, i) => l === previous[i] || onlyDataChanged(previous[i], l))
  );
}

/**
 * Whether `next` differs from `previous` in its GeoJSON features only (same id, kind, style and functions), so the
 * map can set the source's data instead of rebuilding its layers.
 */
function onlyDataChanged(previous: MapFeatureLayer | undefined, next: MapFeatureLayer): boolean {
  if (!previous || 'url' in previous.data || 'url' in next.data) {
    return false;
  }
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]) as Set<
    keyof MapFeatureLayer
  >;
  return [...keys].every((k) => k === 'data' || previous[k] === next[k]);
}

/** [main, outline, highlight] MapLibre layer ids of a feature layer. */
function layerIds(layer: MapFeatureLayer): readonly [string, string, string] {
  const base = FEATURE_LAYER_PREFIX + layer.id;
  return [`${base}-main`, `${base}-outline`, `${base}-highlight`];
}

function tileSource(layer: MapFeatureLayer): MapTileSource | null {
  return 'url' in layer.data ? layer.data : null;
}

function featureSource(layer: MapFeatureLayer): SourceSpecification {
  const attribution = layer.attribution ?? '';
  const tiles = tileSource(layer);
  return tiles
    ? { type: 'vector', url: `pmtiles://${tiles.url}`, promoteId: 'id', attribution }
    : {
        type: 'geojson',
        data: layer.data as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution,
      };
}
