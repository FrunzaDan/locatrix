import { computed, effect, inject, Signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { GeoEntity } from '../../../interfaces/geography';
import { VERSUS_TAB } from '../place-tabs';
import { versusTarget, VersusTarget } from './versus';

export { versusTabName } from './versus';

/**
 * The place page's side by side (UX wave 4), in its injection context: what `?vs=` names beside the page's place
 * (a former id opens the current place), and the tab opened at once when a link sets `vs` without a tab.
 */
export function pageVersus(page: {
  readonly vs: Signal<string | undefined>;
  readonly tab: Signal<string | undefined>;
  readonly entity: Signal<GeoEntity | undefined>;
}): Signal<VersusTarget> {
  const geography = inject(GeographyStore);
  openVersusTab(page.vs, page.tab);
  return computed(() =>
    versusTarget(page.vs(), page.entity(), (id) => geography.entity(geography.currentId(id))),
  );
}

/**
 * A link that sets `vs` without a tab opens the side-by-side tab at once: each time `vs` names a new place while the
 * address names no tab, the address gains `tab=versus` (replacing the entry). Choosing the Overview afterwards (which
 * has no `tab`) is left alone, since `vs` did not change.
 */
function openVersusTab(vs: Signal<string | undefined>, tab: Signal<string | undefined>): void {
  const router = inject(Router);
  let previous: string | undefined;
  effect(() => {
    const other = vs();
    if (other && other !== previous && untracked(tab) === undefined) {
      untracked(
        () =>
          void router.navigate([], {
            queryParams: { tab: VERSUS_TAB },
            queryParamsHandling: 'merge',
            preserveFragment: true,
            replaceUrl: true,
          }),
      );
    }
    previous = other;
  });
}
