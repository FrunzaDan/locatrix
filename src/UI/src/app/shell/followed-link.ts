/**
 * Whether a click inside a menu or a dialog followed a link here: on a link (Enter on it is a click too), and not one that
 * opens in a new tab or window, which leaves this page as it is.
 */
export function followsLink(event: MouseEvent): boolean {
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  const target = link?.getAttribute('target');
  return (
    !!link &&
    (!target || target === '_self') &&
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
