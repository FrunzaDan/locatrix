import { DatasetInfo } from '../../interfaces/catalog';
import { ColorScale } from '../colour/color-scale';
import { valueFlag } from './flags';
import { ObservationIndex } from './observation-index';

/**
 * Coverage gaps (ADR-0027): values the catalog flags as "none recorded where the source's coverage is incomplete"
 * (a 0 meaning no pharmacy is mapped in OpenStreetMap). They stay values, shown with their flag, but they are not
 * measurements: colour classes, ranks and correlations leave them out. The app reacts to the catalog's
 * `coverageGap`, never to a code or a dataset id.
 */

/** The dataset's flag codes that mark a coverage gap; empty for most datasets. */
export function coverageGapCodes(
  dataset: Pick<DatasetInfo, 'flags'> | null | undefined,
): ReadonlySet<string> {
  return new Set((dataset?.flags ?? []).filter((f) => f.coverageGap).map((f) => f.code));
}

/** Values split into measurements and coverage gaps. */
export interface MeasuredValues {
  /** The values colour classes and ranks use. */
  readonly measured: ReadonlyMap<string, number>;
  /** Places whose value is a coverage gap. */
  readonly gaps: ReadonlySet<string>;
  /** The gap flags' labels from the catalog ("none mapped in OpenStreetMap"), sorted; empty when no place has one. */
  readonly labels: readonly string[];
}

/**
 * Splits one indicator's values of a period into measurements and coverage gaps. Without an index of the dataset
 * (still loading) or gap codes, every value counts as measured.
 */
export function splitCoverageGaps(
  values: ReadonlyMap<string, number>,
  index: ObservationIndex | null | undefined,
  dataset: Pick<DatasetInfo, 'id' | 'flags'> | null | undefined,
  indicatorId: string | undefined,
  period: string | undefined,
): MeasuredValues {
  const codes = coverageGapCodes(dataset);
  if (
    codes.size === 0 ||
    !index ||
    !dataset ||
    !indicatorId ||
    !period ||
    index.datasetId !== dataset.id
  ) {
    return { measured: values, gaps: new Set(), labels: [] };
  }
  const measured = new Map<string, number>();
  const gaps = new Set<string>();
  const labels = new Set<string>();
  for (const [id, value] of values) {
    const code = index.flag(indicatorId, id, period);
    if (code && codes.has(code)) {
      gaps.add(id);
      labels.add(valueFlag(dataset, code)!.label);
    } else {
      measured.set(id, value);
    }
  }
  return { measured, gaps, labels: [...labels].sort() };
}

/** `scale` with the gap places attached (drawn hatched, own legend entry); unchanged when there are none. */
export function withCoverageGaps(scale: ColorScale, split: MeasuredValues): ColorScale {
  return split.gaps.size > 0
    ? {
        ...scale,
        gap: {
          ids: split.gaps,
          label: split.labels.reduce(
            (first, second) =>
              first
                ? $localize`:Joins two coverage-gap flag labels in a map legend entry@@maps.coverageGaps.or:${first}:first: or ${second}:second:`
                : second,
            '',
          ),
        },
      }
    : scale;
}

/** The gaps of several indicators together (a bivariate map: a gap on either axis); `measured` is left empty. */
export function mergeGaps(...splits: readonly MeasuredValues[]): MeasuredValues {
  const gaps = new Set(splits.flatMap((s) => [...s.gaps]));
  const labels = [...new Set(splits.flatMap((s) => s.labels))].sort();
  return { measured: new Map(), gaps, labels };
}

/** "None mapped in OpenStreetMap": a flag label as a legend entry. */
export function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
