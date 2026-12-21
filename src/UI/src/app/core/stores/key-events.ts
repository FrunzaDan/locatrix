import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken, Signal, signal } from '@angular/core';
import { KeyEvent } from '../config/country-content.constants';

/**
 * The country's key events every time chart marks (ADR-0093), provided by `app.config.ts` as `ContentStore.events`.
 * Charts inject it optionally: without a provider (a component spec) they draw no events.
 */
export const KEY_EVENTS = new InjectionToken<Signal<readonly KeyEvent[]>>('KEY_EVENTS');

/** The one `localStorage` key of the key events switch: `on` or `off`, nothing else. */
export const KEY_EVENTS_STORAGE_KEY = 'lx-key-events';

/**
 * Whether the time charts draw the key events (ADR-0093): the reader's choice, on by default, switched from the key
 * under any chart and remembered in `localStorage`, so every chart follows it.
 */
@Injectable({ providedIn: 'root' })
export class KeyEventsSetting {
  private readonly document = inject(DOCUMENT);
  private readonly shownSignal = signal(this.readStored());

  /** True when the charts draw the key events. */
  readonly shown = this.shownSignal.asReadonly();

  set(shown: boolean): void {
    this.shownSignal.set(shown);
    try {
      this.document.defaultView?.localStorage.setItem(KEY_EVENTS_STORAGE_KEY, shown ? 'on' : 'off');
    } catch {
      // Storage blocked: the choice holds until the page is closed.
    }
  }

  private readStored(): boolean {
    try {
      return this.document.defaultView?.localStorage.getItem(KEY_EVENTS_STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  }
}
