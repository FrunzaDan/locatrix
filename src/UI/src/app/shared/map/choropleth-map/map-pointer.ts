import { Map as MapLibreMap, Popup } from 'maplibre-gl';
import { featurePick, MapSpots } from './map-spots';
import { MapFeaturePick } from './map-types';
import { PlaceLayers } from './place-layers';

/** Mouse and touch on the map: the tooltip and hover outline under the pointer, and a click that selects. */

/** Where a click's choice goes (the map's outputs). */
export interface MapSelection {
  readonly feature: (pick: MapFeaturePick) => void;
  readonly place: (id: string) => void;
}

/** The tooltip shared by the pointer and the keyboard's centre mark. */
export function mapPopup(): Popup {
  return new Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 12,
    className: 'lx-map-popup',
  });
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
): void {
  map.on('mousemove', (e) => {
    const spot = spots.at(map, e.point);
    map.getCanvas().style.cursor = spot ? 'pointer' : '';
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
