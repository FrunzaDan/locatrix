import { computed, DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { SAVED_VIEWS_STORAGE } from '../../../core/stores/saved-views.service';
import {
  STORY_CAPTION_MAX,
  STORY_VIEWS_MAX,
  storyQuery,
  StoryQuery,
  StoryView,
} from './story-code';

/** The browser storage key; the stored JSON is `{ version, views }`. */
export const STORY_DRAFT_KEY = 'locatrix.storyDraft';
const STORY_DRAFT_VERSION = 1;

/** A view of the draft; its id only tells rows apart. */
export interface DraftView extends StoryView {
  readonly id: number;
}

/**
 * The story the reader is making (ADR-0112), kept in this browser only, as the saved views are; a blocked or full
 * storage is ignored (the draft then lasts until the page closes). A story opened from a link never touches it.
 */
@Injectable({ providedIn: 'root' })
export class StoryDraft {
  private readonly storage = inject(SAVED_VIEWS_STORAGE);
  private nextId = 0;
  private readonly list = signal<readonly DraftView[]>(this.read());

  readonly views = this.list.asReadonly();
  readonly full = computed(() => this.list().length >= STORY_VIEWS_MAX);

  constructor() {
    const win = inject(DOCUMENT).defaultView;
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STORY_DRAFT_KEY) {
        this.list.set(this.read());
      }
    };
    win?.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => win?.removeEventListener('storage', onStorage));
  }

  /** Adds a view at the end, from the page's query; null at the limit. */
  add(params: Readonly<Record<string, unknown>>): DraftView | null {
    if (this.full()) {
      return null;
    }
    const view = this.view(storyQuery(params), '');
    this.set([...this.list(), view]);
    return view;
  }

  /** Keeps the caption as typed, up to the limit; it is cleaned when the link is made. */
  setCaption(id: number, caption: string): void {
    this.set(
      this.list().map((v) =>
        v.id === id ? { ...v, caption: caption.slice(0, STORY_CAPTION_MAX) } : v,
      ),
    );
  }

  /** Moves a view one place up (-1) or down (+1). */
  move(id: number, delta: -1 | 1): void {
    const from = this.list().findIndex((v) => v.id === id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= this.list().length) {
      return;
    }
    const next = [...this.list()];
    const [view] = next.splice(from, 1);
    next.splice(to, 0, view);
    this.set(next);
  }

  remove(id: number): void {
    this.set(this.list().filter((v) => v.id !== id));
  }

  private view(query: StoryQuery, caption: string): DraftView {
    return { id: this.nextId++, query, caption };
  }

  private set(next: readonly DraftView[]): void {
    this.list.set(next);
    try {
      this.storage?.setItem(
        STORY_DRAFT_KEY,
        JSON.stringify({
          version: STORY_DRAFT_VERSION,
          views: next.map(({ query, caption }) => ({ query, caption })),
        }),
      );
    } catch {
      // Private mode or a full storage: the draft lasts until the page closes.
    }
  }

  /** The stored draft; anything wrong gives fewer views, never an error. */
  private read(): DraftView[] {
    try {
      const data = JSON.parse(this.storage?.getItem(STORY_DRAFT_KEY) ?? 'null') as {
        version?: unknown;
        views?: unknown;
      } | null;
      if (data?.version !== STORY_DRAFT_VERSION || !Array.isArray(data.views)) {
        return [];
      }
      return (data.views as unknown[]).slice(0, STORY_VIEWS_MAX).flatMap((v) => {
        const { query, caption } = (v ?? {}) as Record<string, unknown>;
        return query && typeof query === 'object' && typeof caption === 'string'
          ? [
              this.view(
                storyQuery(query as Record<string, unknown>),
                caption.slice(0, STORY_CAPTION_MAX),
              ),
            ]
          : [];
      });
    } catch {
      return [];
    }
  }
}
