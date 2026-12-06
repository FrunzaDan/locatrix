import { Map as MapLibreMap } from 'maplibre-gl';
import { FILL_FADE_MS } from '../map-motion';

/**
 * The old fill colours cross-fading into new ones (UX wave 2): a still of the map, drawn in the frame before the new
 * colours, laid over the map and faded out. The canvas is created on first use; the caller skips it under reduced
 * motion.
 */
export class FillFade {
  private canvas?: HTMLCanvasElement;
  private fade?: Animation;

  /**
   * Copies the frame just drawn (inside its `render` event, while the drawing buffer still holds it) onto a canvas over
   * the map and fades that out: the old colours dissolve into the new ones. Decorative only; a read refused by the
   * browser or a zero-sized map simply skips it.
   */
  start(map: MapLibreMap): void {
    const source = map.getCanvas();
    if (source.width === 0 || source.height === 0) {
      return;
    }
    this.end();
    let still = this.canvas;
    if (!still) {
      still = document.createElement('canvas');
      still.className = 'lx-fill-fade';
      still.setAttribute('aria-hidden', 'true');
      // Created here, outside the template: placed with inline styles over the map's canvas, never in the way.
      Object.assign(still.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        pointerEvents: 'none',
      });
      this.canvas = still;
    }
    // Right above the map's canvas: markers, popups and controls stay above the still.
    source.after(still);
    still.width = source.width;
    still.height = source.height;
    still.style.width = `${source.clientWidth}px`;
    still.style.height = `${source.clientHeight}px`;
    still.hidden = false;
    try {
      still.getContext('2d')?.drawImage(source, 0, 0);
    } catch {
      this.end();
      return;
    }
    if (typeof still.animate !== 'function') {
      this.end();
      return;
    }
    const fade = still.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: FILL_FADE_MS,
      easing: 'ease-out',
      fill: 'forwards',
    });
    this.fade = fade;
    fade.onfinish = () => {
      if (this.fade === fade) {
        this.end();
      }
    };
  }

  /** Removes the still at once (a finished fade, a camera move, a new fade). */
  end(): void {
    this.fade?.cancel();
    this.fade = undefined;
    const still = this.canvas;
    if (still && !still.hidden) {
      still.hidden = true;
      // Frees the copy's memory until the next fade.
      still.width = 0;
      still.height = 0;
    }
  }
}
