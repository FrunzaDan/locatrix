import { computed, inject, Injectable, linkedSignal, Signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { IndicatorRef, parseIndicatorKey } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import {
  DatasetOutline,
  sameYearsRequest,
  yearsRequest,
} from '../../../shared/analytics/dataset-outline';
import { inGaps } from '../../../shared/analytics/analytics-questions';
import { MIN_INEQUALITY_PLACES, ratioBasis } from '../../../shared/analytics/inequality';
import { defaultPeriod } from '../../../core/data/indicator-kind';
import { formatPeriod } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { valueOf } from '../../../core/stores/resource-value';
import { breaksBetween, changeBreak, startAfter } from '../../../shared/analytics/series-breaks';
import { SeriesBreak } from '../../../shared/analytics/flags';
import { splitCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { isDenominator } from '../../../shared/indicators/indicator-concepts';
import { featuredFirst, groupIndicators } from '../../../shared/indicators/indicator-groups';
import { mapLevels } from '../../../shared/map/map-levels';
import { Choice, ON, resolveChoice } from '../analytics-url-state';
import { populationPeriod } from '../correlation/correlation-options';
import { changeModes, offeredMeasures, sizeControl } from './gaps-measures';
import { periodValues } from './gaps-report';
import {
  loadedRows,
  seriesFile,
  SeriesRows,
  seriesRows,
  seriesWeighting,
  shownPeriods,
} from './gaps-series';
import { CATCH_NEEDS_TWO, GapMeasure } from './gaps-texts';
import { weightNeeds, weightReason, weightSources } from './gaps-weights';

/** The query parameters of the Gaps tab, as the router binds them to the panel's inputs. */
export interface GapsLink {
  readonly gapind: Signal<string | undefined>;
  readonly gaplevel: Signal<string | undefined>;
  readonly gapmeasure: Signal<string | undefined>;
  readonly gapperiod: Signal<string | undefined>;
  readonly gapcatch: Signal<string | undefined>;
  readonly gapfrom: Signal<string | undefined>;
  readonly gapchange: Signal<string | undefined>;
  readonly gapw: Signal<string | undefined>;
}

/**
 * What the Gaps tab asks for: the indicator (ranked ones only), the level, the measure drawn over time, the Lorenz
 * curve's period and the catching-up options, each judged against the link and kept as the reader changes it; the
 * indicator's observations of every period, and for catching up the size control of the build's links (`links.json`).
 */
@Injectable()
export class GapsSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private inputs: GapsLink | null = null;

  connect(inputs: GapsLink): void {
    this.inputs = inputs;
  }

  get link(): GapsLink {
    if (!this.inputs) {
      throw new Error('GapsSelection is read before the panel connected its inputs');
    }
    return this.inputs;
  }

  /** Every catalog level with enough places for fifths, coarse first. */
  readonly comparableLevels = computed<readonly GeoLevel[]>(() => {
    const counts = new Map<GeoLevel, number>();
    for (const e of this.geography.entities()) {
      counts.set(e.level, (counts.get(e.level) ?? 0) + 1);
    }
    return (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => (counts.get(l) ?? 0) >= MIN_INEQUALITY_PLACES);
  });
  /** Ranked indicators only (ADR-0048): sensitive and categorical ones are never offered. */
  readonly indicatorGroups = computed(() =>
    groupIndicators(this.catalog.indicatorOptions().filter(inGaps), this.comparableLevels()),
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
    // The gap between places' populations says little about places: the default is the first featured one that is not.
    const fallback =
      ordered.find((k) => {
        const o = this.catalog.indicatorOption(parseIndicatorKey(k));
        return !!o && !isDenominator(o.indicator);
      }) ??
      ordered[0] ??
      null;
    return resolveChoice(this.link.gapind(), this.keys(), fallback);
  });
  readonly indicatorKey = linkedSignal<string | null>(() => this.indicatorChoice().value);
  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  readonly indicator = computed(() => this.option()?.indicator);
  readonly basis = computed(() => ratioBasis(this.indicator()));

  /** Levels the indicator is published at, among those with enough places. */
  readonly levels = computed(() => {
    const own = this.option()?.dataset.geoLevels ?? [];
    return this.comparableLevels().filter((l) => own.includes(l));
  });
  readonly levelChoice = computed(() => {
    const levels = this.levels();
    const coarse = mapLevels(this.catalog.boundaryLevels()).coarse;
    return resolveChoice(
      this.link.gaplevel(),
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

  // ---- Every period of the indicator ----

  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The indicator's periods at the level, earliest first. */
  readonly periods = computed(() => this.periodsOf(valueOf(this.outline), this.option()));
  // ---- The measures over time from the pipeline's file (wave F3, plan question 4) ----

  /** Whether the indicator's dataset is published per year (its outline says so): only then is a file looked for. */
  private readonly perYear = computed(() => {
    const outline = valueOf(this.outline);
    return !!outline && outline.datasetId === this.option()?.dataset.id && outline.perYear;
  });
  /** The country's index of Gaps series files; idle for a dataset published as one file. */
  readonly seriesIndex = rxResource({
    params: () => (this.perYear() ? this.geography.countryCode : undefined),
    stream: ({ params }) => this.dataSource.gapsSeriesIndex(params),
  });
  private readonly seriesEntry = computed(() =>
    seriesFile(valueOf(this.seriesIndex), this.option()?.dataset, this.level()),
  );
  readonly seriesArtifact = rxResource({
    params: () => this.seriesEntry() ?? undefined,
    stream: ({ params }) => this.dataSource.gapsSeries(params),
  });
  /** The indicator's rows from the file, for exactly the listed periods; null without one (or a file that differs). */
  private readonly fileRows = computed(() =>
    seriesRows(
      valueOf(this.seriesArtifact),
      this.option()?.dataset,
      this.option()?.indicator.id,
      this.level(),
      this.periods(),
    ),
  );
  /** Still looking for the file: no observations are asked for until it is known whether every year is needed. */
  private readonly seriesPending = computed(
    () =>
      this.perYear() &&
      (this.seriesIndex.isLoading() || (!!this.seriesEntry() && this.seriesArtifact.isLoading())),
  );
  /**
   * Weighted by population: every period's weighted measures from the file, when each names the population the tab
   * picks (`seriesWeighting`); null while not weighted or when the file has none or another.
   */
  readonly fileWeighting = computed(() =>
    this.weightActive()
      ? seriesWeighting(
          valueOf(this.seriesArtifact),
          this.option()?.dataset,
          this.option()?.indicator.id,
          this.level(),
          this.periods(),
          this.weightSources(),
        )
      : null,
  );
  /**
   * Whether the measures come from the file: there is one for the dataset version, level, indicator and periods, and,
   * weighted, it holds the weighted measures by the populations the tab picks. A missing, failed or different file
   * quietly falls back to loading every year.
   */
  readonly fromFile = computed(
    () => this.fileRows() !== null && (!this.weightActive() || this.fileWeighting() !== null),
  );
  /** While the file is used, the periods whose values are loaded: the Lorenz curve's, and catching up's start and end. */
  private readonly shown = computed(() =>
    shownPeriods(this.period(), this.catchActive() ? { from: this.from(), end: this.end() } : null),
  );

  /** The observations asked for: every year, or while the file is used only the periods shown (`shownPeriods`). */
  readonly request = computed(
    () =>
      this.seriesPending()
        ? undefined
        : yearsRequest(
            valueOf(this.outline),
            this.option()?.dataset.id,
            this.fromFile() ? this.shown() : this.periods(),
          ),
    { equal: sameYearsRequest },
  );
  readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  /** The loaded periods' measured values at the level (coverage gaps apart, ADR-0027), breaks noted: every period without the file. */
  readonly periodValues = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    return index && option && index.datasetId === option.dataset.id
      ? periodValues(
          index,
          option.dataset,
          option.indicator.id,
          this.periods().filter((p) => index.holds(p)),
          this.placeIds(),
        )
      : [];
  });
  /**
   * Every period's measures and break, and the coverage gaps left out: from the file when it is used, else computed from
   * every period's loaded values.
   */
  readonly rows: Signal<SeriesRows> = computed(() => {
    const file = this.fileRows();
    return this.fromFile() && file ? file : loadedRows(this.periodValues());
  });
  readonly valuesAt = computed(() => new Map(this.periodValues().map((p) => [p.period, p.values])));
  /** Whether a period's values are still loading: while the file is used, only the periods shown are asked for. */
  valuesLoading(period: string | null): boolean {
    return !!period && !this.valuesAt().has(period) && this.index.isLoading();
  }
  /** Whether the periods are known (the outline loaded or failed): before, the link's period choices are kept. */
  private readonly periodsKnown = computed(
    () => valueOf(this.outline)?.datasetId === this.option()?.dataset.id || !!this.outline.error(),
  );

  // ---- The measure over time ----

  readonly measureOptions = computed(() => offeredMeasures(this.basis()));
  readonly measureChoice = computed(() =>
    this.option()
      ? resolveChoice<GapMeasure>(
          this.link.gapmeasure(),
          this.measureOptions(),
          this.measureOptions()[0],
        )
      : { value: null, rejected: null },
  );
  readonly measure = linkedSignal<GapMeasure | null>(() => this.measureChoice().value);

  // ---- The Lorenz curve's period ----

  readonly periodChoice = computed<Choice<string>>(() => {
    const periods = this.periods();
    if (!this.periodsKnown() || this.outline.error()) {
      return { value: this.link.gapperiod() ?? null, rejected: null };
    }
    const latestFirst = periods.slice().reverse();
    return resolveChoice(
      this.link.gapperiod(),
      periods,
      defaultPeriod(latestFirst, this.indicator(), latestFirst[0]) ?? null,
    );
  });
  readonly period = linkedSignal<string | null>(() => this.periodChoice().value);
  readonly periodOptions = computed(() =>
    this.periods()
      .slice()
      .reverse()
      .map((p) => ({ value: p, label: formatPeriod(p) })),
  );

  // ---- Catching up ----

  /** Why the catching-up scatter cannot be opened; null when it can. */
  readonly catchReason = computed(() =>
    this.periodsKnown() && this.periods().length < 2 ? CATCH_NEEDS_TWO : null,
  );
  readonly catchChoice = computed<Choice<string>>(() => {
    const raw = this.link.gapcatch();
    if (!raw) {
      return { value: null, rejected: null };
    }
    return raw === ON && this.catchReason() === null
      ? { value: ON, rejected: null }
      : { value: null, rejected: raw };
  });
  readonly catchOn = linkedSignal<boolean>(() => this.catchChoice().value === ON);
  readonly catchActive = computed(() => this.catchOn() && this.catchReason() === null);
  /** The latest period: the end of every change. */
  readonly end = computed(() => this.periods().at(-1) ?? null);
  readonly fromOptions = computed(() => this.periods().slice(0, -1));
  /** The breaks in the indicator's series, oldest first, once its measures are known. */
  private readonly seriesBreaks = computed<readonly SeriesBreak[]>(
    () =>
      this.rows().rows.flatMap((r) =>
        r.breakFlag ? [{ period: r.summary.period, flag: r.breakFlag }] : [],
      ),
    { equal: (a, b) => a.map((x) => x.period).join() === b.map((x) => x.period).join() },
  );
  /** The latest break between two periods; null when both were measured the same way. */
  lastBreak(from: string, to: string): string | null {
    return breaksBetween(this.seriesBreaks(), from, to).at(-1)?.period ?? null;
  }
  /** The earliest start whose changes cross no break in the series (ADR-0106); null when there is none. */
  private readonly firstStart = computed<string | null>(() => {
    const end = this.end();
    return end ? startAfter(this.seriesBreaks(), end) : null;
  });
  /** Why the changes since the start are not given: the series breaks before the latest period; null when it does not. */
  readonly changeBroken = computed(() => {
    const from = this.from();
    const end = this.end();
    const crossed = from && end ? breaksBetween<SeriesBreak>(this.seriesBreaks(), from, end) : [];
    return from && end && crossed.length > 0 ? changeBreak(crossed, from, end) : null;
  });
  readonly fromChoice = computed<Choice<string>>(() => {
    if (!this.periodsKnown()) {
      return { value: this.link.gapfrom() ?? null, rejected: null };
    }
    const options = this.fromOptions();
    const first = this.firstStart() ?? options[0] ?? null;
    return this.catchOn()
      ? resolveChoice(this.link.gapfrom(), options, first)
      : { value: first, rejected: null };
  });
  readonly from = linkedSignal<string | null>(() => this.fromChoice().value);
  readonly fromSelectOptions = computed(() =>
    this.fromOptions().map((p) => ({ value: p, label: formatPeriod(p) })),
  );
  readonly changeOptions = computed(() => changeModes(this.indicator()));
  readonly changeChoice = computed(() => {
    const options = this.changeOptions();
    return this.catchOn()
      ? resolveChoice(this.link.gapchange(), options, options[0] ?? null)
      : { value: options[0] ?? null, rejected: null };
  });
  readonly change = linkedSignal<'diff' | 'pct' | null>(() => this.changeChoice().value);

  /** The build's links, read for their size control once catching up is open. */
  readonly links = rxResource({
    params: () => (this.catchActive() ? true : undefined),
    stream: () => this.dataSource.links(),
  });
  readonly controlRef = computed<IndicatorRef | null>(() => {
    const side = sizeControl(valueOf(this.links), this.geography.countryCode, this.level());
    return side ? { datasetId: side.datasetId, indicatorId: side.indicatorId } : null;
  });
  readonly controlOption = computed(() => this.catalog.indicatorOption(this.controlRef()));
  readonly controlOutline = rxResource({
    params: () => (this.catchActive() ? this.controlOption()?.dataset.id : undefined),
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The control's period: the latest at or before the start, else its earliest. */
  readonly controlPeriod = computed(() =>
    populationPeriod(
      this.periodsOf(valueOf(this.controlOutline), this.controlOption()),
      this.from(),
    ),
  );
  readonly controlRequest = computed(
    () =>
      yearsRequest(valueOf(this.controlOutline), this.controlOption()?.dataset.id, [
        this.controlPeriod(),
      ]),
    { equal: sameYearsRequest },
  );
  readonly controlIndex = rxResource({
    params: () => (this.catchActive() ? this.controlRequest() : undefined),
    stream: ({ params }) => this.observations.request(params),
  });
  readonly controlValues = computed<ReadonlyMap<string, number> | null>(() => {
    const index = valueOf(this.controlIndex);
    const option = this.controlOption();
    const period = this.controlPeriod();
    return index && option && period && index.datasetId === option.dataset.id && index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.placeIds())
      : null;
  });

  // ---- Weight by population (wave 22) ----

  /** The population of each period's year at the level (`weightSources`); empty until the periods are known. */
  readonly weightSources = computed(() =>
    weightSources(
      this.catalog.datasets(),
      this.geography.countryCode,
      this.level(),
      this.periods(),
    ),
  );
  /** Why the weighting is not offered; null when it is. */
  readonly weightReason = computed(() =>
    this.option() ? weightReason(this.basis(), this.weightSources(), this.periodsKnown()) : null,
  );
  readonly weightChoice = computed<Choice<string>>(() => {
    const raw = this.link.gapw();
    if (!raw) {
      return { value: null, rejected: null };
    }
    return raw === ON && this.weightReason() === null
      ? { value: ON, rejected: null }
      : { value: null, rejected: raw };
  });
  readonly weightOn = linkedSignal<boolean>(() => this.weightChoice().value === ON);
  readonly weightActive = computed(() => this.weightOn() && this.weightReason() === null);
  /** The periods whose populations are loaded: those shown while the file is used (its weighted measures), else every one. */
  private readonly weightPeriods = computed(() =>
    this.fromFile() ? this.shown().filter((p) => this.periods().includes(p)) : this.periods(),
  );
  private readonly weightRequest = computed(
    () => {
      if (!this.weightActive() || this.seriesPending()) {
        return undefined;
      }
      const sources = this.weightSources();
      return weightNeeds(
        new Map(
          this.weightPeriods()
            .filter((p) => sources.has(p))
            .map((p) => [p, sources.get(p)!]),
        ),
      );
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  /** The populations' observations, by dataset id, once the weighting is on. */
  readonly weightIndexes = rxResource({
    params: () => this.weightRequest(),
    stream: ({ params }) => this.observations.viewInputs(params),
  });
  /**
   * Each loaded period's populations at the level (coverage gaps left out); null for a period with no population of its
   * year. While the file is used, only the shown periods are loaded.
   */
  readonly weightsAt = computed(() => {
    const indexes = valueOf(this.weightIndexes);
    const result = new Map<string, ReadonlyMap<string, number> | null>();
    if (!indexes || !this.weightActive()) {
      return result;
    }
    for (const period of this.weightPeriods()) {
      const source = this.weightSources().get(period);
      const index = source ? indexes.get(source.population.dataset.id) : undefined;
      result.set(
        period,
        source && index
          ? splitCoverageGaps(
              index.valuesAt(source.population.indicator.id, source.period, this.placeIds()),
              index,
              source.population.dataset,
              source.population.indicator.id,
              source.period,
            ).measured
          : null,
      );
    }
    return result;
  });

  /** The periods an indicator has at the level, earliest first; empty until its outline is loaded. */
  periodsOf(
    outline: DatasetOutline | undefined,
    option:
      | { readonly dataset: { readonly id: string }; readonly indicator: { readonly id: string } }
      | undefined,
  ): string[] {
    const level = this.level();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? [...outline.periods(option.indicator.id, level, this.placeIds())]
      : [];
  }
}
