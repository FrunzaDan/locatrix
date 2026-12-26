import { inject, Injectable, Signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { queryChanged } from '../../shared/url/explore-url-state';
import { leavingPage } from '../../shared/url/leaving-page';

/** The query parameters the page is opened with, as the router binds them to the component's inputs. */
export interface ExploreLink {
  readonly dataset: Signal<string | undefined>;
  readonly indicator: Signal<string | undefined>;
  readonly level: Signal<string | undefined>;
  readonly period: Signal<string | undefined>;
  readonly place: Signal<string | undefined>;
  /** The category filter (`category=<id>`). */
  readonly category: Signal<string | undefined>;
  /** The drill-down tab (`tab=uat`). */
  readonly tab: Signal<string | undefined>;
  /** The value view (`shared/url/value-view-url.ts`): `values=published|change|capita|km2`, `from`, `pop`. */
  readonly values: Signal<string | undefined>;
  readonly from: Signal<string | undefined>;
  readonly pop: Signal<string | undefined>;
  /** The swipe map (`swipe/swipe-state.ts`, ADR-0080): `swipe=<period>` or `swipe=<dataset>.<indicator>`, `split`. */
  readonly swipe: Signal<string | undefined>;
  readonly split: Signal<string | undefined>;
  /** `draw=people`: places as circles sized by their people (`draw/`, ADR-0134). */
  readonly draw: Signal<string | undefined>;
}

/**
 * The page's URL state (`shared/url/explore-url-state.ts`): the opening link and the writes back to it. The component
 * connects its inputs once, in its constructor, before any other part of the page reads them.
 */
@Injectable()
export class ExploreQuery {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private inputs: ExploreLink | null = null;

  /** Whether the visitor is on the way to another page: nothing is written then. */
  readonly leaving = leavingPage();

  /**
   * The query values this page last navigated to. The router echoes each write back through the inputs a little
   * later, so a quick second change (N then P on the map, the player's frames) could otherwise be undone by the echo
   * of the first.
   */
  private readonly written = new Map<string, string | null>();

  connect(inputs: ExploreLink): void {
    this.inputs = inputs;
  }

  /** The link's parameters. */
  get link(): ExploreLink {
    if (!this.inputs) {
      throw new Error('ExploreQuery is read before the page connected its inputs');
    }
    return this.inputs;
  }

  /** Whether a link value that changed from `before` to `now` came from outside, not as the echo of this page's write. */
  fromOutside(
    key: string,
    before: string | null | undefined,
    now: string | null | undefined,
  ): boolean {
    return (before ?? null) !== (now ?? null) && this.written.get(key) !== (now ?? null);
  }

  /**
   * Puts the view in the query in place (replaceUrl; other parameters are kept), so "Copy link" and the address bar
   * reopen it without a notice. Called only once the data has loaded, so a link is never cut short while loading.
   */
  write(params: Readonly<Record<string, string | null>>): void {
    // Also when the address already says so (Back brought it): else a later Forward to a value written long ago would
    // be taken for the echo of that write.
    for (const [key, value] of Object.entries(params)) {
      this.written.set(key, value ?? null);
    }
    if (!queryChanged((key) => this.route.snapshot.queryParamMap.get(key), params)) {
      return;
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
