import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CatalogStore, IndicatorOption } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { Choice, ON, resolveChoice } from '../analytics-url-state';
import { populationIndicator } from '../correlation/correlation-options';
import {
  DatasetOutline,
  sameYearsRequest,
  yearsRequest,
} from '../../../shared/analytics/dataset-outline';
import { formatPeriod } from '../../../core/i18n/format';
import { isDenominator } from '../../../shared/indicators/indicator-concepts';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { inGroups, MIN_GROUP_PLACES } from '../../../shared/analytics/analytics-questions';
import { isCategorical, isForbiddenPair } from '../../../shared/indicators/indicator-traits';
import { mapLevels } from '../../../shared/map/map-levels';
import { yearOf } from '../../../core/data/observation-parts';
import { parentLevelOf } from '../place-groups';
import { valueOf } from '../../../core/stores/resource-value';
import { lowerFirst } from '../../../core/i18n/text';
import { sameNeeds, ViewContext, ViewNeed } from '../../../shared/analytics/value-view';
import {
  perCapitaNeeds,
  perCapitaOption,
  PerCapitaView,
} from '../../../shared/analytics/value-view-per-capita';
import { matchUnavailable } from './groups-match-texts';
import { capitaUnavailable, GROUPING_LABELS, regionLabel, withinUnavailable } from './groups-texts';

/** The value view "per inhabitant" in the URL (`gvalues=capita`). */
export const CAPITA = 'capita';

/** Groupings that are not an indicator. */
type FixedGrouping = 'region' | 'size' | 'urban';

export interface GroupingChoice {
  readonly value: string;
  readonly label: string;
  readonly kind: FixedGrouping | 'category';
}

/** The query parameters of the Groups tab, as the router binds them to the panel's inputs. */
export interface GroupsLink {
  readonly gind: Signal<string | undefined>;
  readonly gperiod: Signal<string | undefined>;
  readonly glevel: Signal<string | undefined>;
  readonly gby: Signal<string | undefined>;
  readonly gbyperiod: Signal<string | undefined>;
  readonly gvalues: Signal<string | undefined>;
  readonly gwithin: Signal<string | undefined>;
  readonly gmatch: Signal<string | undefined>;
}

/**
 * What the Groups tab asks for: the indicator, level, period, value view, grouping and "compare within the same size
 * band", each judged against the link (`choice.rejected` says what could not be used) and kept as the user changes
 * it, with the observations of the indicator and of the grouping indicator. The panel connects its inputs once.
 */
@Injectable()
export class GroupsSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly config = inject(APP_CONFIG);
  private inputs: GroupsLink | null = null;

  connect(inputs: GroupsLink): void {
    this.inputs = inputs;
  }

  /** The link's parameters. */
  get link(): GroupsLink {
    if (!this.inputs) {
      throw new Error('GroupsSelection is read before the panel connected its inputs');
    }
    return this.inputs;
  }

  /** Every catalog level with at least three places, coarse first. */
  readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_GROUP_PLACES);
  });
  /** Indicators offered: the axis candidates (no categorical one: its codes are not quantities). */
  readonly indicatorGroups = computed(() =>
    groupIndicators(this.catalog.indicatorOptions().filter(inGroups), this.comparableLevels()),
  );
  readonly keys = computed(() =>
    this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value)),
  );
  readonly indicatorChoice = computed(() => {
    const featured = this.catalog.featured();
    const ordered = featuredFirst(
      this.keys(),
      [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])],
      (k) => this.catalog.indicatorOption(parseIndicatorKey(k)),
    );
    // A population split by population bands says nothing: the default is the first featured one that is not.
    const fallback =
      ordered.find((k) => {
        const o = this.catalog.indicatorOption(parseIndicatorKey(k));
        return !!o && !isDenominator(o.indicator);
      }) ??
      ordered[0] ??
      null;
    return resolveChoice(this.link.gind(), this.keys(), fallback);
  });
  readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  readonly indicator = computed(() => this.option()?.indicator);

  /** Levels the indicator is published at, among those with enough places. */
  readonly levels = computed(() => {
    const own = this.option()?.dataset.geoLevels ?? [];
    return this.comparableLevels().filter((l) => own.includes(l));
  });
  readonly levelChoice = computed(() => {
    const levels = this.levels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    return resolveChoice(
      this.link.glevel(),
      levels,
      coarse && levels.includes(coarse) ? coarse : (levels[0] ?? null),
    );
  });
  readonly level = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  readonly levelOptions = computed(() =>
    this.levels().map((id) => ({ id, label: this.catalog.levelName(id) })),
  );
  readonly levelNoun = computed(() => lowerFirst(this.catalog.levelName(this.level())));
  readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));

  // ---- Period and values ----

  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, latest first. */
  readonly periods = computed(() => this.periodsOf(valueOf(this.outline), this.option()));
  readonly periodChoice = computed(() => {
    const periods = this.periods();
    return this.outline.error()
      ? { value: this.link.gperiod() ?? null, rejected: null }
      : resolveChoice(
          this.link.gperiod(),
          periods,
          defaultPeriod(periods, this.indicator(), periods[0]) ?? null,
        );
  });
  readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });

  /** What the value views see (ADR-0030): the indicator, level and period. */
  readonly context = computed<ViewContext | null>(() => {
    const option = this.option();
    const level = this.level();
    const period = this.period();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.periods(),
          datasets: this.catalog.datasets(),
        }
      : null;
  });
  /** "Per inhabitant" as Explore offers it: totals only, with the level's best population (ADR-0057). */
  readonly capitaOption = computed(() => {
    const context = this.context();
    return context ? perCapitaOption(context) : null;
  });
  readonly valuesChoice = computed<Choice<string>>(() => {
    const raw = this.link.gvalues();
    if (!raw) {
      return { value: null, rejected: null };
    }
    // Before the indicator's periods are known the option cannot be judged: keep the request.
    if (!this.period() && !this.outline.error()) {
      return { value: raw === CAPITA ? CAPITA : null, rejected: null };
    }
    return raw === CAPITA && this.capitaOption()
      ? { value: CAPITA, rejected: null }
      : { value: null, rejected: raw };
  });
  readonly capitaOn = linkedSignal<boolean>(() => this.valuesChoice().value === CAPITA);
  readonly capitaReason = computed(() =>
    this.capitaOption() ? null : capitaUnavailable(this.levelNoun()),
  );
  readonly capitaView = computed<PerCapitaView | null>(() => {
    const option = this.capitaOption();
    return this.capitaOn() && option ? (option.view as PerCapitaView) : null;
  });
  readonly capitaNeeds = computed<readonly ViewNeed[]>(
    () => {
      const view = this.capitaView();
      const context = this.context();
      return view && context ? perCapitaNeeds(view, context) : [];
    },
    { equal: sameNeeds },
  );
  readonly extra = rxResource({
    params: () => this.capitaNeeds(),
    stream: ({ params }) => this.observations.viewInputs(params),
  });

  // ---- Grouping ----

  /** The level of the places' parents (counties for municipalities, regions for counties); null: none. */
  readonly parentLevel = computed(() =>
    parentLevelOf(
      this.places().map((p) => p.id),
      (id) => this.geography.entity(id),
      this.catalog.country()?.levels.map((l) => l.id) ?? [],
    ),
  );
  /**
   * The level inside whose places similar places are looked for: the parents, when they nest directly (counties for
   * municipalities). A region holds too few counties of one size fifth to compare them with, so counties have none.
   */
  readonly matchParentLevel = computed(() => {
    const level = this.parentLevel();
    return this.places().some((p) => this.geography.entity(p.parentId)?.level === level)
      ? level
      : null;
  });
  /** The population that sizes the places at the level, for the indicator's period (ADR-0057). */
  readonly sizeOption = computed(() =>
    this.catalog.indicatorOption(
      populationIndicator(
        this.catalog.datasets(),
        this.geography.countryCode,
        this.level(),
        this.period(),
      ),
    ),
  );
  readonly hasUrban = computed(() => {
    const places = this.places();
    return places.some((p) => p.urban === true) && places.some((p) => p.urban === false);
  });
  /** Categorical indicators published at the level that may go with the indicator (ADR-0048 forbidden pairs). */
  readonly categoryOptions = computed<IndicatorOption[]>(() => {
    const level = this.level();
    const indicator = this.indicator();
    return level
      ? this.catalog
          .indicatorOptions()
          .filter(
            (o) =>
              isCategorical(o.indicator) &&
              o.dataset.countryCode === this.geography.countryCode &&
              o.dataset.geoLevels.includes(level) &&
              !isForbiddenPair(indicator, o.indicator),
          )
      : [];
  });
  readonly groupingChoices = computed<GroupingChoice[]>(() => {
    const parent = this.parentLevel();
    return [
      ...(parent
        ? [
            {
              value: 'region',
              label: regionLabel(this.catalog.levelName(parent)),
              kind: 'region' as const,
            },
          ]
        : []),
      ...(this.sizeOption()
        ? [{ value: 'size', label: GROUPING_LABELS.size, kind: 'size' as const }]
        : []),
      ...(this.hasUrban()
        ? [{ value: 'urban', label: GROUPING_LABELS.urban, kind: 'urban' as const }]
        : []),
      ...this.categoryOptions().map((o) => ({
        value: o.key,
        label: o.indicator.name,
        kind: 'category' as const,
      })),
    ];
  });
  readonly byChoice = computed(() => {
    const choices = this.groupingChoices().map((c) => c.value);
    return resolveChoice(this.link.gby(), choices, choices[0] ?? null);
  });
  readonly by = linkedSignal<string | null>(() => this.byChoice().value);
  readonly byKind = computed(
    () => this.groupingChoices().find((c) => c.value === this.by())?.kind ?? null,
  );
  readonly byOption = computed(() =>
    this.byKind() === 'category'
      ? this.catalog.indicatorOption(parseIndicatorKey(this.by() ?? ''))
      : undefined,
  );
  readonly byOutline = rxResource({
    params: () => this.byOption()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  readonly byPeriods = computed(() => this.periodsOf(valueOf(this.byOutline), this.byOption()));
  readonly byPeriodChoice = computed<Choice<string>>(() => {
    if (this.byKind() !== 'category') {
      return { value: null, rejected: null };
    }
    const periods = this.byPeriods();
    if (this.byOutline.error()) {
      return { value: this.link.gbyperiod() ?? null, rejected: null };
    }
    // The grouping in force at the value's time: its latest period in or before the value's year, else its latest.
    const year = this.period() ? yearOf(this.period()!) : null;
    const fallback =
      (year ? periods.find((p) => yearOf(p) <= year) : undefined) ?? periods[0] ?? null;
    return resolveChoice(this.link.gbyperiod(), periods, fallback);
  });
  readonly byPeriod = linkedSignal<string | null>(() => this.byPeriodChoice().value);
  readonly byPeriodOptions = computed(() =>
    this.byPeriods().map((p) => ({ value: p, label: formatPeriod(p) })),
  );
  readonly byRequest = computed(
    () => yearsRequest(valueOf(this.byOutline), this.byOption()?.dataset.id, [this.byPeriod()]),
    { equal: sameYearsRequest },
  );
  readonly byIndex = rxResource({
    params: () => this.byRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  // ---- Within the same size band ----

  readonly withinReason = computed<string | null>(() =>
    this.byKind() === 'size'
      ? withinUnavailable('size', this.levelNoun())
      : this.sizeOption()
        ? null
        : withinUnavailable('population', this.levelNoun()),
  );
  readonly withinChoice = computed<Choice<string>>(() => {
    const raw = this.link.gwithin();
    if (!raw) {
      return { value: null, rejected: null };
    }
    return raw === ON && this.withinReason() === null
      ? { value: ON, rejected: null }
      : { value: null, rejected: raw };
  });
  readonly withinOn = linkedSignal<boolean>(() => this.withinChoice().value === ON);
  readonly withinActive = computed(() => this.withinOn() && this.withinReason() === null);
  readonly withinHint = this.withinReason;

  // ---- Compared with similar places nearby (same parent and size fifth, other groups) ----

  readonly matchReason = computed<string | null>(() =>
    this.byKind() === 'size'
      ? matchUnavailable('size', this.levelNoun())
      : this.byKind() === 'region'
        ? matchUnavailable('region', this.levelNoun())
        : this.sizeOption()
          ? null
          : matchUnavailable('population', this.levelNoun()),
  );
  readonly matchChoice = computed<Choice<string>>(() => {
    const raw = this.link.gmatch();
    if (!raw) {
      return { value: null, rejected: null };
    }
    return raw === ON && this.matchReason() === null
      ? { value: ON, rejected: null }
      : { value: null, rejected: raw };
  });
  readonly matchOn = linkedSignal<boolean>(() => this.matchChoice().value === ON);
  readonly matchActive = computed(() => this.matchOn() && this.matchReason() === null);

  periodsOf(outline: DatasetOutline | undefined, option: IndicatorOption | undefined): string[] {
    const level = this.level();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  }
}
