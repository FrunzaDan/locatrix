import { endJump, Jump, jump, READER_MOVES } from '../../shared/ui/jump';
import { scrollTopOf } from '../../shared/ui/tab-bar/tab-start';

/** How long a revealed section is kept at the top while what is above it still loads (seconds, on a slow line). */
export const HOLD_MS = 10_000;

/**
 * Scrolls `element` to the top of the page (under the sticky bars: its `scroll-margin-top`) and keeps it there for `ms` while content above it settles (a section
 * above that loads late pushed it out of view, e.g. the twins under the representation, 2026-12-10). Each layout change
 * of the page re-aligns it at once; the reader scrolling, typing or tapping ends the hold. Returns a stop function.
 */
export function holdInView(
  element: HTMLElement,
  smooth: boolean,
  ms = HOLD_MS,
  Observer: typeof ResizeObserver | undefined = globalThis.ResizeObserver,
): () => void {
  endJump();
  element.scrollIntoView?.({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  const doc = element.ownerDocument;
  if (!Observer) {
    return () => undefined;
  }
  let top = element.getBoundingClientRect().top;
  let jumped: Jump | undefined;
  const observer = new Observer(() => {
    const now = element.getBoundingClientRect().top;
    // A shift of the section (not the smooth scroll still moving towards it) puts it back at the top.
    if (Math.abs(now - top) > 4 && Math.abs(now - scrollTopOf(element)) > 4) {
      jumped = jump(doc, () => element.scrollIntoView?.({ behavior: 'auto', block: 'start' }));
    }
    top = element.getBoundingClientRect().top;
  });
  observer.observe(doc.body);
  const stop = () => {
    observer.disconnect();
    jumped?.cancel();
    clearTimeout(timer);
    READER_MOVES.forEach((type) => doc.removeEventListener(type, stop, true));
  };
  const timer = setTimeout(stop, ms);
  READER_MOVES.forEach((type) =>
    doc.addEventListener(type, stop, { capture: true, passive: true }),
  );
  return stop;
}
