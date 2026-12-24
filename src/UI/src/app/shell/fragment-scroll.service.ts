import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { NavigationStart, Router, Scroll } from '@angular/router';
import { endJump, Jump, jump, READER_MOVES } from '../shared/ui/jump';
import { SCROLL_TOP } from '../shared/ui/tab-bar/tab-start';
import { PageScrollService } from './page-scroll.service';

/** How long a page may take to render the element a link points at (pages render after their data loads). */
export const FRAGMENT_WAIT_MS = 5000;

/** How long the arrival highlight stays. */
export const FLASH_MS = 1800;

/** How long after the page last grew the target is still held in place (data above it can arrive seconds later). */
export const SETTLE_MS = 10_000;

/** The class that highlights the element a link arrived at (styled in the shell). */
export const FLASH_CLASS = 'lx-target-flash';

/**
 * Resolves with the element with this id as soon as it exists (checked now, then on every DOM change), or with
 * `null` after `timeoutMs`. `cancel()` stops waiting (a newer navigation took over).
 */
export function whenElement(
  doc: Document,
  id: string,
  timeoutMs: number,
): { promise: Promise<HTMLElement | null>; cancel: () => void } {
  let finish: (el: HTMLElement | null) => void = () => undefined;
  let cleanup = () => undefined as void;
  const promise = new Promise<HTMLElement | null>((resolve) => {
    const found = doc.getElementById(id);
    if (found) {
      resolve(found);
      return;
    }
    const observer = new MutationObserver(() => {
      const el = doc.getElementById(id);
      if (el) {
        finish(el);
      }
    });
    const timer = setTimeout(() => finish(null), timeoutMs);
    cleanup = () => {
      observer.disconnect();
      clearTimeout(timer);
    };
    finish = (el) => {
      cleanup();
      resolve(el);
    };
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true });
  });
  return { promise, cancel: () => finish(null) };
}

/**
 * Scrolls to, focuses and briefly highlights the element a link's `#fragment` names, on every page: after a
 * navigation that ends with a fragment it waits for the element to exist, then reveals it and holds it in place while
 * the page still grows. Smooth unless the reader prefers reduced motion. Not after a Back or Forward that returned the
 * reader to where they were (`PageScrollService.returnedBy`).
 *
 * It starts on the router's `Scroll` event, not `NavigationEnd`: `PageScrollService` scrolls a new page to its top on
 * `Scroll`, a frame later, which would undo a reveal that came first.
 */
@Injectable({ providedIn: 'root' })
export class FragmentScrollService {
  private readonly doc = inject(DOCUMENT);
  private cancelPending: (() => void) | undefined;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  private flashed: HTMLElement | undefined;
  private release: (() => void) | undefined;

  constructor() {
    const router = inject(Router);
    // Created first, so it has handled the same `Scroll` event before this service sees it.
    const pageScroll = inject(PageScrollService);
    const sub = router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.stop();
      } else if (event instanceof Scroll) {
        this.stop();
        if (event.anchor && !pageScroll.returnedBy(event)) {
          void this.scrollTo(event.anchor);
        }
      }
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.stop();
      clearTimeout(this.flashTimer);
    });
  }

  /** Stops waiting for a target and holding one. */
  private stop(): void {
    this.cancelPending?.();
    this.cancelPending = undefined;
    this.release?.();
  }

  /** Waits for `#id`, then reveals it. Resolves with whether it was found. */
  async scrollTo(id: string): Promise<boolean> {
    const wait = whenElement(this.doc, id, FRAGMENT_WAIT_MS);
    this.cancelPending = wait.cancel;
    const el = await wait.promise;
    if (!el) {
      return false;
    }
    this.reveal(el);
    return true;
  }

  private reveal(el: HTMLElement): void {
    el.style.scrollMarginTop = SCROLL_TOP;
    if (!el.hasAttribute('tabindex') && !el.matches('a[href], button, input, select, textarea')) {
      el.setAttribute('tabindex', '-1');
    }
    el.focus({ preventScroll: true });
    const reduced = this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // The page opened at its top a moment ago; from here on it goes to the target.
    endJump();
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    // Put back at once: another smooth scroll would again be overtaken by a page that keeps growing.
    this.hold(() => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
    this.flashed?.classList.remove(FLASH_CLASS);
    clearTimeout(this.flashTimer);
    // Restart the animation when the same element is flashed twice in a row.
    void el.offsetWidth;
    el.classList.add(FLASH_CLASS);
    this.flashed = el;
    this.flashTimer = setTimeout(() => el.classList.remove(FLASH_CLASS), FLASH_MS);
  }

  /** Scrolls again whenever the page changes height, until it has settled for a while or the reader moves it. */
  private hold(scroll: () => void): void {
    this.release?.();
    if (typeof ResizeObserver === 'undefined') {
      return;
    }
    let height = this.doc.body.offsetHeight;
    let jumped: Jump | undefined;
    const observer = new ResizeObserver(() => {
      if (this.doc.body.offsetHeight !== height) {
        height = this.doc.body.offsetHeight;
        clearTimeout(timer);
        timer = setTimeout(release, SETTLE_MS);
        jumped = jump(this.doc, scroll);
      }
    });
    const release = () => {
      observer.disconnect();
      jumped?.cancel();
      clearTimeout(timer);
      READER_MOVES.forEach((type) => this.doc.removeEventListener(type, release, true));
      this.release = undefined;
    };
    let timer = setTimeout(release, SETTLE_MS);
    READER_MOVES.forEach((type) =>
      this.doc.addEventListener(type, release, { capture: true, passive: true }),
    );
    observer.observe(this.doc.body);
    this.release = release;
  }
}
