import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';
import {
  ActivationEnd,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
} from '@angular/router';
import { reducedMotion } from '../motion';
import {
  MAX_WAIT_MS,
  nameElement,
  RouteNode,
  routePath,
  titleName,
  transitionKind,
} from './view-transition';

/** Longest a pressed link keeps its name when no navigation follows (a link something else stopped). */
const SOURCE_TTL_MS = 3000;

/** What `begin` needs of a browser `ViewTransition`. */
export type TransitionHandle = Pick<
  ViewTransition,
  'skipTransition' | 'updateCallbackDone' | 'finished'
>;

/**
 * Coordinates the names of shared-element page transitions (UX wave 5) so every name stays unique in the document:
 * - the link a reader pressed holds the name of the page it leads to until the old page has been captured (the
 *   router's first `ActivationEnd`), then lets it go;
 * - after that, one link on the new page that leads back to the page just left may take that page's title name
 *   (Back morphs the title into the card it came from); it lets go when the transition ends;
 * - elements of a page kind (the Overview map) are named only while a navigation stays on that kind of page.
 * `begin` is `withViewTransitions`' `onViewTransitionCreated`: it skips query-only changes, reduced motion and pages
 * that take longer than {@link MAX_WAIT_MS} to draw. It never blocks a navigation.
 */
@Injectable({ providedIn: 'root' })
export class ViewTransitionService {
  private readonly window = inject(DOCUMENT).defaultView ?? undefined;
  private source: HTMLElement | null = null;
  private sourceName: string | null = null;
  private readonly incomingName = signal<string | null>(null);
  private sourceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly returningName = signal<string | null>(null);
  /** The title name of the page left, published once the old page has been captured. */
  private pendingReturn: string | null = null;
  private claimant: HTMLElement | null = null;
  private readonly samePage = new Map<HTMLElement, string>();
  private samePageOn = false;
  private generation = 0;

  /** The title name of the page just left while its transition runs (a link to it may claim it), else null. */
  readonly returning = this.returningName.asReadonly();

  /** The name the pressed link held while its transition runs: the new page's element of that name morphs in. */
  readonly incoming = this.incomingName.asReadonly();

  constructor() {
    inject(Router).events.subscribe((e) => {
      if (
        e instanceof ActivationEnd ||
        e instanceof NavigationEnd ||
        e instanceof NavigationCancel ||
        e instanceof NavigationError ||
        e instanceof NavigationSkipped
      ) {
        this.oldPageCaptured();
      }
    });
  }

  /** A link was pressed: `el` takes `name` (the title name of the page it leads to) for the coming transition. */
  markSource(el: HTMLElement, name: string): void {
    this.releaseSource();
    if (this.claimant === el) {
      this.claimant = null;
    }
    nameElement(el, name);
    this.source = el;
    this.sourceName = name;
    this.sourceTimer = setTimeout(() => this.releaseSource(), SOURCE_TTL_MS);
  }

  /** `withViewTransitions`' `onViewTransitionCreated`: runs before the old page is captured. */
  begin(transition: TransitionHandle, from: RouteNode, to: RouteNode): void {
    this.reset();
    const kind = transitionKind(from, to, reducedMotion(this.window));
    if (kind === 'none') {
      transition.skipTransition();
      this.releaseSource();
      return;
    }
    const generation = ++this.generation;
    this.incomingName.set(this.sourceName);
    this.pendingReturn = titleName(routePath(from));
    if (kind === 'same-route') {
      this.samePageOn = true;
      this.samePage.forEach((name, el) => nameElement(el, name));
    }
    const timer = setTimeout(() => transition.skipTransition(), MAX_WAIT_MS);
    const drawn = (): void => clearTimeout(timer);
    transition.updateCallbackDone.then(drawn, drawn);
    const end = (): void => {
      if (generation === this.generation) {
        this.reset();
      }
    };
    transition.finished.then(end, end);
  }

  /** A link on the new page leading back to the page left takes its title name; the first one only. */
  claim(el: HTMLElement, name: string): boolean {
    if (this.returningName() !== name || this.claimant !== null || this.source === el) {
      return false;
    }
    nameElement(el, name);
    this.claimant = el;
    return true;
  }

  /** An element named while the navigation stays on its kind of page (`name` from `samePageName`). */
  registerSamePage(el: HTMLElement, name: string): void {
    this.samePage.set(el, name);
    if (this.samePageOn) {
      nameElement(el, name);
    }
  }

  /** An element leaves the page: it no longer holds or waits for a name. */
  forget(el: HTMLElement): void {
    this.samePage.delete(el);
    if (this.claimant === el) {
      this.claimant = null;
    }
    if (this.source === el) {
      this.source = null;
      this.sourceName = null;
    }
  }

  private oldPageCaptured(): void {
    this.releaseSource();
    if (this.pendingReturn !== null) {
      this.returningName.set(this.pendingReturn);
      this.pendingReturn = null;
    }
  }

  private releaseSource(): void {
    if (this.sourceTimer !== null) {
      clearTimeout(this.sourceTimer);
      this.sourceTimer = null;
    }
    if (this.source) {
      nameElement(this.source, null);
      this.source = null;
    }
    this.sourceName = null;
  }

  private reset(): void {
    this.pendingReturn = null;
    this.returningName.set(null);
    this.incomingName.set(null);
    if (this.claimant) {
      nameElement(this.claimant, null);
      this.claimant = null;
    }
    if (this.samePageOn) {
      this.samePageOn = false;
      this.samePage.forEach((_, el) => nameElement(el, null));
    }
  }
}
