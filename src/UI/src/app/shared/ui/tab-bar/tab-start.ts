import { reducedMotion } from '../motion';

/** Height of the shell's sticky top bar. */
export const TOP_BAR = 56;

/** Room between the sticky bars and what the page is scrolled to. */
export const SCROLL_GAP = 16;

/**
 * Where a scroll target on a page starts, under the sticky bars: the tab bar publishes it on the page around it
 * ({@link publishScrollTop}); on a page without a tab bar the top bar alone counts. For `scroll-margin-top`.
 */
export const SCROLL_TOP = `var(--lx-scroll-top, ${TOP_BAR + SCROLL_GAP}px)`;

/** The bottom of the shell's top bar and of `bar` under it, measured because its tabs wrap to several rows. */
function barsBottom(bar: HTMLElement | null | undefined): number {
  return TOP_BAR + (bar?.offsetHeight ?? 0);
}

/**
 * The bottom of the bars stuck over a page with a tab bar: the shell's top bar and the tab bar itself. `panels` is the
 * element the tab bar's links control.
 */
export function stickyBottom(panels: HTMLElement): number {
  return barsBottom(
    panels.ownerDocument
      .querySelector(`[aria-controls="${CSS.escape(panels.id)}"]`)
      ?.closest<HTMLElement>('lx-tab-bar'),
  );
}

/**
 * Keeps `--lx-scroll-top` on the element around a tab bar (its page) at the bars' measured bottom and a gap, as the
 * tabs wrap to more or fewer rows. Returns a stop function.
 */
export function publishScrollTop(
  bar: HTMLElement,
  Observer: typeof ResizeObserver | undefined = globalThis.ResizeObserver,
): () => void {
  const page = bar.parentElement;
  if (!page) {
    return () => undefined;
  }
  const publish = () => {
    // Not while the bar is not drawn (printing): it has no height then.
    if (bar.offsetHeight > 0) {
      page.style.setProperty('--lx-scroll-top', `${barsBottom(bar) + SCROLL_GAP}px`);
    }
  };
  publish();
  const observer = Observer ? new Observer(publish) : null;
  observer?.observe(bar);
  return () => observer?.disconnect();
}

/** Where a scroll to `element` puts its top, in px: its `scroll-margin-top`. */
export function scrollTopOf(element: HTMLElement): number {
  return parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
}

/** Brings `element` back down to `top` when the reader has scrolled past it; leaves the page alone otherwise. */
export function bringStartIntoView(element: HTMLElement, top: number): void {
  const rect = element.getBoundingClientRect();
  if (rect.height > 0 && rect.top < top) {
    element.ownerDocument.defaultView?.scrollBy({
      top: rect.top - top,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  }
}
