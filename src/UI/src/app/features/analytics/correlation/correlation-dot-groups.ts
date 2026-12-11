import {
  ColorScale,
  comparisonText,
  ScaleReference,
  Verdict,
} from '../../../shared/colour/color-scale';

/** The dots of one side of the chart's colour key: their words, a swatch and the places drawn in it. */
export interface DotGroup {
  readonly verdict: Verdict;
  readonly label: string;
  /** The colour of the group's middle dot: the swatch. */
  readonly color: string;
  readonly ids: readonly string[];
}

/**
 * The dots by the side of the reference their colour says (hover wave, idea 2): better, about the same, worse (or
 * higher, lower), in that order, each with the places drawn in its colours. A dot's side is its colour class's verdict,
 * so a group is exactly the dots the key's colours describe. Empty sides are left out.
 */
export function dotGroups(
  points: readonly { readonly id: string; readonly value: number }[],
  scale: ColorScale,
  reference: Pick<ScaleReference, 'label' | 'sense' | 'cited' | 'direction'>,
): DotGroup[] {
  const sides = new Map<Verdict, { id: string; value: number; color: string }[]>();
  for (const p of points) {
    if (!Number.isFinite(p.value)) {
      continue;
    }
    const color = scale.colorFor(p.value);
    const verdict = scale.classes.find((c) => c.color === color)?.verdict;
    if (!verdict) {
      continue;
    }
    const side = sides.get(verdict) ?? [];
    side.push({ id: p.id, value: p.value, color });
    sides.set(verdict, side);
  }
  return (['better', 'same', 'worse'] as const).flatMap((verdict) => {
    const side = sides.get(verdict);
    if (!side || side.length === 0) {
      return [];
    }
    const middle = [...side].sort((a, b) => a.value - b.value)[Math.floor(side.length / 2)];
    return [
      {
        verdict,
        label: comparisonText(verdict, reference),
        color: middle.color,
        ids: side.map((p) => p.id),
      },
    ];
  });
}
