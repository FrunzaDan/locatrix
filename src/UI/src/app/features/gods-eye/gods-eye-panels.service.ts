import { DestroyRef, inject, Injectable, linkedSignal, signal } from '@angular/core';
import { FitPadding } from '../../shared/map/choropleth-map/choropleth-map.component';
import { GodsEyeLink } from './gods-eye-link.service';
import { framePadding, narrowPadding, StageRoom } from './panel-room';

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

  private readonly narrowNow = signal(false);
  /** The narrow layout (the stylesheets' breakpoint): followed, so a turned tablet or a resized window changes it. */
  readonly narrow = this.narrowNow.asReadonly();

  /** The layer panel: closed on a narrow screen until asked for, else as this tab left it; each layout starts anew. */
  readonly panelOpen = linkedSignal(() => !this.narrow() && storedPanel() !== 'hidden');
  /** The table view of the map (WCAG 1.1.1): it takes the layer panel's place while open. */
  readonly tableOpen = linkedSignal({
    source: () => ({ link: { table: this.link.query.table() }, deps: null }),
    computation: this.link.writes.follow(({ table }) => table === '1'),
  });

  /** The legend on a narrow screen: folded to its button until asked for, as open it covers the country. */
  readonly legendOpen = signal(false);

  /** The stage's width and what its controls take, as measured; null before (`MapControlsClearanceDirective`). */
  readonly stage = signal<StageRoom | null>(null);
  /** The timeline bar's height in pixels, 0 while there is none: what stands above it clears it. */
  readonly timelineHeight = signal(0);

  private cardOpen: () => boolean = () => false;

  /** Called once by the page: whether something is selected, so its dossier or card is open or about to be. */
  bindCard(open: () => boolean): void {
    this.cardOpen = open;
  }

  constructor() {
    const query = typeof window !== 'undefined' ? window.matchMedia?.(NARROW_QUERY) : undefined;
    if (query) {
      const follow = () => this.narrowNow.set(query.matches);
      follow();
      query.addEventListener?.('change', follow);
      inject(DestroyRef).onDestroy(() => query.removeEventListener?.('change', follow));
    }
  }

  /** Hides or shows the layer panel (button, or the map's key); remembered for this tab's session. */
  setPanelOpen(open: boolean): void {
    this.panelOpen.set(open);
    if (!this.narrow()) {
      storePanel(open ? null : 'hidden');
    }
  }

  /**
   * Room around a framed place, clear of the floating panels: layer panel or table on the left and dossier on the right,
   * or on a narrow screen the dossier's sheet below (`opensCard`: the place framed opens it, selected yet or not).
   */
  fitPadding(opensCard = false): FitPadding {
    if (this.narrow()) {
      return narrowPadding(opensCard || this.cardOpen(), this.stage());
    }
    const left = this.tableOpen() ? 'table' : this.panelOpen() ? 'panel' : null;
    return framePadding(left, this.stage(), this.timelineHeight());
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
