import {
  afterNextRender,
  ApplicationRef,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  Signal,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { reducedMotion } from '../../shared/ui/motion';
import { swipeBetweenTabs } from '../../shared/ui/tab-bar/tab-swipe';
import { wantsPrint } from './print';
import { PlaceTab, tabOfFragment, tabQuery } from './place-tabs';

/** The place page's effects around its tabs and printing (2026-12-09); each runs in the page's injection context. */

/**
 * Calls `onPrint` as early as printing can be seen coming: Ctrl/Cmd+P, the print media query (also what a print
 * preview and `emulateMedia` raise) and `beforeprint` itself (a browser prints the page as it is when `beforeprint`
 * returns). Used to load "Two sources" for a page printed before its tab was opened.
 */
export function watchPrint(onPrint: () => void): void {
  const win = inject(DOCUMENT).defaultView;
  if (!win) {
    return;
  }
  const onKey = (e: KeyboardEvent) => {
    if (wantsPrint(e)) {
      onPrint();
    }
  };
  const media = win.matchMedia?.('print');
  win.addEventListener('beforeprint', onPrint);
  win.addEventListener('keydown', onKey);
  media?.addEventListener?.('change', onPrint);
  if (media?.matches) {
    onPrint();
  }
  inject(DestroyRef).onDestroy(() => {
    win.removeEventListener('beforeprint', onPrint);
    win.removeEventListener('keydown', onKey);
    media?.removeEventListener?.('change', onPrint);
  });
}

/**
 * A link from before the tabs (`#place-category-economy`) opens the tab that holds what it points at, once the page
 * has its tabs (`ready`); the address then names the tab and keeps the fragment, so the shell still scrolls to it.
 * Returns the address's fragment.
 */
export function openTabOfFragment(
  tab: Signal<string | undefined>,
  ready: Signal<boolean>,
): Signal<string | null | undefined> {
  const router = inject(Router);
  const fragment = toSignal(inject(ActivatedRoute).fragment);
  effect(() => {
    const wanted = tabOfFragment(fragment());
    if (wanted && tab() === undefined && ready()) {
      untracked(
        () =>
          void router.navigate([], {
            queryParams: { tab: tabQuery(wanted) },
            queryParamsHandling: 'merge',
            preserveFragment: true,
            replaceUrl: true,
          }),
      );
    }
  });
  return fragment;
}

/**
 * On a change of tab: sets the side the new panel slides in from (`direction`: -1 left, 1 right) and, when the reader
 * had scrolled past the panels' top, brings it back under the sticky bars so the new tab is read from its start (not
 * when the address names a fragment: the shell scrolls to that). A touch swipe on the panels opens the next or
 * previous tab (`swipeBetweenTabs`; a change of tab drops `twins`, as the tab bar's links do).
 */
export function followTabChanges(page: {
  readonly active: Signal<string>;
  readonly tabs: Signal<readonly PlaceTab[]>;
  readonly panels: Signal<ElementRef<HTMLElement> | undefined>;
  readonly fragment: Signal<string | null | undefined>;
  readonly direction: WritableSignal<number>;
}): void {
  const injector = inject(Injector);
  const win = inject(DOCUMENT).defaultView;
  swipeBetweenTabs({ ...page, clear: ['twins'] });
  let previous: string | null = null;
  effect(() => {
    const active = page.active();
    if (previous !== null && previous !== active) {
      const tabs = untracked(page.tabs);
      const from = tabs.findIndex((t) => t.id === previous);
      const to = tabs.findIndex((t) => t.id === active);
      page.direction.set(Math.sign(to - from));
      afterNextRender(
        () => {
          const panels = page.panels()?.nativeElement;
          // The shell's top bar (56 px) and the sticky tab bar (~50 px) cover the top of the page.
          const top = panels ? panels.getBoundingClientRect().top - 112 : 0;
          if (panels && top < 0 && !untracked(page.fragment)) {
            win?.scrollBy({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
          }
        },
        { injector },
      );
    }
    previous = active;
  });
}

/**
 * Whether a tab's panel is built: the tab shown and every one shown before (kept, so going back is at once), and all of
 * them once printing is seen coming (a printed page has every tab). Hidden category panels held about 70,000 elements
 * on a municipality's page (2026-12-10): building them all with the Overview delayed the page and its map by seconds.
 */
export function builtTabs(active: Signal<string>): (tab: string) => boolean {
  const app = inject(ApplicationRef);
  const printing = signal(false);
  let rendered = false;
  afterNextRender(() => (rendered = true));
  // `beforeprint` lays the page out when it returns: the panels are built at once, not at the next change detection.
  watchPrint(() => {
    printing.set(true);
    if (rendered) {
      app.tick();
    }
  });
  const shown = linkedSignal<string, ReadonlySet<string>>({
    source: active,
    computation: (tab, previous) => new Set([...(previous?.value ?? []), tab]),
  });
  return (tab) => printing() || shown().has(tab);
}
