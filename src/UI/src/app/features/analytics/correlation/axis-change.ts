import { IndicatorOption } from '../../../interfaces/catalog';
import { SeriesBreak } from '../../../shared/analytics/flags';
import { ObservationIndex } from '../../../shared/analytics/observation-index';
import { breaksInSpan, ChangeBreak, changeBreak } from '../../../shared/analytics/series-breaks';
import { ChangePeriods } from './correlation-model';

/** One indicator behind a % change on an axis: the axis's own, or the second one of a computed axis (ADR-0092). */
export interface ChangeInput {
  readonly index: ObservationIndex | undefined;
  readonly option: Pick<IndicatorOption, 'dataset' | 'indicator'> | undefined;
  readonly from: string | null | undefined;
  readonly to: string | null | undefined;
}

/** The changes an axis leaves out because the method changed between the two periods (ADR-0106). */
export interface ChangesAcross {
  /** The places left out: a value at both ends, and a break between them. */
  readonly places: ReadonlySet<string>;
  /** Why, and from where a change can be given; null when none is left out. */
  readonly why: ChangeBreak | null;
}

/**
 * Which places' % change crosses a break in the series of one of its inputs. `start` and `end` are the axis's values at
 * the two periods; the advised start is the latest any input needs.
 */
export function changesAcross(
  inputs: readonly ChangeInput[],
  change: ChangePeriods,
  start: ReadonlyMap<string, number>,
  end: ReadonlyMap<string, number>,
): ChangesAcross {
  const both = [...start.keys()].filter((id) => end.has(id));
  const places = new Set<string>();
  const breaks: SeriesBreak[] = [];
  for (const { index, option, from, to } of inputs) {
    if (!index || !option || !from || !to) {
      continue;
    }
    const crossed = breaksInSpan([index], option.dataset, option.indicator.id, from, to, both);
    breaks.push(...crossed.breaks);
    both.filter((id) => crossed.of(id)).forEach((id) => places.add(id));
  }
  if (places.size === 0) {
    return { places, why: null };
  }
  breaks.sort((a, b) => a.period.localeCompare(b.period));
  return { places, why: changeBreak(breaks, change.from, change.to) };
}
