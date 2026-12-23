import { DatasetInfo, IndicatorOption } from '../../interfaces/catalog';
import { ColorScale } from '../colour/color-scale';
import { valueFlag } from './flags';
import { ObservationIndex } from './observation-index';
import type { ViewedValues } from './value-view';

/**
 * Values a ranking leaves out. Coverage gaps (ADR-0027): values the catalog flags as "none recorded where the source's coverage is incomplete"
 * (a 0 meaning no pharmacy is mapped in OpenStreetMap). They stay values, shown with their flag, but they are not
 * measurements: colour classes, ranks and correlations leave them out. The app reacts to the catalog's
 * `coverageGap`, never to a code or a dataset id. Small groups (ADR-0103) are left out of ranks only: `smallGroup`.
 */

/** The dataset's flag codes that mark a coverage gap; empty for most datasets. */
export function coverageGapCodes(
  dataset: Pick<DatasetInfo, 'flags'> | null | undefined,
): ReadonlySet<string> {
  return new Set((dataset?.flags ?? []).filter((f) => f.coverageGap).map((f) => f.code));
}

/** The dataset's flag codes that mark a small group (ADR-0103); empty for most datasets. */
function smallGroupCodes(dataset: Pick<DatasetInfo, 'flags'> | null | undefined): Set<string> {
  return new Set((dataset?.flags ?? []).filter((f) => f.smallGroup).map((f) => f.code));
}

/** The flag codes of the values no ranking counts: coverage gaps and small groups. */
export function unrankedCodes(
  dataset: Pick<DatasetInfo, 'flags'> | null | undefined,
): ReadonlySet<string> {
  return new Set([...coverageGapCodes(dataset), ...smallGroupCodes(dataset)]);
}

/** Values split into measurements and coverage gaps. */
export interface MeasuredValues {
  /** The values colour classes and ranks use. */
  readonly measured: ReadonlyMap<string, number>;
  /** Places whose value is a coverage gap. */
  readonly gaps: ReadonlySet<string>;
  /** The gap flags' labels from the catalog ("none mapped in OpenStreetMap"), sorted; empty when no place has one. */
  readonly labels: readonly string[];
  /**
   * Places whose value is a share or rate of a small group (ADR-0103): in `measured` and coloured, but never ranked.
   * Absent when no place has one.
   */
  readonly small?: ReadonlySet<string>;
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
  const smallCodes = smallGroupCodes(dataset);
  if (
    codes.size + smallCodes.size === 0 ||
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
  const small = new Set<string>();
  for (const [id, value] of values) {
    const code = index.flag(indicatorId, id, period);
    if (code && codes.has(code)) {
      gaps.add(id);
      labels.add(valueFlag(dataset, code)!.label);
    } else {
      measured.set(id, value);
      if (code && smallCodes.has(code)) {
        small.add(id);
      }
    }
  }
  return {
    measured,
    gaps,
    labels: [...labels].sort(),
    ...(small.size > 0 ? { small } : {}),
  };
}

/**
 * `split` with the small groups a computed view names itself: a % change counts one at either end, and the split only
 * reads the flags of the period shown.
 */
export function withViewedSmallGroups(
  split: MeasuredValues,
  viewed: Pick<ViewedValues, 'computed' | 'flag'> | null | undefined,
): MeasuredValues {
  if (!viewed?.computed) {
    return split;
  }
  const small = new Set(split.small);
  for (const id of split.measured.keys()) {
    if (viewed.flag(id)?.smallGroup) {
      small.add(id);
    }
  }
  return small.size > 0 ? { ...split, small } : split;
}

/** The values places are ranked by: the measured ones without the small groups (ADR-0103). */
export function rankedValues({
  measured,
  small,
}: Pick<MeasuredValues, 'measured' | 'small'>): ReadonlyMap<string, number> {
  return small ? new Map([...measured].filter(([id]) => !small.has(id))) : measured;
}

/** The values of an indicator that places are ranked by in one period, among `ids`. */
export function rankedValuesAt(
  index: ObservationIndex,
  { dataset, indicator }: Pick<IndicatorOption, 'dataset' | 'indicator'>,
  period: string,
  ids: ReadonlySet<string>,
): ReadonlyMap<string, number> {
  const values = index.valuesAt(indicator.id, period, ids);
  return rankedValues(splitCoverageGaps(values, index, dataset, indicator.id, period));
}

/**
 * `scale` with the gap places attached (drawn hatched, own legend entry) and the small groups (coloured, not ranked);
 * unchanged when there are none.
 */
export function withCoverageGaps(plain: ColorScale, split: MeasuredValues): ColorScale {
  const scale = split.small ? { ...plain, smallGroups: split.small } : plain;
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
