/**
 * Scroll spy for a page's table of contents (UX wave, 2026-12-05): which section is "current" given the ones now
 * inside the reading band. The first in page order wins; when none is inside (a gap between sections) the previous
 * one stays, so the marker never blinks off. `null` only before any section was seen.
 */
export function activeSection(
  order: readonly string[],
  visible: ReadonlySet<string>,
  previous: string | null,
): string | null {
  const inBand = order.find((id) => visible.has(id));
  if (inBand) {
    return inBand;
  }
  return previous !== null && order.includes(previous) ? previous : null;
}
