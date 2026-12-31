import { DOCUMENT, ViewportScroller } from '@angular/common';
import { DestroyRef, inject, Injectable, untracked } from '@angular/core';
import {
  Event,
  NavigationEnd,
  NavigationSkipped,
  NavigationStart,
  Router,
  Scroll,
} from '@angular/router';
import { Jump, jump, READER_MOVES } from '../shared/ui/jump';

/** `info` of a navigation that opens a page afresh (the sidebar, the search palette, the "g" keys), whatever is shown. */
export const OPENS_PAGE = { opensPage: true } as const;

/** How long a page the reader came back to may take to grow as tall as it was when they left it. */
export const RESTORE_WAIT_MS = 5000;
/** How many left positions are kept: more than the entries most browsers keep in a tab's history (50). */
export const LEFT_KEPT = 100;
/** The wait is counted in steps, so time in which a busy page could not draw anything does not use it up. */
const RESTORE_STEP_MS = 250;

type Position = readonly [x: number, y: number];
const TOP: Position = [0, 0];

/** The path of a router URL, without its query and fragment. */
export function pathOf(url: string): string {
  return url.split(/[?#]/, 1)[0];
}

/**
 * Where the page is scrolled to after a navigation: a link to another page starts at its top; Back or Forward, to
 * another page or inside the one shown (a tab, a jump to a section), returns to where the reader was; a change of the
 * query or fragment only (a filter, a tab, a selected place, a period: every page keeps its state in the address)
 * leaves the reader where they are. The router's
 * own `scrollPositionRestoration` cannot do this: `'top'` threw the reader back to the top on each query change, and
 * `'enabled'` scrolls once, before the page has loaded what makes it tall. Links that open a page afresh carry
 * {@link OPENS_PAGE}.
 *
 * It acts on the router's `Scroll` event (the page is drawn by then), before `FragmentScrollService` reveals a target.
 */
@Injectable({ providedIn: 'root' })
export class PageScrollService {
  private readonly router = inject(Router);
  private readonly scroller = inject(ViewportScroller);
  private readonly doc = inject(DOCUMENT);
  /** The path shown; null until the first navigation ends. */
  private path = this.router.navigated ? pathOf(this.router.url) : null;
  /**
   * The last ended navigation that opened a page, with where that page is to be read from, until its `Scroll` event.
   * Only the last one: the event comes a moment later, and one of a page already left must not move the page shown.
   * `within`: Back or Forward inside the page shown, which is not taken to its top first. `first`: the site just opened.
   */
  private opening:
    | {
        readonly by: object;
        readonly position: Position;
        readonly returns: boolean;
        readonly within: boolean;
        readonly first?: boolean;
      }
    | undefined;
  /** The last navigation that returned the reader to where they were: its address's `#fragment` is not revealed. */
  private returned: object | undefined;

  /**
   * Where the reader was at the end of each navigation (by its id, which the browser's history keeps), the page left
   * last at the end: the {@link LEFT_KEPT} most recent. The position of a replaced entry is dropped at once, so a page
   * that rewrites its own address many times pushes out none that Back can still reach.
   */
  private readonly left = new Map<number, Position>();
  private lastId = 0;
  /** The id in the history entry the browser is at: Back and Forward move there before their navigation ends. */
  private entryId: number | undefined;
  /** Where the page a running Back or Forward opens was left. */
  private returnTo: Position | undefined;
  /** The position being restored, and what stops it. */
  private restoring: { readonly position: Position; readonly stop: () => void } | undefined;

  /** The last jump: a smooth scroll it cut short may still move the page for a frame. */
  private jumped: Jump | undefined;

  constructor() {
    this.scroller.setHistoryScrollRestoration('manual');
    const sub = this.router.events.subscribe((event) => this.follow(event));
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.restoring?.stop();
      this.jumped?.cancel();
    });
  }

  private jumpTo(position: Position): void {
    this.jumped = jump(
      this.doc,
      () => this.scroller.scrollToPosition([...position], { behavior: 'instant' }),
      () => this.scroller.getScrollPosition()[1],
    );
  }

  private follow(event: Event): void {
    if (event instanceof NavigationStart) {
      this.keepLeft(this.restoring?.position ?? this.scroller.getScrollPosition());
      this.jumped?.cancel();
      const from =
        event.navigationTrigger === 'popstate' ? event.restoredState?.navigationId : undefined;
      this.returnTo = from === undefined ? undefined : this.left.get(from);
      if (event.navigationTrigger !== 'imperative') {
        this.entryId = from;
      }
    } else if (event instanceof NavigationEnd) {
      this.lastId = event.id;
      this.dropReplaced(event.id);
      const path = pathOf(event.urlAfterRedirects);
      const within = path === this.path && !this.opensPage();
      if (!within || this.returnTo) {
        this.restoring?.stop();
        this.opening = {
          by: event,
          position: this.returnTo ?? TOP,
          returns: this.returnTo !== undefined,
          within,
          first: this.path === null,
        };
      }
      this.path = path;
    } else if (event instanceof NavigationSkipped) {
      if (this.opensPage()) {
        this.opening = { by: event, position: TOP, returns: false, within: false };
      }
    } else if (event instanceof Scroll) {
      if (this.opening?.by === event.routerEvent) {
        const { position, returns, within, first } = this.opening;
        this.opening = undefined;
        this.restoring?.stop();
        if (first) {
          // Nothing glides yet, so there is no landing to check: a scroll in the next frames is not to be undone.
          this.scroller.scrollToPosition([...TOP], { behavior: 'instant' });
        } else if (!within) {
          this.jumpTo(TOP);
        }
        this.returned = returns ? event.routerEvent : undefined;
        if (within || position[1] > 0) {
          this.restore(position);
        }
      }
    }
  }

  /** Keeps where the page shown is left, and lets go of the oldest positions. */
  private keepLeft(position: Position): void {
    // Set anew, so that the map stays in the order the pages were left.
    this.left.delete(this.lastId);
    this.left.set(this.lastId, position);
    for (const oldest of this.left.keys()) {
      if (this.left.size <= LEFT_KEPT) {
        break;
      }
      this.left.delete(oldest);
    }
  }

  /** The router wrote `id` over the history entry's own (`replaceUrl`, Back, Forward): nothing leads to that one again. */
  private dropReplaced(id: number): void {
    const navigation = untracked(this.router.currentNavigation);
    const replaced =
      navigation && (navigation.extras.replaceUrl || navigation.trigger !== 'imperative');
    if (replaced && this.entryId !== undefined) {
      this.left.delete(this.entryId);
    }
    this.entryId = id;
  }

  /**
   * Whether this `Scroll` event's navigation took the reader back to where they were: `FragmentScrollService` then
   * leaves the page alone, or the element an address names would win over the place it was left at.
   */
  returnedBy(event: Scroll): boolean {
    return this.returned === event.routerEvent;
  }

  private opensPage(): boolean {
    return untracked(this.router.currentNavigation)?.extras.info === OPENS_PAGE;
  }

  /**
   * Scrolls to `position` as soon as the page is tall enough, and again whenever its height changes (its data arrives
   * above and below), until it has had {@link RESTORE_WAIT_MS} or the reader moves it. A page that never gets as tall
   * stays at its top.
   */
  private restore(position: Position): void {
    const win = this.doc.defaultView;
    if (!win) {
      return;
    }
    const root = this.doc.documentElement;
    let height = -1;
    let at = 0;
    const place = () => {
      if (root.scrollHeight === height) {
        return;
      }
      height = root.scrollHeight;
      if (height - win.innerHeight >= position[1]) {
        this.jumpTo(position);
      }
      at = this.scroller.getScrollPosition()[1];
    };
    // A scroll nobody here asked for on a page of the same height: the reader's (the scroll bar sends nothing else).
    const onScroll = () => {
      const moved = Math.abs(this.scroller.getScrollPosition()[1] - at) > 2;
      if (moved && !this.jumped?.settling() && root.scrollHeight === height) {
        stop();
      }
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    const stop = () => {
      observer?.disconnect();
      clearInterval(timer);
      win.removeEventListener('scroll', onScroll);
      READER_MOVES.forEach((type) => this.doc.removeEventListener(type, stop, true));
      this.restoring = undefined;
    };
    let waited = 0;
    const timer = setInterval(() => {
      waited += RESTORE_STEP_MS;
      if (waited >= RESTORE_WAIT_MS) {
        stop();
      }
    }, RESTORE_STEP_MS);
    this.restoring = { position, stop };
    READER_MOVES.forEach((type) =>
      this.doc.addEventListener(type, stop, { capture: true, passive: true }),
    );
    place();
    win.addEventListener('scroll', onScroll, { passive: true });
    observer?.observe(this.doc.body);
  }
}
