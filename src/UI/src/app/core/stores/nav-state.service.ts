import { computed, inject, Injectable, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/** How the sidebar is drawn on wide screens: an icon rail, or the full sidebar. */
export type NavMode = 'rail' | 'full';

/** The one `localStorage` key of the sidebar's mode: `rail` or `full`, nothing else. */
export const NAV_STORAGE_KEY = 'lx-nav';

/** The sidebar's width in the two modes, in px; the shell and pages that need the width read it from here. */
export const NAV_WIDTH = { full: 248, rail: 64 } as const;

/** Whether a stored value is a mode. */
export function isNavMode(value: unknown): value is NavMode {
  return value === 'rail' || value === 'full';
}

/**
 * The sidebar's mode (collapsible sidebar, UX wave): the reader's choice, remembered in `localStorage`. It only
 * applies on wide screens (the shell slides the full sidebar over the page below 960 px). Pages may read
 * {@link railed} (God's Eye, for the room its panels get).
 */
@Injectable({ providedIn: 'root' })
export class NavStateService {
  private readonly document = inject(DOCUMENT);
  private readonly modeSignal = signal<NavMode>(this.readStored());

  readonly mode = this.modeSignal.asReadonly();
  /** True when the sidebar is the icon rail. */
  readonly railed = computed(() => this.modeSignal() === 'rail');

  set(mode: NavMode): void {
    this.modeSignal.set(mode);
    try {
      this.document.defaultView?.localStorage.setItem(NAV_STORAGE_KEY, mode);
    } catch {
      // Storage blocked: the choice holds until the page is closed.
    }
  }

  toggle(): void {
    this.set(this.railed() ? 'full' : 'rail');
  }

  private readStored(): NavMode {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(NAV_STORAGE_KEY);
      return isNavMode(stored) ? stored : 'full';
    } catch {
      return 'full';
    }
  }
}
