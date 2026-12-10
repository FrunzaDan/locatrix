import {
  afterNextRender,
  effect,
  ElementRef,
  inject,
  Injector,
  Signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { reducedMotion } from '../../../shared/ui/motion';
import { swipeBetweenTabs } from '../../../shared/ui/tab-bar/tab-swipe';
import { DatasetTab, tabOfFragment, tabQuery } from './dataset-tabs';

/**
 * The dataset page's effects around its tabs (UX wave 3, the place page's `place-tab-effects.ts` pattern); each runs
 * in the page's injection context.
 */

/**
 * A link to a part of the page (`#indicator-<id>` from `datasetLink`, used app-wide) opens the tab that holds it,
 * once the page has its dataset (`ready`); the address then names the tab and keeps the fragment. When that tab is
 * shown, the element is scrolled to and focused (the shell's own scroll may have found it while its panel was still
 * hidden). Returns the address's fragment.
 */
export function openTabOfFragment(
  tab: Signal<string | undefined>,
  active: Signal<string>,
  ready: Signal<boolean>,
): Signal<string | null | undefined> {
  const router = inject(Router);
  const injector = inject(Injector);
  const doc = inject(DOCUMENT);
  const fragment = toSignal(inject(ActivatedRoute).fragment);
  effect(() => {
    const wanted = tabOfFragment(fragment());
    if (wanted && tab() === undefined && wanted !== active() && ready()) {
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
  let revealed: string | null = null;
  effect(() => {
    const id = fragment();
    if (!id || !ready() || tabOfFragment(id) !== active() || revealed === id) {
      return;
    }
    revealed = id;
    afterNextRender(
      () => {
        const el = doc.getElementById(id);
        if (!el) {
          return;
        }
        if (!el.hasAttribute('tabindex')) {
          el.setAttribute('tabindex', '-1');
        }
        el.style.scrollMarginTop = '120px';
        el.focus({ preventScroll: true });
        el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      },
      { injector },
    );
  });
  return fragment;
}

/**
 * On a change of tab: sets the side the new panel slides in from (`direction`: -1 left, 1 right) and, when the reader
 * had scrolled past the panels' top, brings it back under the sticky bars so the new tab is read from its start (not
 * when the address names a fragment: that is scrolled to instead). A touch swipe on the panels opens the next or
 * previous tab (`swipeBetweenTabs`).
 */
export function followTabChanges(page: {
  readonly active: Signal<string>;
  readonly tabs: Signal<readonly DatasetTab[]>;
  readonly panels: Signal<ElementRef<HTMLElement> | undefined>;
  readonly fragment: Signal<string | null | undefined>;
  readonly direction: WritableSignal<number>;
}): void {
  const injector = inject(Injector);
  const win = inject(DOCUMENT).defaultView;
  swipeBetweenTabs(page);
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
