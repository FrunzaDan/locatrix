import { effect, untracked } from '@angular/core';
import { LngLat, Map as MapLibreMap, Popup } from 'maplibre-gl';
import { FeatureHit } from './feature-layers';
import { featurePick, MapSpots } from './map-spots';
import { roundedPosition } from './map-camera';
import { MapFeaturePick, MapFeatureRef, MapPosition } from './map-types';
import { PlaceLayers } from './place-layers';

/** Mouse and touch on the map: the tooltip and hover outline under the pointer, and a click that selects. */

/** Where a click's choice goes (the map's outputs; a group of points opens on the map itself). */
export interface MapSelection {
  readonly feature: (pick: MapFeaturePick) => void;
  readonly group: (hit: FeatureHit) => void;
  readonly place: (id: string) => void;
}

/**
 * Drawing on the map (wave C, God's Eye's area and measure tools): while `active`, a click is handed to `clicked` at its
 * position and selects nothing, and the cursor is a crosshair.
 */
export interface MapDrawing {
  readonly active: () => boolean;
  readonly clicked: (position: MapPosition) => void;
}

/** A selection that does nothing while `drawing` (wave C: a click then draws, Enter and Space select nothing). */
export function unlessDrawing(drawing: () => boolean, selected: MapSelection): MapSelection {
  return {
    feature: (pick) => {
      if (!drawing()) {
        selected.feature(pick);
      }
    },
    group: (hit) => {
      if (!drawing()) {
        selected.group(hit);
      }
    },
    place: (id) => {
      if (!drawing()) {
        selected.place(id);
      }
    },
  };
}

/** Chooses a feature hit: a group opens, a single feature is selected. */
export function choose(selected: MapSelection, hit: FeatureHit): void {
  if (hit.group) {
    selected.group(hit);
  } else {
    selected.feature(featurePick(hit));
  }
}

/** The map while drawing: a crosshair, and no zoom on a double-click (the drawing's second click at one point). */
export function drawingMode(map: MapLibreMap | undefined, drawing: boolean): void {
  if (!map) {
    return;
  }
  map.getCanvas().style.cursor = drawing ? 'crosshair' : '';
  if (drawing) {
    map.doubleClickZoom.disable();
  } else {
    map.doubleClickZoom.enable();
  }
}

/**
 * The tooltip shared by the pointer and the keyboard's centre mark. A map clipped at a divider (the swipe map's second
 * map) shows it in its `partner`, the unclipped map of the same box and camera under it, so the clip never cuts it.
 */
export function mapPopup(partner?: () => MapLibreMap | null | undefined): Popup {
  const popup = new Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 12,
    className: 'lx-map-popup',
  });
  // MapLibre builds the element anew each time it opens, inside its own map.
  popup.on('open', () => partner?.()?.getContainer().append(popup.getElement()));
  return popup;
}

/** What else the pointer handler asks and tells. */
export interface PointerExtras {
  readonly drawing?: MapDrawing;
  /** Something else stands over the map (a group's list): no tooltip beside it. */
  readonly covered?: () => boolean;
  /** The keyboard's centre mark shows the tooltip now: it is not the pointer's to change. */
  readonly keyboard?: () => boolean;
  /** The point or line under the mouse, when it changes; null for none. Never by touch, which points at nothing. */
  readonly pointed?: (feature: MapFeatureRef | null) => void;
}

/** How long after a touch the browser's stand-in mouse events are taken for that touch (ms). */
const TOUCH_ECHO_MS = 1000;

/**
 * One handler for every layer: features of the top-most feature layer win over the place under them, in the tooltip
 * and on click (a point or line that opens a card, else the place). Gives back how to make the open tooltip anew where it
 * stands, for {@link refreshTooltip}: a resting pointer, or a finger that has left, sends no event when the values change.
 */
export function registerPointer(
  map: MapLibreMap,
  popup: Popup,
  spots: MapSpots,
  places: PlaceLayers,
  selected: MapSelection,
  { drawing, covered, keyboard, pointed }: PointerExtras = {},
): () => void {
  let touched = -Infinity;
  let last: string | null = null;
  /** Where the pointer's tooltip stands; null while it shows none. */
  let shownAt: LngLat | null = null;
  const point = (feature: MapFeatureRef | null) => {
    const key = feature && `${feature.layerId}/${feature.featureId}`;
    if (key !== last) {
      last = key;
      pointed?.(feature);
    }
  };
  map.on('touchstart', () => (touched = performance.now()));
  map.on('touchend', () => (touched = performance.now()));
  map.on('mousemove', (e) => {
    const tapped = performance.now() - touched <= TOUCH_ECHO_MS;
    const spot = covered?.() ? null : spots.at(map, e.point, tapped);
    if (!tapped) {
      point(spot?.feature ?? null);
    }
    map.getCanvas().style.cursor = drawing?.active() ? 'crosshair' : spot ? 'pointer' : '';
    places.setHovered(map, spots.placeAt(map, e.point) ?? null);
    if (spot) {
      popup.setLngLat(e.lngLat).setDOMContent(spot.element).addTo(map);
    } else {
      spots.leave();
      popup.remove();
    }
    shownAt = spot ? e.lngLat : null;
  });
  map.on('mouseout', () => {
    point(null);
    shownAt = null;
    map.getCanvas().style.cursor = '';
    places.setHovered(map, null);
    spots.leave();
    popup.remove();
  });
  map.on('click', (e) => {
    if (drawing?.active()) {
      drawing.clicked(roundedPosition(e.lngLat.lng, e.lngLat.lat));
      return;
    }
    const hit = spots.cardFeatureAt(map, e.point);
    if (hit) {
      if (hit.group) {
        popup.remove();
      }
      choose(selected, hit);
      return;
    }
    const id = spots.placeAt(map, e.point);
    if (id !== undefined) {
      selected.place(id);
    }
  });
  return () => {
    if (!shownAt || !popup.isOpen() || keyboard?.()) {
      return;
    }
    const spot = spots.at(map, map.project(shownAt));
    if (spot) {
      popup.setDOMContent(spot.element);
    } else {
      popup.remove();
    }
  };
}

/** Makes the open tooltip anew (`refresh`) whenever what it is made of changes: a play's next period, another indicator. */
export function refreshTooltip(madeOf: () => unknown, refresh: () => void): void {
  effect(() => {
    madeOf();
    untracked(refresh);
  });
}
