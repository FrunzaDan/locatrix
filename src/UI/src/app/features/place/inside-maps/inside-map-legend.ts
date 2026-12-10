import { IconName } from '../../../core/config/icons.constants';
import {
  ColorScale,
  comparisonText,
  referenceVerdictClass,
  Verdict,
  verdictIcon,
} from '../../../shared/colour/color-scale';

/**
 * The one-line legend under a small map of the places inside (a copy of the category page's, which copies the Overview map's, kept in this
 * folder: a page never imports another page). Against a reference: the colours from worse (or lower) to better (or
 * higher), each run with its words and icon; otherwise the colours from the lowest to the highest value.
 */
export interface InsideLegendGroup {
  readonly colors: readonly string[];
  readonly label: string;
  readonly icon: IconName | null;
  /** `lx-verdict-*` class of the icon; empty when none. */
  readonly tone: string;
}

export interface InsideLegend {
  readonly kind: 'reference' | 'range';
  readonly groups: readonly InsideLegendGroup[];
}

/** The legend of a scale; null when it has no classes (no values). Categorical scales are never drawn here. */
export function insideLegend(
  scale: ColorScale,
  format: (value: number) => string,
): InsideLegend | null {
  if (scale.classes.length === 0) {
    return null;
  }
  const ascending = [...scale.classes].sort((a, b) => a.from - b.from || a.to - b.to);
  const reference = scale.reference;
  if (!reference) {
    const low = ascending[0];
    const high = ascending[ascending.length - 1];
    return {
      kind: 'range',
      groups: [
        {
          colors: ascending.map((c) => c.color),
          label: `${format(low.from)} – ${format(high.to)}`,
          icon: null,
          tone: '',
        },
      ],
    };
  }
  const ordered = reference.direction === 'lower-is-better' ? ascending.reverse() : ascending;
  const verdicts: Verdict[] = ['worse', 'same', 'better'];
  const groups = verdicts
    .map((verdict) => ({
      verdict,
      colors: ordered.filter((c) => (c.verdict ?? 'same') === verdict).map((c) => c.color),
    }))
    .filter((g) => g.colors.length > 0)
    .map((g) => ({
      colors: g.colors,
      label: comparisonText(g.verdict, reference),
      icon: verdictIcon(g.verdict, reference.sense),
      tone: referenceVerdictClass(g.verdict, reference),
    }));
  return { kind: 'reference', groups };
}
