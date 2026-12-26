import { computed, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { valueOf } from '../../../core/stores/resource-value';
import { isModelled } from '../../../core/data/indicator-kind';
import { IndicatorOption } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { flaggedSeries } from '../../../shared/analytics/flags';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { ContextLine } from '../../../shared/charts/line-chart/line-context';
import { isCategorical, isSensitive } from '../../../shared/indicators/indicator-traits';
import { OTHERS_FAILED, othersText } from './compare-words';

/** More lines than this are a grey carpet: a level of more places (the municipalities) has no context lines. */
export const MAX_CONTEXT = 60;

/** What the grey lines of the other places are read from. */
export interface CompareContextDeps {
  readonly option: Signal<IndicatorOption | undefined>;
  readonly selection: Signal<readonly string[]>;
  readonly levelOf: (id: string) => GeoLevel | undefined;
  readonly peers: Signal<ReadonlyMap<GeoLevel, readonly string[]>>;
  readonly name: (id: string) => string;
  readonly observations: ObservationStore;
  /** Whether the reader asked for them. */
  readonly wanted: Signal<boolean>;
  /** "counties": the level's plural in a sentence. */
  readonly plural: (level: GeoLevel) => string;
  /** How many places can be compared: a grey line is added on a click while there is room. */
  readonly max: number;
}

/**
 * The other places of the compared ones' level, as grey lines behind them ("your county among the others"). Offered when
 * the compared places other than the country are of one level of at most {@link MAX_CONTEXT} places; never for sensitive
 * data (places are not set against each other, ADR-0048), categories or projections. The dataset is read only once asked.
 */
export function compareContext(deps: CompareContextDeps) {
  const level = computed<GeoLevel | null>(() => {
    const indicator = deps.option()?.indicator;
    if (!indicator || isSensitive(indicator) || isCategorical(indicator) || isModelled(indicator)) {
      return null;
    }
    const peers = deps.peers();
    const levels = new Set(
      deps
        .selection()
        .map((id) => deps.levelOf(id))
        .filter((l) => l !== undefined && (peers.get(l)?.length ?? 0) > 1),
    );
    const [only] = levels;
    return levels.size === 1 && only && peers.get(only)!.length <= MAX_CONTEXT ? only : null;
  });
  const shown = computed(() => deps.wanted() && level() !== null);
  const index = rxResource({
    params: () => (shown() ? deps.option()?.dataset.id : undefined),
    stream: ({ params }) => deps.observations.index(params),
  });
  const lines = computed<readonly ContextLine[]>(() => {
    const at = level();
    const option = deps.option();
    const read = valueOf(index);
    if (!shown() || !at || !option || read?.datasetId !== option.dataset.id) {
      return [];
    }
    const chosen = new Set(deps.selection());
    return (deps.peers().get(at) ?? [])
      .filter((id) => !chosen.has(id))
      .map((id) => ({
        id,
        name: deps.name(id),
        points: flaggedSeries(read, option.dataset, option.indicator.id, id),
      }))
      .filter((l) => l.points.length > 0);
  });
  /** What the grey lines are, or that they could not be read; null while they are not asked for. */
  const note = computed(() => {
    const at = level();
    return !shown() || !at
      ? null
      : index.error()
        ? OTHERS_FAILED
        : othersText(deps.plural(at), deps.selection().length < deps.max);
  });
  return { level, lines, note };
}
