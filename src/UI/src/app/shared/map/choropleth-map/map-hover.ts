import { Map as MapLibreMap } from 'maplibre-gl';
import { roundedPosition } from './map-camera';
import { MapPosition } from './map-types';
import { PlaceLayers } from './place-layers';

/** What the pointer on the map tells the page: its position, and the place under it (idea 3: rows light up). */

/** `pointerMoved`: the mouse position at most once per animation frame, null when it leaves the map. */
export function reportPointer(
  map: MapLibreMap,
  emit: (position: MapPosition | null) => void,
): void {
  let frame: number | null = null;
  let last: MapPosition | null = null;
  map.on('mousemove', (e) => {
    last = roundedPosition(e.lngLat.lng, e.lngLat.lat);
    frame ??= requestAnimationFrame(() => {
      frame = null;
      emit(last);
    });
  });
  map.on('mouseout', () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    last = null;
    emit(null);
  });
}

/**
 * The hover shared with the page (idea 3): the place under the pointer is told when it changes (null when it leaves
 * every place), and a place the page points at (a table row, a bar) is outlined as if hovered while the pointer is
 * not on a place of the map.
 */
export class MapHoverLink {
  private pointerPlace: string | null = null;

  constructor(
    private readonly places: PlaceLayers,
    private readonly told: (id: string | null) => void,
  ) {}

  register(
    map: MapLibreMap,
    placeAt: (point: { x: number; y: number }) => string | undefined,
    outside: () => string | null,
  ): void {
    map.on('mousemove', (e) => this.point(placeAt(e.point) ?? null));
    map.on('mouseout', () => {
      this.point(null);
      this.places.setHovered(map, outside());
    });
  }

  /** Outlines the place the page points at, unless the pointer is on a place. */
  follow(map: MapLibreMap | null, id: string | null): void {
    if (map && this.pointerPlace === null) {
      this.places.setHovered(map, id);
    }
  }

  private point(id: string | null): void {
    if (id !== this.pointerPlace) {
      this.pointerPlace = id;
      this.told(id);
    }
  }
}
