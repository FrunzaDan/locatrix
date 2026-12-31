import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { formatPeriod } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { settledFor, valueOf } from '../../../core/stores/resource-value';
import { indicatorKey, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { inDistance } from '../../../shared/analytics/analytics-questions';
import { MeasuredValues, splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import {
  BandedPlaces,
  bandPlaces,
  bandSpreads,
  BandSpread,
  Distances,
  placeChanges,
} from '../../../shared/analytics/distance-bands';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { breaksInSpan, NO_BREAKS, spanPeriods } from '../../../shared/analytics/series-breaks';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { Choice, ON, resolveChoice } from '../analytics-url-state';
import { CHANGE, DistanceUrlState } from '../distance-url-state';
import { exampleCards } from '../example-gallery/example-cards';
import { distanceOffer } from './distance-offer';
import {
  availableDistanceExamples,
  distanceTemplateParams,
  shownDistanceExample,
} from './distance-templates';

/** The query parameters of the Distance tab, as the router binds them to the panel's inputs. */
export interface DistanceLink {
  readonly diind: Signal<string | undefined>;
  readonly diperiod: Signal<string | undefined>;
  readonly difrom: Signal<string | undefined>;
  readonly dishow: Signal<string | undefined>;
  readonly dicity: Signal<string | undefined>;
  readonly ditowns: Signal<string | undefined>;
}

/** One line of the chart: the bands' spreads at a period, or of the change between the two. */
export interface DistanceSeries {
  readonly kind: 'later' | 'earlier' | 'change';
  /** The period of the values; of a change, the later one. */
  readonly period: string;
  readonly spreads: readonly BandSpread[];
}

const NOTHING: BandedPlaces = { bands: [], large: [], towns: [], unplaced: [] };
const NO_CHOICE = { value: null, rejected: null };

/**
 * What the Distance tab asks for (ADR-0146): the published distances of the country's view, a ranked indicator at their
 * level, a period and an earlier one or none, values or change, one city or all, towns or not; each judged against the
 * link and kept as the reader changes it. Then the places in their bands and each band's spread.
 */
@Injectable()
export class DistanceSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private inputs: DistanceLink | null = null;

  connect(inputs: DistanceLink): void {
    this.inputs = inputs;
    this.content.loadExamples();
  }

  get link(): DistanceLink {
    if (!this.inputs) {
      throw new Error('DistanceSelection is read before the panel connected its inputs');
    }
    return this.inputs;
  }

  // ---- The distances ----

  readonly offer = computed(() => distanceOffer(this.content, this.catalog) ?? null);
  /** The finest level the distances are published at. */
  readonly level = computed<GeoLevel | null>(() => {
    const own = this.offer()?.km.dataset.geoLevels ?? [];
    const levels = (this.catalog.country()?.levels ?? []).map((l) => l.id);
    return levels.filter((l) => own.includes(l)).at(-1) ?? null;
  });
  readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));
  readonly distanceIndex = rxResource({
    params: () => this.offer()?.km.dataset.id,
    stream: ({ params }) => this.observations.index(params),
  });
  /** Each place's distance and nearest city, of their latest period; null until loaded. */
  readonly distances = computed<Distances | null>(() => {
    const index = valueOf(this.distanceIndex);
    const offer = this.offer();
    if (!index || !offer || index.datasetId !== offer.km.dataset.id) {
      return null;
    }
    const latest = (id: string) => {
      const period = index.periods(id).at(-1);
      return period ? index.valuesAt(id, period, this.placeIds()) : new Map<string, number>();
    };
    return { km: latest(offer.km.indicator.id), city: latest(offer.city.indicator.id) };
  });

  // ---- Examples ----

  private readonly options = computed(() => {
    const level = this.level();
    const own = this.offer()?.km.dataset.id;
    return level === null
      ? []
      : this.catalog
          .indicatorOptions()
          .filter(
            (o) => inDistance(o) && o.dataset.geoLevels.includes(level) && o.dataset.id !== own,
          );
  });
  readonly examples = computed(() =>
    availableDistanceExamples(
      this.content.distancesTemplates() ?? [],
      this.options(),
      this.level(),
    ),
  );
  /** The example a link without any of the tab's keys opens on; undefined while they load, null for none. */
  private readonly opening = computed(() => {
    const { diind, diperiod, difrom, dishow, dicity, ditowns } = this.link;
    if (diind() || diperiod() || difrom() || dishow() || dicity() || ditowns()) {
      return null;
    }
    return this.content.distancesTemplates() ? (this.examples()[0] ?? null) : undefined;
  });
  readonly choosing = computed(() => this.opening() === undefined);
  readonly cards = computed(() =>
    exampleCards(
      this.examples(),
      distanceTemplateParams,
      (t) => this.catalog.indicatorOption(t.indicator)?.indicator,
      (l) => this.catalog.levelPlural(l),
    ),
  );

  // ---- Indicator and periods ----

  readonly indicatorGroups = computed(() => groupIndicators(this.options()));
  readonly indicatorChoice = computed<Choice<string>>(() => {
    const opening = this.opening();
    if (opening === undefined) {
      return NO_CHOICE;
    }
    const keys = this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    const featured = this.catalog.featured();
    const fallback = opening
      ? indicatorKey(opening.indicator)
      : featuredFirst(keys, [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])], (k) =>
          this.catalog.indicatorOption(parseIndicatorKey(k)),
        )[0];
    return resolveChoice(this.link.diind(), keys, fallback ?? null);
  });
  readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, latest first; empty until the outline is loaded. */
  readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const o = this.option();
    const level = this.level();
    return outline && o && level && outline.datasetId === o.dataset.id
      ? [...outline.periods(o.indicator.id, level, this.placeIds())].reverse()
      : [];
  });
  readonly periodsKnown = computed(() => {
    const id = this.option()?.dataset.id;
    return !id || settledFor(id, this.outline);
  });
  /** The opening example, while the indicator is still its own. */
  private readonly openingHere = computed(() => {
    const opening = this.opening();
    return opening && indicatorKey(opening.indicator) === this.indicatorKey() ? opening : null;
  });
  readonly periodChoice = computed<Choice<string>>(() => {
    const periods = this.periods();
    if (periods.length === 0) {
      return { value: this.link.diperiod() ?? null, rejected: null };
    }
    const example = this.openingHere()?.period;
    const fallback =
      example && periods.includes(example)
        ? example
        : (defaultPeriod(periods, this.option()?.indicator, periods[0]) ?? null);
    return resolveChoice(this.link.diperiod(), periods, fallback);
  });
  readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  /** The periods before the one shown, latest first. */
  readonly earlier = computed(() => {
    const period = this.period();
    return this.periods().filter((p) => period !== null && p < period);
  });
  readonly fromChoice = computed<Choice<string>>(() => {
    if (this.periods().length === 0) {
      return { value: this.link.difrom() ?? null, rejected: null };
    }
    const example = this.openingHere()?.from;
    return resolveChoice(
      this.link.difrom(),
      this.earlier(),
      example && this.earlier().includes(example) ? example : null,
    );
  });
  readonly from = linkedSignal<string | null>(() => this.fromChoice().value);
  readonly periodOptions = computed(() => this.periods().map(periodOption));
  readonly fromOptions = computed(() => this.earlier().map(periodOption));

  // ---- Values or change, one city, towns ----

  readonly showChoice = computed<Choice<string>>(() => {
    const example = this.openingHere()?.show === 'change' ? CHANGE : null;
    const asked = this.link.dishow() || example;
    // A change needs its earlier period; the link's own is judged by `fromChoice`.
    return asked === CHANGE && this.from() !== null
      ? { value: CHANGE, rejected: null }
      : { value: null, rejected: this.link.dishow() || null };
  });
  readonly changeAsked = linkedSignal<boolean>(() => this.showChoice().value === CHANGE);
  readonly changeOn = computed(() => this.changeAsked() && this.from() !== null);

  readonly cities = computed(() => {
    const byName = this.content.byName();
    return (this.offer()?.city.indicator.categories ?? [])
      .map((c) => ({ value: String(c.code), label: c.label }))
      .sort((a, b) => byName(a.label, b.label));
  });
  readonly cityChoice = computed(() =>
    resolveChoice(
      this.link.dicity(),
      this.cities().map((c) => c.value),
      null,
    ),
  );
  readonly city = linkedSignal<string | null>(() => this.cityChoice().value);
  readonly cityName = computed(
    () => this.cities().find((c) => c.value === this.city())?.label ?? null,
  );

  /** Whether the geography tells towns from communes at the level; without it every place is taken. */
  readonly hasTowns = computed(() => this.places().some((p) => p.urban === true));
  readonly townsChoice = computed<Choice<string>>(() => {
    const raw = this.link.ditowns();
    return raw && (raw !== ON || !this.hasTowns())
      ? { value: null, rejected: raw }
      : { value: raw || null, rejected: null };
  });
  readonly towns = linkedSignal<boolean>(() => this.townsChoice().value === ON);

  readonly state = computed<DistanceUrlState>(() => ({
    indicator: this.indicatorKey(),
    period: this.period(),
    from: this.from(),
    show: this.changeOn() ? CHANGE : null,
    city: this.city(),
    towns: this.towns(),
  }));
  readonly shown = computed(() => shownDistanceExample(this.examples(), this.state()));

  // ---- Values ----

  /** The periods read: those shown, and of a series with breaks the ones between them. */
  private readonly read = computed(() => {
    const [from, period] = [this.from(), this.period()];
    return from && period
      ? spanPeriods(this.option()?.dataset, this.periods(), from, period)
      : [period];
  });
  private readonly request = computed(
    () =>
      this.period()
        ? yearsRequest(valueOf(this.outline), this.option()?.dataset.id, this.read())
        : undefined,
    { equal: sameYearsRequest },
  );
  readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  /** The loaded values, once they hold every period read. */
  private readonly held = computed(() => {
    const index = valueOf(this.index);
    const periods = this.read();
    return index &&
      index.datasetId === this.option()?.dataset.id &&
      periods.every((p) => p !== null && index.holds(p))
      ? index
      : null;
  });
  private splitAt(period: string | null): MeasuredValues | null {
    const index = this.held();
    const o = this.option();
    return index && o && period
      ? splitCoverageGaps(
          index.valuesAt(o.indicator.id, period, this.placeIds()),
          index,
          o.dataset,
          o.indicator.id,
          period,
        )
      : null;
  }
  readonly later = computed(() => this.splitAt(this.period()));
  readonly before = computed(() => this.splitAt(this.from()));

  // ---- The bands ----

  readonly banded = computed<BandedPlaces>(() => {
    const distances = this.distances();
    if (!distances) {
      return NOTHING;
    }
    const city = this.city();
    return bandPlaces(this.placeIds(), distances, {
      city: city === null ? null : Number(city),
      towns: this.towns(),
      isTown: (id) => this.geography.entity(id)?.urban === true,
    });
  });
  /** Every place in a band. */
  readonly inBands = computed(() => this.banded().bands.flat());
  /** Breaks in the series between the two periods, among the places in the bands (ADR-0106). */
  readonly crossed = computed(() => {
    const [from, period, o] = [this.from(), this.period(), this.option()];
    return from && period && o
      ? breaksInSpan([this.held()], o.dataset, o.indicator.id, from, period, this.inBands())
      : NO_BREAKS;
  });
  readonly changes = computed(() => {
    const [a, b] = [this.before(), this.later()];
    return this.changeOn() && a && b ? placeChanges(this.inBands(), a, b, this.crossed()) : null;
  });
  /** The lines, oldest first: the earlier period when there is one, then the later; or the change alone. */
  readonly series = computed<readonly DistanceSeries[]>(() => {
    const { bands } = this.banded();
    const [period, from] = [this.period(), this.from()];
    const [later, before, changes] = [this.later(), this.before(), this.changes()];
    if (!period || !later || bands.length === 0) {
      return [];
    }
    if (this.changeOn()) {
      return changes
        ? [{ kind: 'change', period, spreads: bandSpreads(bands, changes.values) }]
        : [];
    }
    return [
      ...(from && before
        ? [{ kind: 'earlier' as const, period: from, spreads: bandSpreads(bands, before.measured) }]
        : []),
      { kind: 'later', period, spreads: bandSpreads(bands, later.measured) },
    ];
  });

  readonly failed = computed(
    () => !!this.distanceIndex.error() || !!this.outline.error() || !!this.index.error(),
  );
  readonly loading = computed(
    () =>
      !this.failed() &&
      (this.choosing() ||
        !this.offer() ||
        !this.distances() ||
        !this.periodsKnown() ||
        (this.period() !== null && !this.held())),
  );
}

function periodOption(period: string): { readonly value: string; readonly label: string } {
  return { value: period, label: formatPeriod(period) };
}
