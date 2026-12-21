import { IconName } from '../../core/config/icons.constants';
import {
  ColorClass,
  ColorScale,
  comparisonText,
  referenceVerdictClass,
  Verdict,
  verdictIcon,
} from './color-scale';

/**
 * The one-line legend under a small map: the place Overview's map, a category's key maps and the maps of the places
 * inside. Colours and words come from the scale Explore uses.
 */

/** One colour of the compact legend, with its words when it has its own (a category's label). */
export interface LegendSwatch {
  readonly color: string;
  readonly label?: string;
}

/** A run of colours with the words at its start or end: "Worse than Testland" before the worse colours. */
export interface LegendGroup {
  readonly swatches: readonly LegendSwatch[];
  readonly label: string;
  readonly icon: IconName | null;
  /** `lx-verdict-*` colour of the icon; empty when none. */
  readonly tone: string;
}

/**
 * The legend in one line: groups of colours from one end of the scale to the other, each with its words (against a
 * reference: worse/lower, the same, better/higher; otherwise the lowest and highest values), or the categories with
 * their labels.
 */
export interface CompactLegend {
  readonly kind: 'reference' | 'range' | 'categories';
  readonly groups: readonly LegendGroup[];
}

/** The compact legend of a scale; null when it has no classes (no values). */
export function compactLegend(
  scale: ColorScale,
  format: (value: number) => string,
): CompactLegend | null {
  const classes = scale.classes;
  if (classes.length === 0) {
    return null;
  }
  if (classes.some((c) => c.label !== undefined)) {
    return {
      kind: 'categories',
      groups: [
        {
          swatches: classes.map((c) => ({ color: c.color, label: c.label ?? format(c.from) })),
          label: '',
          icon: null,
          tone: '',
        },
      ],
    };
  }
  const ascending = [...classes].sort((a, b) => a.from - b.from || a.to - b.to);
  const reference = scale.reference;
  if (!reference) {
    const low = ascending[0];
    const high = ascending[ascending.length - 1];
    return {
      kind: 'range',
      groups: [
        {
          swatches: ascending.map((c) => ({ color: c.color })),
          label: `${format(low.from)} – ${format(high.to)}`,
          icon: null,
          tone: '',
        },
      ],
    };
  }
  // Worst to best: higher values are better unless the indicator says lower is better (an `above` scale is always
  // read higher = greens).
  const ordered = reference.direction === 'lower-is-better' ? ascending.reverse() : ascending;
  const verdicts: Verdict[] = ['worse', 'same', 'better'];
  const groups = verdicts
    .map((verdict) => ({ verdict, swatches: ordered.filter((c) => verdictOfClass(c) === verdict) }))
    .filter((g) => g.swatches.length > 0)
    .map((g) => ({
      swatches: g.swatches.map((c) => ({ color: c.color })),
      label: comparisonText(g.verdict, reference),
      icon: verdictIcon(g.verdict, reference.sense),
      tone: referenceVerdictClass(g.verdict, reference),
    }));
  return { kind: 'reference', groups };
}

function verdictOfClass(c: ColorClass): Verdict {
  return c.verdict ?? 'same';
}
