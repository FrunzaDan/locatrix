import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken, signal } from '@angular/core';

/** The browser storage key; the stored JSON is `{ version, views }` (see {@link parseSavedViews}). */
export const SAVED_VIEWS_KEY = 'locatrix.savedViews';
/** The version of the stored JSON; a file of another version is ignored, never half-read. */
export const SAVED_VIEWS_VERSION = 1;
/** How many views a reader can save. */
export const SAVED_VIEWS_LIMIT = 20;
/** The longest name kept; a longer one is cut. */
export const SAVED_VIEW_NAME_MAX = 80;
/** The pages whose whole state is in their address, so a saved address reopens the same view. */
export const SAVED_VIEW_PAGES = ['explore', 'analytics', 'find'] as const;
export type SavedViewPage = (typeof SAVED_VIEW_PAGES)[number];

/** One saved view, kept in this browser only (nothing is sent anywhere). */
export interface SavedView {
  readonly id: string;
  readonly name: string;
  /** The app address without the language: `/explore?dataset=…`. */
  readonly url: string;
  /** When it was saved (ISO time). */
  readonly savedAt: string;
}

/** What {@link SavedViewsService.save} did. */
export type SaveResult = 'saved' | 'already' | 'full' | 'refused';

/** Where the views live: the browser's `localStorage`, or null where there is none or it is blocked. */
export const SAVED_VIEWS_STORAGE = new InjectionToken<Storage | null>('SAVED_VIEWS_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return inject(DOCUMENT).defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

/**
 * The page an address opens, when it is one a view can be saved of; null for anything else (another page, another
 * site, a script). An address must start with one slash and a saved page's path, so a shared link cannot send the
 * reader elsewhere.
 */
export function savedViewPage(url: string): SavedViewPage | null {
  const match = /^\/([a-z-]+)(?:[?#]|$)/.exec(url);
  const page = match?.[1];
  return page && (SAVED_VIEW_PAGES as readonly string[]).includes(page)
    ? (page as SavedViewPage)
    : null;
}

/** A name as kept: spaces squeezed, trimmed, at most {@link SAVED_VIEW_NAME_MAX} characters; empty stays empty. */
export function cleanViewName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, SAVED_VIEW_NAME_MAX);
}

/** The views in stored JSON; anything wrong gives fewer views, never an error. */
export function parseSavedViews(json: string | null): SavedView[] {
  if (!json) {
    return [];
  }
  try {
    const data: unknown = JSON.parse(json);
    if (!data || typeof data !== 'object') {
      return [];
    }
    const { version, views } = data as { version?: unknown; views?: unknown };
    if (version !== SAVED_VIEWS_VERSION || !Array.isArray(views)) {
      return [];
    }
    const ids = new Set<string>();
    const result: SavedView[] = [];
    for (const v of views as unknown[]) {
      const { id, name, url, savedAt } = (v ?? {}) as Record<string, unknown>;
      if (
        typeof id === 'string' &&
        id &&
        !ids.has(id) &&
        typeof name === 'string' &&
        cleanViewName(name) &&
        typeof url === 'string' &&
        savedViewPage(url) &&
        typeof savedAt === 'string'
      ) {
        ids.add(id);
        result.push({ id, name: cleanViewName(name), url, savedAt });
      }
    }
    return result.slice(0, SAVED_VIEWS_LIMIT);
  } catch {
    return [];
  }
}

/** A set of views as one link's `views` parameter: base64url of `[[name, url], …]` in UTF-8. */
export function encodeViews(views: readonly Pick<SavedView, 'name' | 'url'>[]): string {
  const json = JSON.stringify(views.map((v) => [v.name, v.url]));
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The views a link's `views` parameter holds; anything unreadable, unnamed or not a saved page is left out. */
export function decodeViews(param: string | null | undefined): { name: string; url: string }[] {
  if (!param || param.length > 20_000) {
    return [];
  }
  try {
    const binary = atob(param.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(data)) {
      return [];
    }
    const result: { name: string; url: string }[] = [];
    for (const item of data as unknown[]) {
      if (!Array.isArray(item)) {
        continue;
      }
      const [name, url] = item as unknown[];
      if (typeof name === 'string' && typeof url === 'string' && savedViewPage(url)) {
        const clean = cleanViewName(name);
        if (clean) {
          result.push({ name: clean, url });
        }
      }
    }
    return result.slice(0, SAVED_VIEWS_LIMIT);
  } catch {
    return [];
  }
}

let counter = 0;
function newId(now: Date): string {
  counter = (counter + 1) % 1_000_000;
  return `${now.getTime().toString(36)}-${counter.toString(36)}`;
}

/**
 * The reader's saved views: an Explore, Analytics or Find places address under a name, kept in the browser's
 * `localStorage` only, at most {@link SAVED_VIEWS_LIMIT}, in the reader's order. A blocked or full storage is ignored
 * (the views then last until the page is closed); a `storage` event from another tab reloads the list.
 */
@Injectable({ providedIn: 'root' })
export class SavedViewsService {
  private readonly storage = inject(SAVED_VIEWS_STORAGE);
  private readonly list = signal<readonly SavedView[]>(this.read());

  /** The saved views in order. */
  readonly views = this.list.asReadonly();

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    if (win) {
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === SAVED_VIEWS_KEY) {
          this.list.set(this.read());
        }
      };
      win.addEventListener('storage', onStorage);
      inject(DestroyRef).onDestroy(() => win.removeEventListener('storage', onStorage));
    }
  }

  /** The saved view of this address, if any. */
  find(url: string): SavedView | undefined {
    return this.list().find((v) => v.url === url);
  }

  /**
   * Saves an address under a name at the end; the same address again only renames it ('already'). 'full' at the cap,
   * 'refused' for an empty name or an address of another page.
   */
  save(name: string, url: string, now: Date = new Date()): SaveResult {
    const clean = cleanViewName(name);
    if (!clean || !savedViewPage(url)) {
      return 'refused';
    }
    const same = this.find(url);
    if (same) {
      this.rename(same.id, clean);
      return 'already';
    }
    if (this.list().length >= SAVED_VIEWS_LIMIT) {
      return 'full';
    }
    this.set([...this.list(), { id: newId(now), name: clean, url, savedAt: now.toISOString() }]);
    return 'saved';
  }

  /** Adds views from a shared link, skipping addresses already saved; returns how many were added. */
  addMany(views: readonly { name: string; url: string }[], now: Date = new Date()): number {
    let added = 0;
    for (const v of views) {
      if (!this.find(v.url) && this.save(v.name, v.url, now) === 'saved') {
        added++;
      }
    }
    return added;
  }

  rename(id: string, name: string): void {
    const clean = cleanViewName(name);
    if (clean && this.list().some((v) => v.id === id)) {
      this.set(this.list().map((v) => (v.id === id ? { ...v, name: clean } : v)));
    }
  }

  remove(id: string): void {
    if (this.list().some((v) => v.id === id)) {
      this.set(this.list().filter((v) => v.id !== id));
    }
  }

  /** Moves a view one place up (-1) or down (+1). */
  move(id: string, delta: -1 | 1): void {
    const from = this.list().findIndex((v) => v.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= this.list().length) {
      return;
    }
    const next = [...this.list()];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    this.set(next);
  }

  private set(next: readonly SavedView[]): void {
    this.list.set(next);
    try {
      this.storage?.setItem(
        SAVED_VIEWS_KEY,
        JSON.stringify({ version: SAVED_VIEWS_VERSION, views: next }),
      );
    } catch {
      // Private mode or a full storage: the views last until the page closes.
    }
  }

  private read(): SavedView[] {
    try {
      return parseSavedViews(this.storage?.getItem(SAVED_VIEWS_KEY) ?? null);
    } catch {
      return [];
    }
  }
}
