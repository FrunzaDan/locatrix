import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken, signal } from '@angular/core';

/** The browser storage key; the stored JSON is `{ version, places }` (see {@link parseMyPlaces}). */
export const MY_PLACES_KEY = 'locatrix.myPlaces';
/** The version of the stored JSON; a file of another version is ignored, never half-read. */
export const MY_PLACES_VERSION = 1;
/** How many places a reader can pin (owner question 6, UX wave 4). */
export const MY_PLACES_LIMIT = 12;

/** One pinned place, kept in this browser only (nothing is sent anywhere). */
export interface PinnedPlace {
  readonly id: string;
  /** When it was pinned (ISO time). */
  readonly pinnedAt: string;
  /** `yyyy-MM-dd` of the data build (`catalog.generatedAt`) the reader last saw when opening the place's page. */
  readonly seen: string;
}

/** What {@link MyPlacesService.pin} did. */
export type PinResult = 'pinned' | 'already' | 'full';

/**
 * Where the pins live: the browser's `localStorage`, or null where there is none or it is blocked (private mode).
 * Tests provide a fake.
 */
export const MY_PLACES_STORAGE = new InjectionToken<Storage | null>('MY_PLACES_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return inject(DOCUMENT).defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/** The build day a catalog's `generatedAt` stands for: the stamp a place is "seen" at, compared with changelog dates. */
export function dataStamp(generatedAt: string | null | undefined): string | null {
  return generatedAt && /^\d{4}-\d{2}-\d{2}/.test(generatedAt) ? generatedAt.slice(0, 10) : null;
}

/** The pins in stored JSON; anything wrong (not JSON, another version, bad entries) gives fewer pins, never an error. */
export function parseMyPlaces(json: string | null): PinnedPlace[] {
  if (!json) {
    return [];
  }
  try {
    const data: unknown = JSON.parse(json);
    if (!data || typeof data !== 'object') {
      return [];
    }
    const { version, places } = data as { version?: unknown; places?: unknown };
    if (version !== MY_PLACES_VERSION || !Array.isArray(places)) {
      return [];
    }
    const seen = new Set<string>();
    const result: PinnedPlace[] = [];
    for (const p of places as unknown[]) {
      const { id, pinnedAt, seen: stamp } = (p ?? {}) as Record<string, unknown>;
      if (
        typeof id === 'string' &&
        id &&
        typeof pinnedAt === 'string' &&
        typeof stamp === 'string' &&
        !seen.has(id)
      ) {
        seen.add(id);
        result.push({ id, pinnedAt, seen: stamp });
      }
    }
    return result.slice(0, MY_PLACES_LIMIT);
  } catch {
    return [];
  }
}

/**
 * The reader's pinned places ("My places"): kept in the browser's `localStorage` only, at most
 * {@link MY_PLACES_LIMIT}, in the reader's order. A place's last-seen stamp is the data build it was last opened at,
 * so the dashboard can say which datasets changed since. A blocked or full storage is ignored (the pins then last
 * until the page is closed), and a `storage` event from another tab reloads the list so two tabs agree.
 */
@Injectable({ providedIn: 'root' })
export class MyPlacesService {
  private readonly storage = inject(MY_PLACES_STORAGE);
  private readonly list = signal<readonly PinnedPlace[]>(this.read());

  /** The pinned places in order. */
  readonly places = this.list.asReadonly();

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    if (win) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === MY_PLACES_KEY) {
          this.list.set(this.read());
        }
      };
      win.addEventListener('storage', onStorage);
      inject(DestroyRef).onDestroy(() => win.removeEventListener('storage', onStorage));
    }
  }

  has(id: string): boolean {
    return this.list().some((p) => p.id === id);
  }

  /** Pins a place at the end, last seen at `stamp`; 'full' (nothing changed) at the cap. */
  pin(id: string, stamp: string, now: Date = new Date()): PinResult {
    if (this.has(id)) {
      return 'already';
    }
    if (this.list().length >= MY_PLACES_LIMIT) {
      return 'full';
    }
    this.set([...this.list(), { id, pinnedAt: now.toISOString(), seen: stamp }]);
    return 'pinned';
  }

  unpin(id: string): void {
    if (this.has(id)) {
      this.set(this.list().filter((p) => p.id !== id));
    }
  }

  /** Moves a pin to `index` (clamped); the rest keep their order. */
  moveTo(id: string, index: number): void {
    const from = this.list().findIndex((p) => p.id === id);
    if (from < 0) {
      return;
    }
    const next = [...this.list()];
    const [item] = next.splice(from, 1);
    next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
    this.set(next);
  }

  /** Moves a pin one place up (-1) or down (+1). */
  move(id: string, delta: -1 | 1): void {
    const from = this.list().findIndex((p) => p.id === id);
    if (from >= 0) {
      this.moveTo(id, from + delta);
    }
  }

  /** Records that the reader has seen the place at data build `stamp`; never moves the stamp back. */
  markSeen(id: string, stamp: string): void {
    const place = this.list().find((p) => p.id === id);
    if (place && stamp > place.seen) {
      this.set(this.list().map((p) => (p.id === id ? { ...p, seen: stamp } : p)));
    }
  }

  private set(next: readonly PinnedPlace[]): void {
    this.list.set(next);
    try {
      this.storage?.setItem(
        MY_PLACES_KEY,
        JSON.stringify({ version: MY_PLACES_VERSION, places: next }),
      );
    } catch {
      // Private mode or a full storage: the pins last until the page closes.
    }
  }

  private read(): PinnedPlace[] {
    try {
      return parseMyPlaces(this.storage?.getItem(MY_PLACES_KEY) ?? null);
    } catch {
      return [];
    }
  }
}
