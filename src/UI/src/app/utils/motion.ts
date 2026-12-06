/**
 * Motion helpers for the few animations CSS cannot start by itself (UX wave 2). Quiet and optional: nothing moves
 * under `prefers-reduced-motion: reduce`, and motion never carries meaning (the content is the same without it).
 */

/** Milliseconds a re-sorted or re-paged table takes to settle (`--lx-motion-medium`). */
export const SETTLE_MS = 240;

/** Whether the reader's system asks for reduced motion (false where there is no `matchMedia`). */
export function reducedMotion(
  win: Pick<Window, 'matchMedia'> | undefined = globalThis.window,
): boolean {
  return (
    typeof win?.matchMedia === 'function' &&
    win.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Lets content that changed in place (a table's rows after a sort or a page change) settle: it dims a little and comes
 * back, so the eye sees that the rows changed. Returns whether it animated (not under reduced motion, nor where the
 * Web Animations API is missing).
 */
export function settle(
  el: Pick<Element, 'animate'> | null | undefined,
  win: Pick<Window, 'matchMedia'> | undefined = globalThis.window,
): boolean {
  if (!el || typeof el.animate !== 'function' || reducedMotion(win)) {
    return false;
  }
  el.animate(
    [
      { opacity: 0.35, transform: 'translateY(3px)' },
      { opacity: 1, transform: 'none' },
    ],
    {
      duration: SETTLE_MS,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
  );
  return true;
}
