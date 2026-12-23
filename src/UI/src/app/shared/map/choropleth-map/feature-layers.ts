import { Signal } from '@angular/core';
import { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { OverlayValue } from '../../../interfaces/catalog';
import { drawOrder, hitBox } from '../line-layer';
import { ColorTheme } from '../../../core/theme/palette';
import {
  collection,
  DrawnLayer,
  drawnIds,
  FEATURE_LAYER_PREFIX,
  featureMapLayers,
  featureSources,
  hasMarks,
  layerIds,
  markFilter,
  marksId,
  sourceData,
  sourceId,
} from './feature-drawing';
import { FeatureGroup } from './feature-groups';
import { groupsPoints, layerTest, tileSource } from './feature-kinds';
import { firstSymbolLayer } from './map-sources';
import { roundedPosition } from './map-camera';
import { MapFeatureLayer, MapFeaturePick, MapFeatureRef, MapPosition } from './map-types';

/**
 * The feature layers (overlays: points, lines, polygons, by year; ADR-0045) drawn above the fill, each from its own
 * GeoJSON or PMTiles source: added, kept, given new data or rebuilt as the input changes; the selection outlined and what
 * the page points at ringed; what is under a screen point. How each is drawn: `feature-drawing.ts`.
 */

/** What the feature layers are drawn from. */
export interface FeatureLayerInputs {
  readonly featureLayers: Signal<readonly MapFeatureLayer[]>;
  readonly selectedFeature: Signal<MapFeatureRef | null>;
  readonly pointedFeature: Signal<MapFeatureRef | null>;
  readonly theme: Signal<ColorTheme>;
}

/** A feature under a screen point and the layer that drew it. */
export interface FeatureHit {
  readonly layer: MapFeatureLayer;
  readonly properties: Record<string, OverlayValue>;
  /** A point's [lng, lat] as drawn; absent for lines and areas. */
  readonly position?: MapPosition;
  /** Set when it is a group of points drawn as one: `properties` are then the group's own. */
  readonly group?: FeatureGroup;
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

/** Where a selected point of a layer drawn from a file is; null for lines, areas, tiles and features not found. */
export function selectedPosition(
  layers: readonly MapFeatureLayer[],
  selected: MapFeatureRef,
): MapPosition | null {
  const layer = layers.find((l) => l.id === selected.layerId && l.kind === 'point');
  if (!layer || 'url' in layer.data) {
    return null;
  }
  const feature = layer.data.features.find((f) => f.id === selected.featureId);
  return (feature && drawnPosition(feature)) ?? null;
}

/** The feature layers on one map. */
export class FeatureLayers {
  /** The layers as drawn (input order); kept after a reset, so the next sync can still remove them from the map. */
  private uploaded: readonly MapFeatureLayer[] = [];
  /** Set by {@link reset}: the next sync re-adds every layer, after removing the ones drawn before. */
  private stale = false;
  /** By layer id, what its source of marks holds ({@link hasMarks}). */
  private readonly marked = new Map<string, Marked>();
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
    if (this.stale) {
      // The previous layers and any left on the map under the new ids (e.g. after the fill was re-added).
      for (const layer of [...this.uploaded, ...layers]) {
        this.remove(map, layer);
      }
      this.uploaded = [];
      this.stale = false;
    }
    if (layers.length !== this.uploaded.length || layers.some((l, i) => l !== this.uploaded[i])) {
      this.update(map, layers);
      this.uploaded = layers;
    }
    for (const layer of layers) {
      this.mark(map, layer);
    }
  }

  /** Rings the layer's features selected and pointed at. */
  private mark(map: MapLibreMap, layer: MapFeatureLayer): void {
    const { highlight, pointed } = layerIds(layer);
    const idOf = (ref: MapFeatureRef | null) => (ref?.layerId === layer.id ? ref.featureId : null);
    const selectedId = idOf(this.inputs.selectedFeature());
    const pointedId = idOf(this.inputs.pointedFeature());
    if (hasMarks(layer) && !('url' in layer.data)) {
      const before = this.marked.get(layer.id);
      const next: Marked = { layer, selectedId, pointedId };
      if (before && sameMarks(before, next)) {
        return;
      }
      this.marked.set(layer.id, next);
      const ids = [selectedId, pointedId].filter((id) => id !== null);
      if (ids.length > 0 || before?.selectedId != null || before?.pointedId != null) {
        const drawn = layerTest(layer) ?? (() => true);
        const found = layer.data.features.filter((f) => ids.includes(f.id) && drawn(f));
        void (map.getSource(marksId(layer)) as GeoJSONSource | undefined)?.setData(
          collection(found),
        );
      }
    }
    map.setFilter(highlight, markFilter(layer, selectedId));
    map.setFilter(pointed, markFilter(layer, pointedId));
  }

  /**
   * Brings the map from the layers drawn to `layers`, layer by layer: one drawn alike stays, with new features
   * (vehicles moving, ADR-0051) or another year's filter set in place; only the others are removed, added or replaced.
   */
  private update(map: MapLibreMap, layers: readonly MapFeatureLayer[]): void {
    const drawn = new Map(this.uploaded.map((l) => [l.id, l]));
    const kept = new Set<string>();
    for (const layer of layers) {
      const old = drawn.get(layer.id);
      if (old && drawnAlike(old, layer)) {
        kept.add(layer.id);
        this.refresh(map, old, layer);
      }
    }
    // A layer to add is removed first too: one left on the map under its id would make adding it fail.
    for (const layer of [...this.uploaded, ...layers]) {
      if (!kept.has(layer.id)) {
        this.remove(map, layer);
      }
    }
    // Polygons and lines below the place labels, points above them; all keep the input order. Each group is walked from
    // its top down, so a layer always has the one above it to go under.
    for (const points of [true, false]) {
      const group = (l: MapFeatureLayer) => (l.kind === 'point') === points;
      const next = layers.filter(group);
      const stay = (list: readonly MapFeatureLayer[]) =>
        list.filter((l) => group(l) && kept.has(l.id)).map((l) => l.id);
      const reordered = !sameValue(stay(this.uploaded), stay(next));
      if (!reordered && next.every((l) => kept.has(l.id))) {
        continue;
      }
      // Without a basemap there are no labels: areas and lines then go below the lowest point layer.
      const lowestPoint = () =>
        layers
          .filter((l) => l.kind === 'point')
          .flatMap(drawnIds)
          .find((id) => map.getLayer(id));
      let above = points ? undefined : (firstSymbolLayer(map) ?? lowestPoint());
      for (const layer of next.reverse()) {
        if (!kept.has(layer.id)) {
          this.add(map, layer, above);
        } else if (reordered) {
          for (const id of drawnIds(layer).filter((i) => map.getLayer(i))) {
            map.moveLayer(id, above);
          }
        }
        above = drawnIds(layer).find((id) => map.getLayer(id)) ?? above;
      }
    }
  }

  /** Gives a layer that stays its new features, filter and icon zoom, if they changed. */
  private refresh(map: MapLibreMap, old: MapFeatureLayer, layer: MapFeatureLayer): void {
    const changed = (keys: readonly (keyof MapFeatureLayer)[]) =>
      keys.some((key) => !sameValue(old[key], layer[key]));
    // A grouped source holds only the features drawn, so its groups are counted anew.
    const regrouped = groupsPoints(layer) && changed(['filter', 'hidden']);
    if (!tileSource(layer) && (layer.data !== old.data || regrouped)) {
      void (map.getSource(sourceId(layer)) as GeoJSONSource | undefined)?.setData(
        sourceData(layer),
      );
    }
    if (changed(RESTYLED)) {
      const theme = this.inputs.theme();
      const before = featureMapLayers(old, theme);
      featureMapLayers(layer, theme).forEach((next, i) => restyle(map, before[i], next));
    }
  }

  private remove(map: MapLibreMap, layer: MapFeatureLayer): void {
    for (const id of drawnIds(layer)) {
      if (map.getLayer(id)) {
        map.removeLayer(id);
      }
    }
    for (const id of [sourceId(layer), marksId(layer)]) {
      if (map.getSource(id)) {
        map.removeSource(id);
      }
    }
    this.marked.delete(layer.id);
  }

  private add(map: MapLibreMap, layer: MapFeatureLayer, before?: string): void {
    for (const [id, source] of featureSources(layer)) {
      map.addSource(id, source);
    }
    for (const drawn of featureMapLayers(layer, this.inputs.theme())) {
      map.addLayer(drawn, before);
    }
  }

  /** Top-most feature-layer feature at a screen point (points, then lines, then polygons; later layers first). */
  featureAt(map: MapLibreMap, point: { x: number; y: number }): FeatureHit | null {
    // Later layers are drawn on top; the sort is stable, so that order holds within each kind.
    const layers = [...this.uploaded]
      .reverse()
      .sort((a, b) => drawOrder(b.kind) - drawOrder(a.kind));
    for (const layer of layers) {
      const { main, icon, group } = layerIds(layer);
      // An icon on a line is wider than the line; one on a point is inside its disc.
      const drawn = [group, main, ...(layer.kind === 'line' ? [icon] : [])].filter((id) =>
        map.getLayer(id),
      );
      if (drawn.length === 0) {
        continue;
      }
      // A few pixels of slack make small points and thin lines easy to hit.
      const feature = map.queryRenderedFeatures(hitBox(layer.kind, point), { layers: drawn })[0];
      if (feature) {
        const properties = (feature.properties ?? {}) as Record<string, OverlayValue>;
        const position = drawnPosition(feature);
        const id = properties['cluster_id'];
        return {
          layer,
          properties,
          position,
          ...(position && typeof id === 'number' && groupsPoints(layer)
            ? { group: { id, count: Number(properties['point_count']), position } }
            : {}),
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
    const source = sourceId({ id: selected.layerId });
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
}

/** What a layer's source of marks was last given. */
interface Marked {
  readonly layer: MapFeatureLayer;
  readonly selectedId: string | null;
  readonly pointedId: string | null;
}

/** Whether the rings stay as they are: the same features, of the same data, year and kinds. */
function sameMarks(a: Marked, b: Marked): boolean {
  return (
    a.selectedId === b.selectedId &&
    a.pointedId === b.pointedId &&
    ((b.selectedId === null && b.pointedId === null) ||
      (a.layer.data === b.layer.data &&
        sameValue(a.layer.filter, b.layer.filter) &&
        sameValue(a.layer.hidden, b.layer.hidden)))
  );
}

/** What changes how a layer is drawn but is set in place, so that playing through years does not make it blink. */
const RESTYLED = ['filter', 'hidden', 'iconZoom'] as const satisfies (keyof MapFeatureLayer)[];

/** Brings one map layer from how it was drawn to how it is drawn now, setting only what differs. */
function restyle(map: MapLibreMap, old: DrawnLayer, next: DrawnLayer): void {
  if (!map.getLayer(next.id)) {
    return;
  }
  if (!sameValue(old.filter, next.filter)) {
    map.setFilter(next.id, next.filter ?? null);
  }
  if (old.minzoom !== next.minzoom) {
    map.setLayerZoomRange(next.id, next.minzoom ?? 0, next.maxzoom ?? 24);
  }
  const changed = (key: 'paint' | 'layout') => {
    const before = (old[key] ?? {}) as Record<string, unknown>;
    return Object.entries(next[key] ?? {}).filter(([name, v]) => !sameValue(before[name], v));
  };
  for (const [name, value] of changed('paint')) {
    map.setPaintProperty(next.id, name as never, value as never);
  }
  for (const [name, value] of changed('layout')) {
    map.setLayoutProperty(next.id, name as never, value as never);
  }
}

/** What a layer can change without being drawn again: set in place or never drawn (tooltip, card). */
const SET_IN_PLACE: ReadonlySet<string> = new Set<keyof MapFeatureLayer>([
  ...RESTYLED,
  'data',
  'name',
  'describe',
  'noCard',
]);

/**
 * Whether the map can keep a layer for its new input: the same archive or GeoJSON both times, and the same kind,
 * colours, sizes and credits by value (a page may build equal ones anew).
 */
function drawnAlike(previous: MapFeatureLayer, next: MapFeatureLayer): boolean {
  if (
    !sameValue(tileSource(previous), tileSource(next)) ||
    groupsPoints(previous) !== groupsPoints(next)
  ) {
    return false;
  }
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]) as Set<
    keyof MapFeatureLayer
  >;
  return [...keys].every((k) => SET_IN_PLACE.has(k) || sameValue(previous[k], next[k]));
}

/** Whether two small plain values (options, never features) are equal. */
function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
