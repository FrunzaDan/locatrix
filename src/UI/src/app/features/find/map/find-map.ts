import { CATEGORICAL, SEQUENTIAL_BLUE } from '../../../core/theme/palette';
import { ColorScale } from '../../../shared/colour/color-scale';

/**
 * The colours of the Find places map (UX wave 7, ADR-0080): a place meeting every condition filled, one failing a
 * condition in the lightest step, one that cannot be told (a value missing) in the no-data grey. Nothing says better or
 * worse, so no rating colour.
 */

/** The value a place gets on the map: 1 meets all conditions, 0 fails one; a place that cannot be told has none. */
export function mapValues(outcomes: ReadonlyMap<string, boolean | null>): Map<string, number> {
  const values = new Map<string, number>();
  for (const [id, outcome] of outcomes) {
    if (outcome !== null) {
      values.set(id, outcome ? 1 : 0);
    }
  }
  return values;
}

/** Light colours of the map: the match fill (categorical slot 1) and the others' (the blue ramp's lightest step). */
export const MATCH_COLOR = CATEGORICAL[0];
export const OTHER_COLOR = SEQUENTIAL_BLUE[0];

/** A two-class scale for `lx-small-map` (`themedColor` gives both their dark counterparts). */
export function matchScale(noData: string): ColorScale {
  return {
    classes: [
      { color: OTHER_COLOR, from: 0, to: 0 },
      { color: MATCH_COLOR, from: 1, to: 1 },
    ],
    noDataColor: noData,
    colorFor: (value) => (value === undefined ? noData : value > 0 ? MATCH_COLOR : OTHER_COLOR),
    unranked: true,
  };
}

/** A byte count as megabytes with one decimal ("7.3 MB") in the page's locale; empty when unknown. */
export function megabytes(bytes: number | null, locale: string): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) {
    return '';
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  }).format(bytes / 1_000_000);
}
