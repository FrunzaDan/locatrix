import { afterNextRender, Injector } from '@angular/core';

/**
 * Gives the keyboard focus to `target` once the page has been drawn again: a button that removes or moves its own row
 * loses it otherwise. A heading, or anything else Tab does not reach, is made focusable for it. Without a target the
 * page's title takes it.
 */
export function focusAfterRender(
  injector: Injector,
  doc: Document,
  target: () => HTMLElement | null | undefined,
): void {
  afterNextRender(
    () => {
      const el = target() ?? doc.querySelector<HTMLElement>('main h1');
      if (el && !el.matches('a[href], button, input, [tabindex]')) {
        el.setAttribute('tabindex', '-1');
      }
      el?.focus();
    },
    { injector },
  );
}
