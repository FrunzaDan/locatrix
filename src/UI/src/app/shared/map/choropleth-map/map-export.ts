import { Map as MapLibreMap } from 'maplibre-gl';
import { ImageSnapshot } from '../../export/image-credits';

/** The map as a PNG of itself ("Download image"). */

/** How long a download waits for the map to finish loading before it draws what is there. */
const LOADING_LIMIT_MS = 8000;
/** The same for a map that has loaded: icons just drawn are still fading in, but moving vehicles never come to rest. */
const RESTING_LIMIT_MS = 1000;

/**
 * The map as it is on screen, as a PNG ("Download image", wave 11): waits until the map has loaded what it
 * shows (icons and counts are drawn when first asked for, and its tiles wait for them) and has come to rest, asks for one more frame and reads the canvas inside that frame's `render` event, when the drawing
 * buffer still holds it (no `preserveDrawingBuffer`, which would slow every frame). Rejects when the browser refuses
 * to read the canvas (a tainted canvas: a basemap host that sends no CORS headers); the caller says so in a notice.
 * `container` holds the map's credits control, whose text the footer repeats.
 */
export async function mapImage(map: MapLibreMap, container: HTMLElement): Promise<ImageSnapshot> {
  await settled(map);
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

/** Resolves when the map has nothing left to load or to fade in, or after the limit. */
function settled(map: MapLibreMap): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      map.off('idle', done);
      resolve();
    };
    const timer = setTimeout(done, map.loaded() ? RESTING_LIMIT_MS : LOADING_LIMIT_MS);
    map.on('idle', done);
    // A map at rest draws nothing, so it would not say again that it is idle.
    map.triggerRepaint();
  });
}
