import { DestroyRef, Injectable, Signal, computed, inject, signal } from '@angular/core';

/** One tab of the page shown now, as the search palette offers it (UX wave 3, ADR-0079). */
export interface PageTab {
  readonly id: string;
  readonly label: string;
  /** Router commands and query (the shape of `shared/url`'s `AppLink`). */
  readonly link: {
    readonly commands: readonly string[];
    readonly queryParams?: Readonly<Record<string, string | null>>;
    readonly fragment?: string;
  };
}

/**
 * The tabs of the page shown now, for the search palette's "On this page" group (UX wave 3, ADR-0079). A page with
 * tabs calls {@link PageTabsService.provide} from its constructor with a signal of its tabs; they are dropped when the
 * page is destroyed. Only the most recent provider counts.
 */
@Injectable({ providedIn: 'root' })
export class PageTabsService {
  private readonly source = signal<Signal<readonly PageTab[]> | null>(null);

  /** The current page's tabs; empty when the page has none. */
  readonly tabs = computed<readonly PageTab[]>(() => this.source()?.() ?? []);

  /** Offers a page's tabs until the calling component is destroyed. Call in an injection context. */
  provide(tabs: Signal<readonly PageTab[]>): void {
    this.source.set(tabs);
    inject(DestroyRef).onDestroy(() => {
      if (this.source() === tabs) {
        this.source.set(null);
      }
    });
  }
}
