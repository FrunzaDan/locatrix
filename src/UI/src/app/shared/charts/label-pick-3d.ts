/** A dot of the 3D chart as the name picker sees it: its id and its value on each drawn axis. */
export interface PickPoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Which axes are drawn on a log10 scale. */
export interface PickLog {
  readonly x: boolean;
  readonly y: boolean;
  readonly z: boolean;
}

/** Least distance between two written names in the box scaled to 0–1 on each axis. */
export const MIN_LABEL_DISTANCE = 0.18;

/** How many names the 3D chart writes: echarts-gl has no overlap hiding, so fewer on a narrow chart (under 600 px). */
export function maxLabels(width: number, count: number): number {
  return Math.min(count, width < 600 ? 3 : 5);
}

/**
 * The places the 3D chart names: walk `order` (best first) and take a place only when it is at least `minDistance` from
 * every place already taken, in the box scaled to 0–1 on each axis (log10 first on a log axis), up to `max`. Ids that
 * are not drawn are skipped. Nothing outside `order` is ever added (sensitive data keeps only the reading's places).
 */
export function pickLabels(
  points: readonly PickPoint[],
  order: readonly string[],
  log: PickLog,
  max: number,
  minDistance = MIN_LABEL_DISTANCE,
): readonly string[] {
  const scale = (values: number[], isLog: boolean) => {
    const v = values.map((n) => (isLog && n > 0 ? Math.log10(n) : n));
    const lo = Math.min(...v);
    const span = Math.max(...v) - lo || 1;
    return (n: number) => ((isLog && n > 0 ? Math.log10(n) : n) - lo) / span;
  };
  const sx = scale(
    points.map((p) => p.x),
    log.x,
  );
  const sy = scale(
    points.map((p) => p.y),
    log.y,
  );
  const sz = scale(
    points.map((p) => p.z),
    log.z,
  );
  const byId = new Map(points.map((p) => [p.id, [sx(p.x), sy(p.y), sz(p.z)] as const]));
  const taken: (readonly [number, number, number])[] = [];
  const out: string[] = [];
  for (const id of order) {
    if (out.length >= max) {
      break;
    }
    const at = byId.get(id);
    if (!at || out.includes(id)) {
      continue;
    }
    if (taken.every((t) => Math.hypot(t[0] - at[0], t[1] - at[1], t[2] - at[2]) >= minDistance)) {
      taken.push(at);
      out.push(id);
    }
  }
  return out;
}
