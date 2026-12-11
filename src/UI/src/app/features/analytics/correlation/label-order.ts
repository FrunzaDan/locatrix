/** A dot as the label order sees it: its id and its values on each drawn axis (`z` on the 3D chart only). */
export interface LabelCandidate {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z?: number;
}

/**
 * The order in which the correlation charts try to write place names: first the places the reading names (far from the
 * trend, the one that moves r most), then the highest and lowest place on each axis, then the rest, most set apart from
 * the middle of the cloud first (distance of the places' rank fractions from the median, so a log axis or one extreme
 * value does not decide it). The chart writes a name only where it has room, in this order.
 *
 * Sensitive data (ADR-0048) is never set against each other by name: only the places the reading names, as before.
 */
export function labelOrder(
  points: readonly LabelCandidate[],
  first: readonly string[],
  sensitive: boolean,
): readonly string[] {
  const known = new Set(points.map((p) => p.id));
  const order: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id);
      order.push(id);
    }
  };
  first.forEach(add);
  if (sensitive || points.length === 0) {
    return order;
  }
  const axes: ((p: LabelCandidate) => number | undefined)[] = [(p) => p.x, (p) => p.y, (p) => p.z];
  const ranks = axes.map((value) => rankFractions(points, value));
  for (const r of ranks) {
    if (!r) {
      continue;
    }
    const byRank = [...r.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    add(byRank[0][0]);
    add(byRank[byRank.length - 1][0]);
  }
  const apart = (id: string) =>
    Math.hypot(...ranks.flatMap((r) => (r && r.has(id) ? [r.get(id)! - 0.5] : [])));
  [...points]
    .map((p) => p.id)
    .filter((id) => !seen.has(id))
    .sort((a, b) => apart(b) - apart(a) || a.localeCompare(b))
    .forEach(add);
  return order;
}

/** Each place's rank on one axis as a fraction from 0 (lowest) to 1 (highest), ties sharing their mean rank. */
function rankFractions(
  points: readonly LabelCandidate[],
  value: (p: LabelCandidate) => number | undefined,
): Map<string, number> | null {
  const valued = points.flatMap((p) => {
    const v = value(p);
    return v === undefined || !Number.isFinite(v) ? [] : [{ id: p.id, v }];
  });
  if (valued.length === 0) {
    return null;
  }
  valued.sort((a, b) => a.v - b.v);
  const span = Math.max(valued.length - 1, 1);
  const out = new Map<string, number>();
  for (let i = 0; i < valued.length;) {
    let j = i;
    while (j + 1 < valued.length && valued[j + 1].v === valued[i].v) {
      j++;
    }
    const rank = (i + j) / 2 / span;
    for (let k = i; k <= j; k++) {
      out.set(valued[k].id, rank);
    }
    i = j + 1;
  }
  return out;
}
