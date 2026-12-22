/**
 * The periods two or more figures are compared at when nobody chose them (ADR-0101): the closest years they have, and of
 * those the newest. The build pairs indicators the same way (`LinkFinder.ClosestYears`). Lists are latest first; a
 * quarter or month counts as its year.
 */

const year = (period: string): number => Number(period.slice(0, 4));

/** The period of the list closest in years to another; of two equally close, the newer. Null for an empty list. */
export function closestTo(periods: readonly string[], other: string): string | null {
  let best: string | null = null;
  for (const p of periods) {
    if (best === null || apart(p, other) < apart(best, other)) {
      best = p;
    }
  }
  return best;
}

/** The two periods the fewest years apart, the newest such pair; null when either list is empty. */
export function closestPair(
  x: readonly string[],
  y: readonly string[],
): { readonly x: string; readonly y: string } | null {
  let best: { readonly x: string; readonly y: string } | null = null;
  for (const px of x) {
    const py = closestTo(y, px);
    if (
      py !== null &&
      (best === null ||
        apart(px, py) < apart(best.x, best.y) ||
        (apart(px, py) === apart(best.x, best.y) &&
          Math.max(year(px), year(py)) > Math.max(year(best.x), year(best.y))))
    ) {
      best = { x: px, y: py };
    }
  }
  return best;
}

function apart(a: string, b: string): number {
  return Math.abs(year(a) - year(b));
}
