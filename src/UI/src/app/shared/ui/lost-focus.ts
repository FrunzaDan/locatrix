import { afterNextRender, Injector } from '@angular/core';

/**
 * Puts the keyboard's focus on `target` when the control the reader pressed left the page with their change: without
 * it the focus falls to the page's body and Tab starts from the top. `change` is the navigation that writes the
 * change; a focus that is still somewhere is left alone, and the page does not move.
 */
export async function focusIfLost(
  change: Promise<unknown>,
  target: () => HTMLElement | null | undefined,
  injector: Injector,
): Promise<void> {
  await change;
  afterNextRender(
    () => {
      const el = target();
      const active = el?.ownerDocument.activeElement;
      if (el && (!active || active === el.ownerDocument.body)) {
        el.focus({ preventScroll: true });
      }
    },
    { injector },
  );
}
