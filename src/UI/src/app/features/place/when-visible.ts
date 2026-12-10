/** How far above the viewport still counts as seen: any page, so scrolled past = seen. */
const ABOVE_PX = 10_000_000;

/** The part of an `IntersectionObserverEntry` {@link whenVisible} reads. */
export type VisibilityEntry = Pick<IntersectionObserverEntry, 'isIntersecting'> & {
  readonly boundingClientRect?: Pick<DOMRectReadOnly, 'bottom' | 'width' | 'height'>;
};

/** The part of `IntersectionObserver` {@link whenVisible} needs, so a test can pass its own. */
export type ObserverConstructor = new (
  callback: (entries: readonly VisibilityEntry[]) => void,
  options?: IntersectionObserverInit,
) => Pick<IntersectionObserver, 'observe' | 'disconnect'>;

/**
 * Calls `load` once, when `element` comes within `rootMargin` of the viewport or is anywhere above it (a section loaded
 * on scroll, e.g. the place page's "Two sources", owner question 5 of wave 16). The default margin reaches far above
 * the viewport: an observer reports only a change between "intersecting" and "not", so a jump past a marker (End, a
 * link, a scroll that stops on a zero-height marker at the edge) must turn it "intersecting" to be seen at all. Without
 * `IntersectionObserver` (an old browser, a test page) it calls `load` at once, so nothing is ever left unloaded.
 * Returns the function that stops watching.
 */
export function whenVisible(
  element: Element,
  load: () => void,
  rootMargin = `${ABOVE_PX}px 0px 600px 0px`,
  observer: ObserverConstructor | null = (globalThis.IntersectionObserver as
    ObserverConstructor | undefined) ?? null,
): () => void {
  if (!observer) {
    load();
    return () => undefined;
  }
  let done = false;
  const watcher = new observer(
    (entries) => {
      if (!done && entries.some((e) => e.isIntersecting || passed(e))) {
        done = true;
        watcher.disconnect();
        load();
      }
    },
    { rootMargin },
  );
  watcher.observe(element);
  return () => {
    done = true;
    watcher.disconnect();
  };
}

/**
 * True when the element is wholly above the viewport: the reader has scrolled past it. An element that is not drawn
 * (in a hidden tab, `display: none`) has an empty box at 0 and has not been passed: it loads when its tab shows.
 */
function passed(entry: VisibilityEntry): boolean {
  const box = entry.boundingClientRect;
  return box !== undefined && !(box.width === 0 && box.height === 0) && box.bottom <= 0;
}
