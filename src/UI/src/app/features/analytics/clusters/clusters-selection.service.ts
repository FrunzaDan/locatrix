import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { indicatorKey, IndicatorOption, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ContentStore } from '../../../core/stores/content-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { settledFor, valueOf } from '../../../core/stores/resource-value';
import { splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import {
  localMoran,
  moransI,
  mulberry32,
  seedOf,
  SIGNIFICANCE_LEVELS,
  SignificanceLevel,
} from '../../../shared/analytics/morans';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import {
  featuredFirst,
  groupIndicators,
  rankedFirst,
} from '../../../shared/indicators/indicator-groups';
import { inClusters, MIN_CLUSTER_PLACES } from '../../../shared/analytics/analytics-questions';
import { Choice, resolveChoice } from '../analytics-url-state';
import { ClustersUrlState } from '../clusters-url-state';
import { exampleCards } from '../example-gallery/example-cards';
import {
  availableClustersTemplates,
  clustersTemplateParams,
  shownClustersExample,
} from './clusters-templates';

/** The query parameters of the Clusters tab, as the router binds them to the panel's inputs. */
export interface ClustersLink {
  readonly clind: Signal<string | undefined>;
  readonly cllevel: Signal<string | undefined>;
  readonly clperiod: Signal<string | undefined>;
  readonly clp: Signal<string | undefined>;
}

/**
 * What the Clusters tab asks for (ADR-0086): the level (one with boundaries and at least {@link MIN_CLUSTER_PLACES}
 * places), its clusters file (neighbours and the build's global Moran's I of every tested indicator), the indicator
 * (any numeric one published at the level; categorical ones never), its period and the significance of the local
 * clusters, each judged against the link and kept as the reader changes it; then the values, the global statistic and
 * the local clusters, computed in the browser with permutations seeded by the view.
 */
@Injectable()
export class ClustersSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private inputs: ClustersLink | null = null;

  connect(inputs: ClustersLink): void {
    this.inputs = inputs;
    this.content.loadExamples();
  }

  get link(): ClustersLink {
    if (!this.inputs) {
      throw new Error('ClustersSelection is read before the panel connected its inputs');
    }
    return this.inputs;
  }

  // ---- Levels ----

  /** Levels with boundaries (neighbours come from polygons) and enough places, coarse first. */
  readonly eligibleLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    const bounded = new Set(this.catalog.boundaryLevels());
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => bounded.has(l) && (counts.get(l) ?? 0) >= MIN_CLUSTER_PLACES);
  });
  /** Numeric indicators (never categorical codes, ADR-0048; band bounds not on their own) at an eligible level. */
  private readonly candidates = computed<readonly IndicatorOption[]>(() => {
    const levels = this.eligibleLevels();
    return this.catalog
      .indicatorOptions()
      .filter((o) => inClusters(o) && o.dataset.geoLevels.some((l) => levels.includes(l)));
  });
  /** The country's examples the tab can open (ADR-0145); none until they are read. */
  readonly examples = computed(() =>
    availableClustersTemplates(
      this.content.clustersTemplates() ?? [],
      this.candidates(),
      this.eligibleLevels(),
    ),
  );
  /**
   * The example a link without any of the tab's keys opens on: the first one. Undefined while the examples load; null
   * for a link that asks for something, and where there is none (the top of the build's list then).
   */
  readonly opening = computed(() => {
    const { clind, cllevel, clperiod, clp } = this.link;
    if (clind() || cllevel() || clperiod() || clp()) {
      return null;
    }
    return this.content.clustersTemplates() ? (this.examples()[0] ?? null) : undefined;
  });
  /** Whether the example a bare link opens on is still being read. */
  readonly choosing = computed(() => this.opening() === undefined);
  readonly cards = computed(() =>
    exampleCards(
      this.examples(),
      clustersTemplateParams,
      (t) => this.catalog.indicatorOption(t.indicator)?.indicator,
      (l) => this.catalog.levelPlural(l),
    ),
  );
  /** The link's indicator when it is one of the candidates (it narrows the levels). */
  private readonly linkOption = computed(() => {
    const raw = this.link.clind();
    const o = raw ? this.catalog.indicatorOption(parseIndicatorKey(raw)) : undefined;
    return o && this.candidates().some((c) => c.key === o.key) ? o : undefined;
  });
  readonly levelChoice = computed<Choice<GeoLevel>>(() => {
    const opening = this.opening();
    if (opening === undefined) {
      return { value: null, rejected: null };
    }
    const own = this.linkOption()?.dataset.geoLevels;
    const levels = this.eligibleLevels().filter((l) => !own || own.includes(l));
    return resolveChoice(this.link.cllevel(), levels, opening?.level ?? levels[0] ?? null);
  });
  readonly level = linkedSignal<GeoLevel | null>(() => this.levelChoice().value);
  readonly levelNoun = computed(() => lowerFirst(this.catalog.levelName(this.level())));
  /** The level's name as a column heading ("County"). */
  readonly levelHeading = computed(() => this.catalog.levelName(this.level()));
  readonly places = computed(() => {
    const level = this.level();
    return level ? this.geography.atLevel(level) : [];
  });
  readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));

  // ---- The clusters file of the level ----

  readonly file = rxResource({
    params: () => this.level() ?? undefined,
    stream: ({ params }) => this.dataSource.clusters(this.geography.countryCode, params),
  });
  /** The file of the level on screen (undefined while it loads or when it is missing). */
  readonly artifact = computed(() => {
    const file = valueOf(this.file);
    return file && file.level === this.level() ? file : undefined;
  });
  /** Whether the file of the level has loaded or failed. */
  readonly fileSettled = computed(() => !!this.artifact() || !!this.file.error());

  // ---- Indicator ----

  private readonly atLevel = computed(() => {
    const level = this.level();
    return level ? this.candidates().filter((o) => o.dataset.geoLevels.includes(level)) : [];
  });
  readonly indicatorGroups = computed(() => groupIndicators(this.atLevel(), this.level() ?? []));
  readonly keys = computed(() =>
    this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value)),
  );
  readonly indicatorChoice = computed<Choice<string>>(() => {
    const keys = this.keys();
    const requested = this.link.clind();
    if (!this.fileSettled()) {
      // The default comes from the file: wait for it, keeping the link's choice meanwhile.
      return { value: requested && keys.includes(requested) ? requested : null, rejected: null };
    }
    const option = (k: string) => this.catalog.indicatorOption(parseIndicatorKey(k));
    // The top of the build's list, never opening on a sensitive or categorical value while another exists.
    const listed = (this.artifact()?.indicators ?? [])
      .map((e) => indicatorKey({ datasetId: e.datasetId, indicatorId: e.indicatorId }))
      .filter((k) => keys.includes(k));
    const featured = this.catalog.featured();
    const opening = this.opening();
    const example = opening ? indicatorKey(opening.indicator) : null;
    const fallback =
      (example && keys.includes(example) ? example : null) ??
      rankedFirst(listed, option)[0] ??
      featuredFirst(keys, [...(featured?.kpis ?? []), ...(featured?.rankings ?? [])], option)[0] ??
      null;
    return resolveChoice(requested, keys, fallback);
  });
  readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  readonly indicator = computed(() => this.option()?.indicator);
  /** The build's entry for the indicator at the level, when it tested it. */
  readonly fileEntry = computed(() => {
    const o = this.option();
    return o
      ? this.artifact()?.indicators.find(
          (e) => e.datasetId === o.dataset.id && e.indicatorId === o.indicator.id,
        )
      : undefined;
  });

  // ---- Period ----

  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, earliest first; empty until the outline is loaded. */
  readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const o = this.option();
    const level = this.level();
    return outline && o && level && outline.datasetId === o.dataset.id
      ? [...outline.periods(o.indicator.id, level, this.placeIds())]
      : [];
  });
  private readonly periodsKnown = computed(
    () => valueOf(this.outline)?.datasetId === this.option()?.dataset.id || !!this.outline.error(),
  );
  readonly periodChoice = computed<Choice<string>>(() => {
    const periods = this.periods();
    if (!this.periodsKnown() || this.outline.error()) {
      return { value: this.link.clperiod() ?? null, rejected: null };
    }
    const latestFirst = periods.slice().reverse();
    const opening = this.opening();
    const example =
      opening && indicatorKey(opening.indicator) === this.indicatorKey() ? opening.period : null;
    const wanted = example ?? this.fileEntry()?.period;
    const fallback =
      wanted && periods.includes(wanted)
        ? wanted
        : (defaultPeriod(latestFirst, this.indicator(), latestFirst[0]) ?? null);
    return resolveChoice(this.link.clperiod(), periods, fallback);
  });
  readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  readonly periodOptions = computed(() =>
    this.periods()
      .slice()
      .reverse()
      .map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  // ---- Significance of the local clusters ----

  readonly significanceChoice = computed(() =>
    resolveChoice<SignificanceLevel>(this.link.clp(), SIGNIFICANCE_LEVELS, SIGNIFICANCE_LEVELS[0]),
  );
  readonly significance = linkedSignal<SignificanceLevel>(
    () => this.significanceChoice().value ?? SIGNIFICANCE_LEVELS[0],
  );
  readonly alpha = computed(() => Number(this.significance()));

  // ---- The view ----

  readonly state = computed<ClustersUrlState>(() => ({
    indicator: this.indicatorKey(),
    level: this.level(),
    period: this.period(),
    significance: this.significance() === SIGNIFICANCE_LEVELS[0] ? null : this.significance(),
  }));
  /** The example the view is or was changed from, also from a shared link. */
  readonly shown = computed(() => shownClustersExample(this.examples(), this.state()));

  // ---- Values ----

  readonly request = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  /** The period's values at the level, coverage gaps apart (ADR-0027); null until loaded. */
  readonly split = computed(() => {
    const index = valueOf(this.index);
    const o = this.option();
    const period = this.period();
    if (!index || !o || !period || index.datasetId !== o.dataset.id || !index.holds(period)) {
      return null;
    }
    const raw = index.valuesAt(o.indicator.id, period, this.placeIds());
    return splitCoverageGaps(raw, index, o.dataset, o.indicator.id, period);
  });

  // ---- Moran's I ----

  readonly moran = computed(() => {
    const file = this.artifact();
    const split = this.split();
    return file && split
      ? moransI({ ids: file.ids, neighbours: file.neighbours, values: split.measured })
      : null;
  });
  /** The seed of the view's permutations: the same indicator, period and level always draw the same numbers. */
  readonly seedKey = computed(() => `${this.indicatorKey()}|${this.period()}|${this.level()}`);
  readonly local = computed(() => {
    const moran = this.moran();
    return moran ? localMoran(moran, mulberry32(seedOf(this.seedKey()))) : [];
  });

  /** Whether the indicator's observations have loaded (or failed). */
  readonly valuesSettled = computed(() => {
    const id = this.option()?.dataset.id;
    return !id || settledFor(id, this.outline, this.index);
  });
}
