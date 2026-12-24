import { DestroyRef } from '@angular/core';
import {
  LngLatBoundsLike,
  Map as MapLibreMap,
  NavigationControl,
  StyleSpecification,
} from 'maplibre-gl';
import { BasemapStyle } from '../basemap-style';
import { ColorTheme, mapInk } from '../../../core/theme/palette';
import { drawIconsOnDemand } from './map-icons';
import { registerWorker } from './map-sources';
import { MapView } from './map-types';

/** Starting the MapLibre map: its style (or the boundaries-only fallback), first camera, language and controls. */

/**
 * MapLibre's own control texts (zoom buttons, compass, attribution) in the build's language; the rest of its
 * defaults are for controls this map does not show.
 */
const MAPLIBRE_LOCALE = {
  'NavigationControl.ZoomIn': $localize`:Tooltip of the map's zoom-in button@@maps.choroplethMap.zoomIn:Zoom in`,
  'NavigationControl.ZoomOut': $localize`:Tooltip of the map's zoom-out button@@maps.choroplethMap.zoomOut:Zoom out`,
  'NavigationControl.ResetBearing': $localize`:Tooltip of the map's compass button@@maps.choroplethMap.resetBearing:Drag to turn the map, click to put north back at the top`,
  'AttributionControl.ToggleAttribution': $localize`:Tooltip of the button that shows or hides the map's credits@@maps.choroplethMap.toggleAttribution:Show or hide the map's credits`,
  'AttributionControl.MapFeedback': $localize`:Link in the map's credits to report a problem with the map@@maps.choroplethMap.mapFeedback:Map feedback`,
  'CooperativeGesturesHandler.WindowsHelpText': $localize`:Shown over a small map inside a page when the reader scrolls over it on Windows or Linux@@maps.choroplethMap.cooperativeWindows:Use Ctrl + scroll to zoom the map`,
  'CooperativeGesturesHandler.MacHelpText': $localize`:Shown over a small map inside a page when the reader scrolls over it on a Mac@@maps.choroplethMap.cooperativeMac:Use ⌘ + scroll to zoom the map`,
  'CooperativeGesturesHandler.MobileHelpText': $localize`:Shown over a small map inside a page when the reader drags it with one finger on a touch screen@@maps.choroplethMap.cooperativeMobile:Use two fingers to move the map`,
};

/** The background layer of the boundaries-only style (its own id: a basemap style has a `background` of its own). */
const FALLBACK_BACKGROUND = 'lx-background';

/** Style used when no basemap is configured or the basemap cannot be loaded (ADR-0006), in the theme's background. */
export function fallbackStyle(theme: ColorTheme): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      {
        id: FALLBACK_BACKGROUND,
        type: 'background',
        paint: { 'background-color': mapInk(theme).background },
      },
    ],
  };
}

/** Re-colours the boundaries-only style's background for a theme (no-op under a basemap). */
export function applyFallbackTheme(map: MapLibreMap, theme: ColorTheme): void {
  if (map.getLayer(FALLBACK_BACKGROUND)) {
    map.setPaintProperty(FALLBACK_BACKGROUND, 'background-color', mapInk(theme).background);
  }
}

/** What the map starts from; read once. */
export interface MapStart {
  readonly container: HTMLElement;
  /** The basemap; null: boundaries only, on {@link fallbackStyle}. */
  readonly style: BasemapStyle;
  readonly theme: ColorTheme;
  /** A camera position, else the box to frame. */
  readonly view: MapView | null;
  readonly bbox: readonly [number, number, number, number] | null;
  /** Allows rotating and tilting. */
  readonly rotatable: boolean;
  /**
   * A small map inside a page: the wheel scrolls the page (Ctrl/⌘ + wheel zooms) and one finger scrolls it on a touch
   * screen (two fingers move the map), MapLibre's cooperative gestures.
   */
  readonly cooperative?: boolean;
}

/** Why the map could not start, in words, from what {@link createMap} threw. */
export function startFailure(error: unknown): string {
  return error instanceof Error && /webgl/i.test(error.message)
    ? $localize`:Why the map cannot start, followed by where the values are instead@@maps.choroplethMap.noWebgl:It requires WebGL2, which is unavailable or disabled.`
    : $localize`:Why the map cannot start, followed by where the values are instead@@maps.choroplethMap.rendererFailed:The map renderer failed to start.`;
}

/** Keeps the map as large as its box, and removes it with the component. */
export function keepSizeUntilDestroyed(
  map: MapLibreMap,
  box: HTMLElement,
  destroyRef: DestroyRef,
): void {
  const observer = new ResizeObserver(() => map.resize());
  observer.observe(box);
  destroyRef.onDestroy(() => {
    observer.disconnect();
    map.remove();
  });
}

/** Creates the map; throws when it cannot start (e.g. no WebGL2). */
export function createMap(start: MapStart): MapLibreMap {
  registerWorker();
  const view = start.view;
  const map = new MapLibreMap({
    container: start.container,
    style: start.style ?? fallbackStyle(start.theme),
    ...(view
      ? {
          center: [view.center[0], view.center[1]],
          zoom: view.zoom,
          pitch: view.pitch,
          bearing: view.bearing,
        }
      : {
          bounds: (start.bbox as LngLatBoundsLike | null) ?? undefined,
          fitBoundsOptions: { padding: 24 },
        }),
    attributionControl: { compact: true },
    locale: MAPLIBRE_LOCALE,
    dragRotate: start.rotatable,
    pitchWithRotate: start.rotatable,
    cooperativeGestures: start.cooperative ?? false,
  });
  drawIconsOnDemand(map);
  // The compact credits open themselves on a map wider than 640 px, and a long credits line covers whatever sits at
  // the bottom (a status strip, a layer panel). The credits must show when the map appears (OSMF attribution
  // guidelines; CC BY sources): on maps narrower than OPEN_CREDITS_FROM they stay open for CREDITS_OPEN_MS after the
  // map has loaded, or until the reader first moves the map or presses a key on it (the key hints are just above), then
  // fold to the (i) button, one click away.
  if (start.container.clientWidth < OPEN_CREDITS_FROM) {
    const fold = (): void => {
      start.container
        .querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')
        ?.classList.remove('maplibregl-compact-show');
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    map.once('load', () => (timer = setTimeout(fold, CREDITS_OPEN_MS)));
    map.on('movestart', (e) => {
      if (e.originalEvent) {
        fold();
      }
    });
    map.getCanvas().addEventListener('keydown', fold);
    map.once('remove', () => clearTimeout(timer));
  }
  return map;
}

/** The map width, in px, from which the credits stay open. */
const OPEN_CREDITS_FROM = 1200;
/** How long the credits stay open on a narrower map after it has loaded. */
const CREDITS_OPEN_MS = 6000;

/**
 * The zoom buttons (with the compass when rotatable) in `position`, then the page's own controls (rendered by the
 * template: "Reset view", "Keyboard") under them, in order; none at 'none'. Without rotation, touch and keys cannot
 * rotate either.
 */
export function addControls(
  map: MapLibreMap,
  rotatable: boolean,
  position: 'top-right' | 'bottom-right' | 'none',
  below: readonly (HTMLElement | undefined)[],
): void {
  // 'none': a map without controls (Explore's swipe map under the page's map, whose controls move both).
  if (position !== 'none') {
    map.addControl(
      new NavigationControl({ showCompass: rotatable, visualizePitch: rotatable }),
      position,
    );
    for (const control of below) {
      if (control) {
        map.addControl({ onAdd: () => control, onRemove: () => control.remove() }, position);
      }
    }
  }
  if (!rotatable) {
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
  }
}
