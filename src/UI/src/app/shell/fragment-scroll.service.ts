import { DestroyRef, DOCUMENT, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

/** How long a page may take to render the element a link points at (pages render after their data loads). */
export const FRAGMENT_WAIT_MS = 5000;

/** How long the arrival highlight stays. */
export const FLASH_MS = 1800;

/** The class that highlights the element a link arrived at (styled in the shell). */
export const FLASH_CLASS = 'lx-target-flash';

/** Room kept above the target for the sticky top bar. */
const TOP_MARGIN = '72px';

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
 * navigation that ends with a fragment it waits for the element to exist, then reveals it. Smooth unless the reader
 * prefers reduced motion.
 */
@Injectable({ providedIn: 'root' })
export class FragmentScrollService {
  private readonly doc = inject(DOCUMENT);
  private cancelPending: (() => void) | undefined;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  private flashed: HTMLElement | undefined;

  constructor() {
    const router = inject(Router);
    const sub = router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        const fragment = router.parseUrl(event.urlAfterRedirects).fragment;
        this.cancelPending?.();
        this.cancelPending = undefined;
        if (fragment) {
          void this.scrollTo(fragment);
        }
      }
    });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.cancelPending?.();
      clearTimeout(this.flashTimer);
    });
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
    el.style.scrollMarginTop = TOP_MARGIN;
    if (!el.hasAttribute('tabindex') && !el.matches('a[href], button, input, select, textarea')) {
      el.setAttribute('tabindex', '-1');
    }
    el.focus({ preventScroll: true });
    const reduced = this.doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    this.flashed?.classList.remove(FLASH_CLASS);
    clearTimeout(this.flashTimer);
    // Restart the animation when the same element is flashed twice in a row.
    void el.offsetWidth;
    el.classList.add(FLASH_CLASS);
    this.flashed = el;
    this.flashTimer = setTimeout(() => el.classList.remove(FLASH_CLASS), FLASH_MS);
  }
}
