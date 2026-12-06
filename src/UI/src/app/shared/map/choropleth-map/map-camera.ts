import { LngLatBoundsLike, Map as MapLibreMap } from 'maplibre-gl';
import { FitPadding, MapView } from './map-types';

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

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
