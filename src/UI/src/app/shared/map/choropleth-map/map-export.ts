import { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { ImageSnapshot } from '../../export/image-credits';
import { reducedMotion } from '../map-motion';

/** What the map hands out besides its drawing: a PNG of itself ("Download image") and a live event's pulse ring. */

/** How long a download waits for the map to finish loading before it draws what is there. */
const EXPORT_IDLE_TIMEOUT_MS = 8000;

/** A pulse ring's element is removed after this long even if its animation never ends (≤ 1 s animation). */
const PULSE_REMOVE_MS = 1500;

/**
 * The map as it is on screen, as a PNG ("Download image", wave 11): waits until the map has loaded what it
 * shows, asks for one more frame and reads the canvas inside that frame's `render` event, when the drawing
 * buffer still holds it (no `preserveDrawingBuffer`, which would slow every frame). Rejects when the browser refuses
 * to read the canvas (a tainted canvas: a basemap host that sends no CORS headers); the caller says so in a notice.
 * `container` holds the map's credits control, whose text the footer repeats.
 */
export async function mapImage(map: MapLibreMap, container: HTMLElement): Promise<ImageSnapshot> {
  if (!map.loaded()) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, EXPORT_IDLE_TIMEOUT_MS);
      map.once('idle', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    map.once('render', () => {
      try {
        resolve(map.getCanvas().toDataURL('image/png'));
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
    map.triggerRepaint();
  });
  const canvas = map.getCanvas();
  // What the map's own credits control shows (basemap, boundaries, overlays): the footer repeats it.
  const attribution = container.querySelector('.maplibregl-ctrl-attrib-inner');
  return {
    dataUrl,
    width: canvas.clientWidth,
    height: canvas.clientHeight,
    attribution: attribution?.textContent?.trim() ?? '',
  };
}

/**
 * One ring that grows once around a point (a new live event, ADR-0050): CSS-animated in under a second
 * (`.lx-map-pulse`, styles.scss), then removed; none under reduced motion. Decorative only: the event is in the table
 * and the summary. `color` is already drawn in the theme.
 */
export function pulseRing(
  map: MapLibreMap,
  lng: number,
  lat: number,
  color: string,
  diameter?: number,
): void {
  if (reducedMotion()) {
    return;
  }
  // MapLibre positions the marker's element with a transform: the ring that grows is its child.
  const element = document.createElement('div');
  element.setAttribute('aria-hidden', 'true');
  const ring = element.appendChild(document.createElement('div'));
  ring.className = 'lx-map-pulse';
  ring.style.setProperty('--lx-pulse-color', color);
  if (diameter !== undefined && diameter > 0) {
    // Starts at the drawn point's edge (its size says its magnitude), so a bigger event's ring is bigger.
    ring.style.width = `${diameter}px`;
    ring.style.height = `${diameter}px`;
  }
  const marker = new Marker({ element }).setLngLat([lng, lat]).addTo(map);
  let removed = false;
  const remove = () => {
    if (!removed) {
      removed = true;
      marker.remove();
    }
  };
  ring.addEventListener('animationend', remove, { once: true });
  setTimeout(remove, PULSE_REMOVE_MS);
}
