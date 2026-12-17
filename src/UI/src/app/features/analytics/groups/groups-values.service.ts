import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IndicatorOption, CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { populationPeriod } from '../correlation/correlation-options';
import { splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { formatPeriod } from '../../../core/i18n/format';
import { valueOf } from '../../../core/stores/resource-value';
import { ViewedValues } from '../../../shared/analytics/value-view';
import { perCapitaValues } from '../../../shared/analytics/value-view-per-capita';
import { GroupsSelection } from './groups-selection.service';

/**
 * The values the Groups tab draws: the indicator's published values of the period (coverage gaps apart) or per
 * inhabitant, the population that sizes the places, the value axis, and every dataset and source used.
 */
@Injectable()
export class GroupsValues {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly selection = inject(GroupsSelection);

  readonly sizeWanted = computed(
    () =>
      this.selection.byKind() === 'size' ||
      this.selection.withinActive() ||
      this.selection.matchActive(),
  );
  readonly sizeDatasetId = computed(() =>
    this.sizeWanted() ? this.selection.sizeOption()?.dataset.id : undefined,
  );
  readonly sizeOutline = rxResource({
    params: () => this.sizeDatasetId(),
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The population period: the value's year, else the latest before it, else the earliest. */
  readonly sizePeriod = computed(() => {
    const periods = this.selection
      .periodsOf(valueOf(this.sizeOutline), this.selection.sizeOption())
      .slice()
      .reverse();
    return populationPeriod(periods, this.selection.period()) ?? undefined;
  });
  readonly sizeRequest = computed(
    () => yearsRequest(valueOf(this.sizeOutline), this.sizeDatasetId(), [this.sizePeriod()]),
    { equal: sameYearsRequest },
  );
  readonly sizeIndex = rxResource({
    params: () => this.sizeRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  readonly sizeValues = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.sizeIndex);
    const option = this.selection.sizeOption();
    const period = this.sizePeriod();
    return this.sizeWanted() &&
      index &&
      option &&
      period &&
      index.datasetId === option.dataset.id &&
      index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.selection.placeIds())
      : new Map();
  });

  // ---- Values ----

  /** The published values of the period, coverage gaps apart (ADR-0027). */
  readonly published = computed(() => {
    const index = valueOf(this.selection.index);
    const option = this.selection.option();
    const period = this.selection.period() ?? undefined;
    const raw =
      index && option && period && index.datasetId === option.dataset.id && index.holds(period)
        ? index.valuesAt(option.indicator.id, period, this.selection.placeIds())
        : new Map<string, number>();
    return splitCoverageGaps(raw, index, option?.dataset, option?.indicator.id, period);
  });
  /** Per inhabitant (ADR-0030), or why it cannot be computed here; null while published values are shown. */
  readonly viewed = computed<ViewedValues | string | null>(() => {
    const view = this.selection.capitaView();
    const context = this.selection.context();
    const index = valueOf(this.selection.index);
    const extra = valueOf(this.selection.extra);
    if (!view || !context || !index || !extra) {
      return null;
    }
    return perCapitaValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds: this.selection.placeIds(),
      index,
      extra,
      context,
    });
  });
  readonly computedValues = computed(() => {
    const v = this.viewed();
    return v && typeof v !== 'string' ? v : null;
  });
  /** The values grouped: published, or per inhabitant; never a coverage gap. */
  readonly values = computed<ReadonlyMap<string, number>>(() => {
    const published = this.published();
    const viewed = this.computedValues();
    if (!viewed) {
      return published.measured;
    }
    return new Map([...viewed.values()].filter(([id]) => !published.gaps.has(id)));
  });
  /** The value axis: name and period, the per-inhabitant label when computed, unit and decimals. */
  readonly axis = computed(() => {
    const option = this.selection.option();
    const viewed = this.computedValues();
    const name = `${option?.indicator.name ?? ''} (${formatPeriod(this.selection.period())})`;
    return viewed
      ? { label: `${name}, ${viewed.label ?? ''}`, unit: viewed.unit, decimals: viewed.decimals }
      : {
          label: name,
          unit: option?.indicator.unit ?? '',
          decimals: option?.indicator.decimals ?? 0,
        };
  });

  readonly indicatorSources = computed(() =>
    this.catalog.sources(this.selection.option()?.dataset.sourceIds ?? []),
  );
  readonly bySources = computed(() =>
    this.catalog.sources(this.selection.byOption()?.dataset.sourceIds ?? []),
  );
  /** Every dataset whose values are drawn or used: the indicator, the grouping, the populations. */
  readonly usedOptions = computed(() => {
    const viewed = this.computedValues();
    const capitaRef = viewed?.view.kind === 'perCapita' ? viewed.view.population : null;
    const list = [
      this.selection.option(),
      this.selection.byOption(),
      capitaRef ? this.catalog.indicatorOption(capitaRef) : undefined,
      this.sizeWanted() ? this.selection.sizeOption() : undefined,
    ].filter((o): o is IndicatorOption => !!o);
    return list.filter((o, i) => list.findIndex((other) => other.key === o.key) === i);
  });
  readonly sources = computed(() =>
    this.catalog.sources([...new Set(this.usedOptions().flatMap((o) => o.dataset.sourceIds))]),
  );
}
