import { Signal } from '@angular/core';
import { Map as MapLibreMap } from 'maplibre-gl';
import { chartInk, ColorTheme, themedColor } from '../../../core/theme/palette';
import { boundarySource, firstSymbolLayer, layerSource, tilesOf } from './map-sources';
import { MapOverlay, MapTileSource } from './map-types';
import { CIRCLE_LAYER } from './place-circles';

/**
 * The second set of boundaries drawn as outlines above the fill (`overlay` input, e.g. county borders over
 * municipalities), with the selected place outlined in it too. Not interactive.
 */

const OVERLAY_SOURCE = 'lx-overlay';
const OVERLAY_LAYER = 'lx-overlay-line';
const OVERLAY_SELECTED_LAYER = 'lx-overlay-selected';

/** What the outline overlay is drawn from. */
export interface BoundaryOverlayInputs {
  readonly overlay: Signal<MapOverlay | null>;
  readonly selectedId: Signal<string | null>;
  readonly theme: Signal<ColorTheme>;
}

/** The outline overlay on one map. */
export class BoundaryOverlay {
  /** The overlay as drawn; undefined after the map's style or the fill was (re-)added. */
  private uploaded?: MapOverlay | null;

  constructor(private readonly inputs: BoundaryOverlayInputs) {}

  /** Forgets what is drawn: the next {@link sync} adds the overlay again (on top of the fill). */
  reset(): void {
    this.uploaded = undefined;
  }

  /** The archive of the drawn overlay when `sourceId` is its source and it is tiled; else null. */
  failedTiles(sourceId: unknown): MapTileSource | null {
    return sourceId === OVERLAY_SOURCE && this.uploaded ? tilesOf(this.uploaded.boundaries) : null;
  }

  /** Adds, removes or replaces the overlay when its input changed; outlines the selected place in it. */
  sync(map: MapLibreMap): void {
    const overlay = this.inputs.overlay();
    if (this.uploaded !== overlay) {
      for (const layer of [OVERLAY_SELECTED_LAYER, OVERLAY_LAYER]) {
        if (map.getLayer(layer)) {
          map.removeLayer(layer);
        }
      }
      if (map.getSource(OVERLAY_SOURCE)) {
        map.removeSource(OVERLAY_SOURCE);
      }
      if (overlay) {
        map.addSource(
          OVERLAY_SOURCE,
          boundarySource(overlay.boundaries, overlay.attribution ?? ''),
        );
        const from = layerSource(OVERLAY_SOURCE, tilesOf(overlay.boundaries));
        const theme = this.inputs.theme();
        map.addLayer(
          {
            id: OVERLAY_LAYER,
            type: 'line',
            ...from,
            paint: { 'line-color': themedColor(overlay.color, theme), 'line-width': overlay.width },
          },
          map.getLayer(CIRCLE_LAYER) ? CIRCLE_LAYER : firstSymbolLayer(map),
        );
        map.addLayer({
          id: OVERLAY_SELECTED_LAYER,
          type: 'line',
          ...from,
          filter: ['==', ['get', 'id'], ''],
          paint: { 'line-color': chartInk(theme).primary, 'line-width': 2.5 },
        });
      }
      this.uploaded = overlay;
    }
    if (overlay) {
      map.setFilter(OVERLAY_SELECTED_LAYER, ['==', ['get', 'id'], this.inputs.selectedId() ?? '']);
    }
  }

  /** Re-colours the drawn overlay for the current theme, in place. */
  applyTheme(map: MapLibreMap): void {
    const theme = this.inputs.theme();
    if (map.getLayer(OVERLAY_SELECTED_LAYER)) {
      map.setPaintProperty(OVERLAY_SELECTED_LAYER, 'line-color', chartInk(theme).primary);
    }
    const overlay = this.uploaded;
    if (overlay && map.getLayer(OVERLAY_LAYER)) {
      map.setPaintProperty(OVERLAY_LAYER, 'line-color', themedColor(overlay.color, theme));
    }
  }
}
