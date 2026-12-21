import { LngLatBoundsLike, Map as MapLibreMap } from 'maplibre-gl';
import { FitPadding, MapBounds, MapPosition, MapView } from './map-types';

/** Moving the camera and reading where it is. */

/** Length of a camera flight to a place (ms); instant under reduced motion (MapLibre checks the preference). */
const FLY_DURATION = 1400;

/** Flies the camera back to a view it reported earlier. */
export function flyToView(map: MapLibreMap, view: MapView): void {
  map.flyTo({
    center: [view.center[0], view.center[1]],
    zoom: view.zoom,
    pitch: view.pitch,
    bearing: view.bearing,
    duration: FLY_DURATION,
    essential: false,
  });
}

/**
 * Moves the camera to a [minLon, minLat, maxLon, maxLat] box. With `minZoom`, a box that would need less zoom is
 * centred at that zoom instead (a God's Eye scene drawn at the finer level).
 */
export function fitBox(
  map: MapLibreMap,
  bounds: readonly [number, number, number, number],
  padding: number | FitPadding,
  maxZoom: number,
  minZoom: number,
): void {
  const camera =
    minZoom > 0
      ? map.cameraForBounds(bounds as unknown as LngLatBoundsLike, { padding, maxZoom })
      : undefined;
  if (camera?.center && (camera.zoom ?? 0) < minZoom) {
    map.flyTo({
      center: camera.center,
      zoom: minZoom,
      duration: FLY_DURATION,
      essential: false,
    });
    return;
  }
  // A curved flight (zoom out, travel, zoom in) rather than a jump, so the reader sees where the place is.
  map.fitBounds(bounds as unknown as LngLatBoundsLike, {
    padding,
    maxZoom,
    duration: FLY_DURATION,
    essential: false,
  });
}

/**
 * Frames a map that started before its box was known (the catalog came after the map): without one MapLibre starts on
 * the whole world, centred on 0° 0°. Does nothing once the camera is anywhere else (a link's view, a scene, the reader).
 */
export function frameIfUnplaced(
  map: MapLibreMap | null,
  bbox: readonly [number, number, number, number] | null,
): void {
  const center = map?.getCenter();
  // Near 0° 0°, not at it: MapLibre moves the centre by a hair when it fits the world in the box.
  if (bbox && center && Math.abs(center.lng) < 0.001 && Math.abs(center.lat) < 0.001) {
    map?.fitBounds(bbox as unknown as LngLatBoundsLike, { padding: 24, duration: 0 });
  }
}

/** The camera position, rounded as `viewChanged` reports it (and URLs keep it). */
export function currentView(map: MapLibreMap): MapView {
  const center = map.getCenter();
  return {
    center: [round(center.lng, 4), round(center.lat, 4)],
    zoom: round(map.getZoom(), 2),
    pitch: Math.round(map.getPitch()),
    bearing: Math.round(map.getBearing()),
  };
}

/** What the camera shows, [west, south, east, north], rounded to 4 decimals as the view is. */
export function currentBounds(map: MapLibreMap): MapBounds {
  const b = map.getBounds();
  return [
    round(b.getWest(), 4),
    round(b.getSouth(), 4),
    round(b.getEast(), 4),
    round(b.getNorth(), 4),
  ];
}

/** Says what the camera shows, and its zoom unrounded, once the map has loaded and after every camera move. */
export function reportShown(
  map: MapLibreMap,
  bounds: { emit(bounds: MapBounds): void },
  zoom: { emit(zoom: number): void },
): void {
  const report = () => {
    bounds.emit(currentBounds(map));
    zoom.emit(map.getZoom());
  };
  map.once('load', report);
  map.on('moveend', report);
}

/** A pointer position as [longitude, latitude], rounded to 5 decimals. */
export function roundedPosition(lng: number, lat: number): MapPosition {
  return [round(lng, 5), round(lat, 5)];
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
