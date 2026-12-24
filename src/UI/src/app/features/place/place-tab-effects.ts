import {
  afterNextRender,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  Signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { bringStartIntoView, stickyBottom } from '../../shared/ui/tab-bar/tab-start';
import { swipeBetweenTabs } from '../../shared/ui/tab-bar/tab-swipe';
import { DATA_TAB, FragmentTarget, PlaceTab, tabQuery, targetOfFragment } from './place-tabs';

/** The place page's effects around its tabs (2026-12-09); each runs in the page's injection context. */

/** The address's fragment and where it leads on the page ({@link targetOfFragment}), as its `sections` load. */
export function fragmentTarget(sections: Signal<Parameters<typeof targetOfFragment>[1]>): {
  readonly fragment: Signal<string | null | undefined>;
  readonly target: Signal<FragmentTarget | null>;
} {
  const fragment = toSignal(inject(ActivatedRoute).fragment);
  return { fragment, target: computed(() => targetOfFragment(fragment(), sections())) };
}

/**
 * A link that names what to show and no tab (a figure, ADR-0118; an address from before the tabs,
 * `#place-category-economy`) opens the tab that holds it, once the page has its tabs (`ready`); the address then names
 * the tab and the element, so the shell still scrolls to it.
 */
export function openTabOfFragment(
  tab: Signal<string | undefined>,
  target: Signal<FragmentTarget | null>,
  ready: Signal<boolean>,
): void {
  const router = inject(Router);
  effect(() => {
    const wanted = target();
    if (wanted && tab() === undefined && ready()) {
      untracked(
        () =>
          void router.navigate([], {
            queryParams: { tab: tabQuery(wanted.tab) },
            queryParamsHandling: 'merge',
            fragment: wanted.fragment,
            replaceUrl: true,
          }),
      );
    }
  });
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
          if (panels && !untracked(page.fragment)) {
            bringStartIntoView(panels, stickyBottom(panels));
          }
        },
        { injector },
      );
    }
    previous = active;
  });
}

/**
 * Whether a tab's panel is built: the tab shown and every one shown before (kept, so going back is at once). Hidden
 * category panels held about 70,000 elements on a municipality's page (2026-12-10): building them all with the Overview
 * delayed the page and its map by seconds. Printing builds nothing more: the page prints the tab that is open.
 */
export function builtTabs(active: Signal<string>): (tab: string) => boolean {
  const shown = linkedSignal<string, ReadonlySet<string>>({
    source: active,
    computation: (tab, previous) => new Set([...(previous?.value ?? []), tab]),
  });
  return (tab) => shown().has(tab);
}

/**
 * The credits a printed tab needs and does not show itself (none for the others): a category's section names its own
 * sources and the Data tab lists them all.
 */
export function printedSources<T>(
  active: Signal<string>,
  sections: Signal<readonly { readonly id: string }[]>,
  all: Signal<readonly T[]>,
): Signal<readonly T[]> {
  return computed(() =>
    active() === DATA_TAB || sections().some((s) => s.id === active()) ? [] : all(),
  );
}
