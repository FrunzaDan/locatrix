import {
  addProtocol,
  GeoJSONSource,
  Map as MapLibreMap,
  setWorkerUrl,
  SourceSpecification,
} from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import { BoundaryCollection } from '../../../interfaces/geography';
import { MapBoundaries, MapTileSource } from './map-types';
import { isTiled } from '../geometry';

/**
 * Where the map's polygons come from: a GeoJSON collection, or a PMTiles archive read with HTTP Range requests
 * through the `pmtiles://` protocol (ADR-0016 and its 2026-12-02 amendment).
 */

/**
 * MapLibre 6 locates its web worker relative to its own module URL, which does not survive bundling. The worker is
 * copied as a build asset (angular.json → vendor/maplibre, same package version) and registered once here.
 */
const WORKER_PATH = 'vendor/maplibre/maplibre-gl-worker.mjs';
let workerRegistered = false;

/** Registers the worker and the `pmtiles://` protocol (vector tile archives read with HTTP Range requests) once. */
export function registerWorker(): void {
  if (!workerRegistered) {
    setWorkerUrl(new URL(WORKER_PATH, document.baseURI).href);
    addProtocol('pmtiles', new Protocol().tile);
    workerRegistered = true;
  }
}

/** The archive of tiled boundaries; null for a GeoJSON collection. */
export function tilesOf(boundaries: BoundaryCollection | MapTileSource): MapTileSource | null {
  return isTiled(boundaries) ? boundaries : null;
}

/** Every place id the fill is coloured for. */
export function placeIds(boundaries: MapBoundaries): readonly string[] {
  return isTiled(boundaries) ? boundaries.ids : boundaries.features.map((f) => f.id);
}

/** The same polygons: the same collection, or the same archive and vector layer (ids may be a new array). */
export function sameBoundaries(a: MapBoundaries | undefined, b: MapBoundaries): boolean {
  return a === b || (!!a && isTiled(a) && isTiled(b) && a.url === b.url && a.layer === b.layer);
}

/** A GeoJSON source, or a vector source over a `pmtiles://` archive; both promote `id` for feature-state. */
export function boundarySource(
  boundaries: BoundaryCollection | MapTileSource,
  attribution: string,
): SourceSpecification {
  return isTiled(boundaries)
    ? { type: 'vector', url: `pmtiles://${boundaries.url}`, promoteId: 'id', attribution }
    : {
        type: 'geojson',
        data: boundaries as unknown as Parameters<GeoJSONSource['setData']>[0],
        promoteId: 'id',
        attribution,
      };
}

/** The source of a map layer, naming the vector layer when it is tiled. */
export function layerSource(
  source: string,
  tiles: MapTileSource | null,
): { source: string; 'source-layer'?: string } {
  return tiles ? { source, 'source-layer': tiles.layer } : { source };
}

/** What the ids of the app's own map layers start with. */
const OWN_PREFIX = 'lx-';

/**
 * The id of the basemap's first label layer: data layers go below it, so place names stay readable. Undefined without a
 * basemap, whatever symbols (icons, counts) the app drew itself.
 */
export function firstSymbolLayer(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((l) => l.type === 'symbol' && !l.id.startsWith(OWN_PREFIX))?.id;
}
