import { HoverCardModel, shareOf } from '../../hover-card/hover-card';
import { withoutParent } from '../../geography/place-names';

/** One drawn axis as the card needs it: its label and how it writes a value. */
export interface CardAxis {
  readonly label: string;
  readonly format: (value: number) => string;
  readonly log: boolean;
}

/** A dot of the 3D chart: its name, parent and the three values (across, depth, up as the chart's x, z, y). */
export interface CardDot {
  readonly name: string;
  readonly parent: string | null;
  readonly values: readonly [number, number, number];
  readonly details?: readonly string[];
  readonly note?: string;
}

/**
 * The hover card of a 3D dot (the 2D chart's card with a third axis): name, parent, one "label: value" line per axis in
 * the order given, the extra lines, and, unless `extents` is null (fewer than two places or sensitive data, ADR-0048),
 * one bar per axis showing where the value falls between the lowest and highest plotted (log10 on a log axis).
 */
export function cardOf3d(
  dot: CardDot,
  axes: readonly [CardAxis, CardAxis, CardAxis],
  extents: readonly (readonly [number, number])[] | null,
): HoverCardModel {
  const at = (v: number, log: boolean) => (log ? Math.log10(v) : v);
  return {
    title: withoutParent(dot.name, dot.parent),
    subtitle: dot.parent,
    lines: [
      ...axes.map((a, i) => `${a.label}: ${a.format(dot.values[i])}`),
      ...(dot.details ?? []),
      ...(dot.note ? [dot.note] : []),
    ],
    positions: extents
      ? axes.map((a, i) => ({
          label: a.label,
          share: shareOf(
            at(dot.values[i], a.log),
            at(extents[i][0], a.log),
            at(extents[i][1], a.log),
          ),
          low: a.format(extents[i][0]),
          high: a.format(extents[i][1]),
        }))
      : [],
  };
}

/** Lowest and highest value on each of the three axes over the plotted dots; null for fewer than two dots. */
export function extentsOf3d(
  points: readonly { readonly values: readonly [number, number, number] }[],
): readonly (readonly [number, number])[] | null {
  if (points.length < 2) {
    return null;
  }
  return [0, 1, 2].map((i) => {
    const v = points.map((p) => p.values[i]);
    return [Math.min(...v), Math.max(...v)] as const;
  });
}
