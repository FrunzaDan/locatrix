import { Map as MapLibreMap } from 'maplibre-gl';
import { PointedPlace } from '../../pointed-place/pointed-place.service';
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
 * The map's part in the place the page points at (`PointedPlace`, ADR-0123): the place under the pointer is told when it
 * changes (null when it leaves every place), and the place another view points at (a table row, a bar, another map) is
 * outlined as if hovered while the pointer is not on a place of this map. Without one, the map keeps to itself.
 */
export class MapHoverLink {
  private pointerPlace: string | null = null;

  constructor(
    private readonly places: PlaceLayers,
    private readonly pointed: PointedPlace | null,
  ) {}

  register(
    map: MapLibreMap,
    placeAt: (point: { x: number; y: number }) => string | undefined,
  ): void {
    map.on('mousemove', (e) => this.point(placeAt(e.point) ?? null));
    map.on('mouseout', () => {
      this.point(null);
      this.places.setHovered(map, this.elsewhere());
    });
  }

  /** Outlines the place another view points at, unless the pointer is on a place here. Reads the signal first. */
  follow(map: MapLibreMap | null): void {
    const id = this.elsewhere();
    if (map && this.pointerPlace === null) {
      this.places.setHovered(map, id);
    }
  }

  /** The map goes away: it points at nothing. */
  end(): void {
    this.point(null);
  }

  private elsewhere(): string | null {
    return this.pointed?.elsewhere(this) ?? null;
  }

  private point(id: string | null): void {
    if (id !== this.pointerPlace) {
      this.pointerPlace = id;
      this.pointed?.point(this, id);
    }
  }
}
