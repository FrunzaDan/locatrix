import { inject, Injectable, linkedSignal, signal } from '@angular/core';
import { FitPadding } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeLink } from './gods-eye-link.service';

const NARROW_QUERY = '(max-width: 960px)';
/** The layer panel hidden by the reader on a wide screen, for this tab's session (sessionStorage; nothing else). */
const PANEL_STORAGE_KEY = 'lx-gods-eye-panel';

/**
 * The floating panels of God's Eye: the layer panel (hidden or shown, remembered per tab), the table view that takes
 * its place (`table=1`), and the room they leave on the map for framing a place.
 */
@Injectable()
export class GodsEyePanels {
  private readonly link = inject(GodsEyeLink);

  readonly narrow = typeof window !== 'undefined' && !!window.matchMedia?.(NARROW_QUERY).matches;

  readonly panelOpen = signal(!this.narrow && storedPanel() !== 'hidden');
  /** The table view of the map (WCAG 1.1.1): it takes the layer panel's place while open. */
  readonly tableOpen = linkedSignal({
    source: () => ({ link: { table: this.link.query.table() }, deps: null }),
    computation: this.link.writes.follow(({ table }) => table === '1'),
  });

  /** Hides or shows the layer panel (button, or the map's key); remembered for this tab's session. */
  setPanelOpen(open: boolean): void {
    this.panelOpen.set(open);
    if (!this.narrow) {
      storePanel(open ? null : 'hidden');
    }
  }

  /** Room around a framed place, clear of the floating panels (layer panel on the left, dossier on the right). */
  fitPadding(): FitPadding | number {
    if (this.narrow) {
      return 24;
    }
    return { top: 40, bottom: 40, left: this.panelOpen() ? 340 : 40, right: 420 };
  }
}

/** The layer panel's state stored for this session, or null (none, or storage unavailable). */
function storedPanel(): string | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(PANEL_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storePanel(value: string | null): void {
  try {
    if (value === null) {
      sessionStorage.removeItem(PANEL_STORAGE_KEY);
    } else {
      sessionStorage.setItem(PANEL_STORAGE_KEY, value);
    }
  } catch {
    // Storage refused (private mode): the panel still opens and closes, it is only not remembered.
  }
}
