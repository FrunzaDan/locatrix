import { Map as MapLibreMap, Popup } from 'maplibre-gl';
import { featurePick, MapSpots } from './map-spots';
import { roundedPosition } from './map-camera';
import { MapFeaturePick, MapPosition } from './map-types';
import { PlaceLayers } from './place-layers';

/** Mouse and touch on the map: the tooltip and hover outline under the pointer, and a click that selects. */

/** Where a click's choice goes (the map's outputs). */
export interface MapSelection {
  readonly feature: (pick: MapFeaturePick) => void;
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
    place: (id) => {
      if (!drawing()) {
        selected.place(id);
      }
    },
  };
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

/**
 * One handler for every layer: features of the top-most feature layer win over the place under them, in the tooltip
 * and on click (a point or line that opens a card, else the place).
 */
export function registerPointer(
  map: MapLibreMap,
  popup: Popup,
  spots: MapSpots,
  places: PlaceLayers,
  selected: MapSelection,
  drawing?: MapDrawing,
): void {
  map.on('mousemove', (e) => {
    const spot = spots.at(map, e.point);
    map.getCanvas().style.cursor = drawing?.active() ? 'crosshair' : spot ? 'pointer' : '';
    places.setHovered(map, spots.placeAt(map, e.point) ?? null);
    if (spot) {
      popup.setLngLat(e.lngLat).setDOMContent(spot.element).addTo(map);
    } else {
      popup.remove();
    }
  });
  map.on('mouseout', () => {
    map.getCanvas().style.cursor = '';
    places.setHovered(map, null);
    popup.remove();
  });
  map.on('click', (e) => {
    if (drawing?.active()) {
      drawing.clicked(roundedPosition(e.lngLat.lng, e.lngLat.lat));
      return;
    }
    const hit = spots.cardFeatureAt(map, e.point);
    if (hit) {
      selected.feature(featurePick(hit));
      return;
    }
    const id = spots.placeAt(map, e.point);
    if (id !== undefined) {
      selected.place(id);
    }
  });
}
