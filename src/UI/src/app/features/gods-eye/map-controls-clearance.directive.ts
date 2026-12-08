import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { controlsClearance, DEFAULT_CONTROLS_RIGHT } from './controls-clearance';

/** The CSS property the right column (view summary, dossier, feature card) and the timeline bar are placed by. */
export const CONTROLS_RIGHT_PROPERTY = '--lx-map-controls-right';

/**
 * Sets `--lx-map-controls-right` on the page's stage: how far from its right edge a panel must stay to leave the map's
 * top-right controls (zoom, compass, "Reset view", "Keyboard") uncovered. Their labels make the column wider than the
 * stylesheets' 56 px, more so in Romanian; covered, the keyboard list could not be opened. The column is found once
 * the map has made it, and its width followed.
 */
@Directive({ selector: '[lxMapControlsClearance]' })
export class MapControlsClearanceDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => this.watch());
  }

  private watch(): void {
    const stage = this.host.nativeElement;
    stage.style.setProperty(CONTROLS_RIGHT_PROPERTY, `${DEFAULT_CONTROLS_RIGHT}px`);
    if (typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') {
      return;
    }
    const corner = (): Element | null => stage.querySelector('.maplibregl-ctrl-top-right');
    const measure = (el: Element): void => {
      const right = controlsClearance(stage.getBoundingClientRect(), el.getBoundingClientRect());
      stage.style.setProperty(CONTROLS_RIGHT_PROPERTY, `${right}px`);
    };
    const sizes = new ResizeObserver(() => {
      const el = corner();
      if (el) measure(el);
    });
    const attach = (): boolean => {
      const el = corner();
      if (!el) return false;
      sizes.observe(el);
      measure(el);
      return true;
    };
    const made = new MutationObserver(() => {
      if (attach()) made.disconnect();
    });
    if (!attach()) made.observe(stage, { childList: true, subtree: true });
    this.destroyRef.onDestroy(() => {
      sizes.disconnect();
      made.disconnect();
    });
  }
}
