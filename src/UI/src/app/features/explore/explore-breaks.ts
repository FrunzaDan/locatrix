import { computed, inject, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { valueOf } from '../../core/stores/resource-value';
import { sameYearsRequest, yearsRequest } from '../../shared/analytics/dataset-outline';
import { SeriesBreak } from '../../shared/analytics/flags';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { breakCodes, breaksInSpan, spanPeriods } from '../../shared/analytics/series-breaks';
import { ExploreSelection } from './explore-selection.service';

/** Two periods of the indicator shown that the page sets against each other, in any order. */
export interface PeriodSpan {
  readonly from: string;
  readonly to: string;
}

const NONE: readonly SeriesBreak[] = [];

/**
 * The breaks in the series (ADR-0106) between two periods of the indicator shown, among the places of the map, oldest
 * first. The years between them are loaded only for a dataset that has breaks. Undefined while they are not known.
 * Called where `inject` works (a service's field).
 */
export function breaksWithin(
  span: Signal<PeriodSpan | null>,
): Signal<readonly SeriesBreak[] | undefined> {
  const observations = inject(ObservationStore);
  const selection = inject(ExploreSelection);
  const asked = computed(() => {
    const option = selection.option();
    const now = span();
    return option && now && now.from !== now.to && breakCodes(option.dataset).size > 0
      ? { option, ...now }
      : null;
  });
  const request = computed(
    () => {
      const now = asked();
      return now
        ? yearsRequest(
            valueOf(selection.outline),
            now.option.dataset.id,
            spanPeriods(now.option.dataset, selection.periods(), now.from, now.to),
          )
        : undefined;
    },
    { equal: sameYearsRequest },
  );
  const held = rxResource({
    params: () => request(),
    stream: ({ params }) => observations.request(params),
  });
  return computed(() => {
    const now = asked();
    if (!now) {
      return NONE;
    }
    const index = valueOf(held);
    const { dataset, indicator } = now.option;
    return index?.datasetId === dataset.id &&
      spanPeriods(dataset, selection.periods(), now.from, now.to).every((p) => index.holds(p))
      ? breaksInSpan([index], dataset, indicator.id, now.from, now.to, selection.placeIds()).breaks
      : undefined;
  });
}
