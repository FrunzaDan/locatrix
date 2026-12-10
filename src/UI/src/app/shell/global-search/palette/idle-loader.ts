import { signal } from '@angular/core';
import { Observable, Subscription, take } from 'rxjs';

/** Where one key's load is. */
export type LoadState<V> =
  | { readonly status: 'loading' }
  | { readonly status: 'loaded'; readonly value: V }
  | { readonly status: 'error' };

/** How long the wanted key must stay wanted before it loads (the reader may still be moving through the list). */
export const IDLE_DELAY_MS = 250;

/**
 * Loads what the palette's preview shows for the active result, sparingly: only a key still wanted after
 * {@link IDLE_DELAY_MS} (arrowing through the list loads nothing), at most one load in flight (a key wanted meanwhile
 * waits for it), each key once per palette (errors included: the preview says it could not load).
 */
export class IdleLoader<V> {
  private readonly states = signal<ReadonlyMap<string, LoadState<V>>>(new Map());
  private wanted: string | null = null;
  private inFlight: Subscription | null = null;
  /** The wanted key's delay passed while another load was in flight: it starts when that one ends. */
  private due = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly load: (key: string) => Observable<V>,
    private readonly delayMs = IDLE_DELAY_MS,
  ) {}

  /** The key's state; undefined until it starts loading. Read in a reactive context to follow it. */
  state(key: string): LoadState<V> | undefined {
    return this.states().get(key);
  }

  /** The key the reader is on now (null: none that needs loading). */
  want(key: string | null): void {
    clearTimeout(this.timer);
    this.wanted = key;
    this.due = false;
    if (key === null || this.states().has(key)) {
      return;
    }
    this.timer = setTimeout(() => {
      this.due = true;
      this.start();
    }, this.delayMs);
  }

  /** Stops the timer and the load in flight (the palette closed). */
  destroy(): void {
    clearTimeout(this.timer);
    this.inFlight?.unsubscribe();
    this.inFlight = null;
    this.wanted = null;
  }

  private start(): void {
    const key = this.wanted;
    if (!this.due || key === null || this.inFlight || this.states().has(key)) {
      return;
    }
    this.due = false;
    this.set(key, { status: 'loading' });
    let done = false;
    const finish = (state: LoadState<V>) => {
      done = true;
      this.set(key, state);
      this.inFlight = null;
      // A key wanted while this one loaded, whose delay has passed (`due`), loads now.
      this.start();
    };
    const subscription = this.load(key)
      .pipe(take(1))
      .subscribe({
        next: (value) => finish({ status: 'loaded', value }),
        error: () => finish({ status: 'error' }),
        complete: () => {
          if (!done) {
            finish({ status: 'error' });
          }
        },
      });
    if (!done) {
      this.inFlight = subscription;
    }
  }

  private set(key: string, state: LoadState<V>): void {
    this.states.update((all) => new Map(all).set(key, state));
  }
}
