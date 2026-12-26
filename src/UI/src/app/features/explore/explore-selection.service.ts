import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { CatalogStore, IndicatorOption } from '../../core/stores/catalog-store.service';
import { ContentStore } from '../../core/stores/content-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { sortByCategoryTree } from '../../core/stores/category-tree';
import { sameYearsRequest, yearsRequest } from '../../shared/analytics/dataset-outline';
import { ExploreTab, parseTab, pickPeriod } from '../../shared/url/explore-url-state';
import { groupIndicators, IndicatorGroup } from '../../shared/indicators/indicator-groups';
import { defaultPeriod, KindOf } from '../../core/data/indicator-kind';
import {
  chooseMapLevel,
  defaultMapKey,
  defaultMapLevel,
  idsByLevel,
  levelsWithValues,
  mapLevels,
} from '../../shared/map/map-levels';
import { valueOf } from '../../core/stores/resource-value';
import { formatPeriod } from '../../core/i18n/format';
import { ExploreQuery } from './explore-query.service';

/**
 * What the Explore page shows: the category, indicator, map level, period, place and drill-down tab, each taken from
 * the link and then kept as the user changes it, with the observations of the indicator at that level and period.
 * Boundary levels and their names come from the catalog, never from here.
 */
@Injectable()
export class ExploreSelection {
  private readonly catalog = inject(CatalogStore);
  private readonly content = inject(ContentStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly query = inject(ExploreQuery);

  /** Levels with published boundaries, coarse first. */
  readonly boundaryLevels = this.catalog.boundaryLevels;
  /** The drill-down pair (county, municipality) and the levels above it (development regions); ADR-0035. */
  readonly mapLevels = computed(() => mapLevels(this.boundaryLevels()));
  readonly coarseLevel = computed<GeoLevel | null>(() => this.mapLevels().coarse);
  readonly fineLevel = computed<GeoLevel | null>(() => this.mapLevels().fine);

  readonly categories = this.catalog.categoryOptions;
  /** The category the user chose, else the link's (an echo of this page's own write is not taken for the link's). */
  private readonly categoryChoice = linkedSignal<string | undefined, string | null>({
    source: () => this.query.link.category(),
    computation: (now, previous) =>
      !previous || this.query.fromOutside('category', previous.source, now)
        ? (now ?? null)
        : previous.value,
  });
  /** The category filter shown: the chosen one when the catalog has it, else none (all categories). */
  readonly categoryShown = computed(() => {
    const chosen = this.categoryChoice();
    return this.catalog.resolveCategory(chosen);
  });

  /** The indicators of the category shown (and its children); every indicator when none is chosen. */
  readonly categoryOptionsShown = computed(() => {
    const category = this.categoryShown();
    const scope = category ? this.catalog.categoryScope(category) : null;
    return this.catalog
      .indicatorOptions()
      .filter((o) => !scope || scope.includes(o.dataset.category));
  });

  /**
   * The dataset groups in the order of the category tree (ADR-0047). The picker names each group's category itself,
   * after the dataset's title.
   */
  private byCategory(
    groups: readonly IndicatorGroup[],
    options: readonly IndicatorOption[],
  ): IndicatorGroup[] {
    const infos = this.catalog.categoryInfos();
    if (infos.length === 0) {
      return [...groups];
    }
    const categoryOfLabel = new Map(
      options.map((o) => [o.dataset.title, o.dataset.category] as const),
    );
    return sortByCategoryTree(groups, (g) => categoryOfLabel.get(g.label) ?? '', infos);
  }

  /** Indicators whose dataset has a level with boundaries, grouped by dataset for the picker. */
  readonly indicatorGroups = computed(() => {
    const options = this.categoryOptionsShown();
    const levels = this.boundaryLevels();
    return levels.length > 0 ? this.byCategory(groupIndicators(options, levels), options) : [];
  });

  /** The indicators the picker offers, in its order. */
  readonly mappableKeys = computed(() =>
    this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value)),
  );
  /** The indicator shown when the link names none that can be mapped: the first the country features, else the first offered. */
  readonly defaultKey = computed(() => {
    // The content says which figure leads: waited for, so the map does not open on one and jump to another.
    if (!this.content.settled()) {
      return null;
    }
    const offered = this.mappableKeys();
    const { rankings, kpis } = this.catalog.dashboard();
    const featured = [...rankings, ...kpis]
      .map((f) => `${f.ref.datasetId}/${f.ref.indicatorId}`)
      .filter((key) => offered.includes(key));
    return defaultMapKey(
      [...featured, ...offered],
      (key) => this.catalog.indicatorOption(parseIndicatorKey(key))?.dataset.geoLevels,
      this.mapLevels(),
    );
  });

  readonly indicatorKey = linkedSignal<string | null>(() => {
    const link = this.query.link;
    const fromQuery =
      link.dataset() && link.indicator() ? `${link.dataset()}/${link.indicator()}` : null;
    return fromQuery && this.mappableKeys().includes(fromQuery) ? fromQuery : this.defaultKey();
  });

  readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  readonly sources = computed(() => this.catalog.sources(this.option()?.dataset.sourceIds ?? []));

  /** Which periods the indicator has per level; for a dataset published per year, without loading its rows. */
  readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly idsByLevel = computed(() => idsByLevel(this.geography.entities()));
  /**
   * The levels with boundaries where the indicator itself has values, coarse first (its dataset may have more);
   * undefined until the outline and the places have loaded, empty when one of them failed.
   */
  private readonly levelsWithValues = computed<readonly GeoLevel[] | undefined>(
    () => {
      if (this.outline.error() || this.geography.resource.error()) {
        return [];
      }
      const outline = valueOf(this.outline);
      const option = this.option();
      if (
        !outline ||
        !option ||
        outline.datasetId !== option.dataset.id ||
        this.idsByLevel().size === 0
      ) {
        return undefined;
      }
      const levels = this.boundaryLevels().filter((l) => option.dataset.geoLevels.includes(l));
      return levelsWithValues(outline, option.indicator.id, levels, this.idsByLevel());
    },
    { equal: (a, b) => a === b || (!!a && !!b && a.join() === b.join()) },
  );
  /** The levels the switch offers: the indicator's own, the dataset's until they are known. */
  private readonly offeredLevels = computed<readonly GeoLevel[] | undefined>(() => {
    const own = this.levelsWithValues();
    return own?.length ? own : this.option()?.dataset.geoLevels;
  });

  /** Whether the indicator has values at the fine level, so it can be mapped by municipality. */
  readonly fineAvailable = computed(() => {
    const fine = this.fineLevel();
    return !!fine && (this.offeredLevels()?.includes(fine) ?? false);
  });

  /** The level the link names, then the one chosen with the switch; an echo of this page's own write is neither. */
  private readonly askedLevel = linkedSignal<string | undefined, string | null>({
    source: () => this.query.link.level(),
    computation: (now, previous) =>
      !previous || this.query.fromOutside('level', previous.source, now)
        ? (now ?? null)
        : previous.value,
  });
  private readonly levelChoice = computed(() =>
    chooseMapLevel(
      this.mapLevels(),
      this.boundaryLevels().find((l) => l === this.askedLevel()) ?? null,
      this.option()?.dataset.geoLevels,
      this.levelsWithValues(),
    ),
  );
  /** The level asked for when the dataset has it; else the default among those where the indicator has values. */
  readonly mapLevel = computed<GeoLevel | null>(() => this.levelChoice().level);
  /** False while the indicator's own levels, still loading, may change {@link mapLevel}. */
  readonly levelSettled = computed(() => this.levelChoice().settled);
  /** For a level that was asked for and has no values of the indicator: the level to show instead. */
  readonly levelInstead = computed<GeoLevel | null>(() => {
    const own = this.levelsWithValues();
    const level = this.mapLevel();
    return own?.length && level && !own.includes(level)
      ? defaultMapLevel(this.mapLevels(), own)
      : null;
  });
  readonly isFine = computed(() => !!this.fineLevel() && this.mapLevel() === this.fineLevel());
  readonly levelOptions = computed(() => {
    const levels = this.offeredLevels() ?? [this.coarseLevel()];
    return this.boundaryLevels().map((id) => ({
      id,
      label: this.levelName(id),
      disabled: !levels.includes(id),
    }));
  });
  /** Municipality values inside the selected county (county map), when the indicator has them. */
  readonly hasUatData = computed(
    () => this.fineAvailable() && this.mapLevel() === this.coarseLevel(),
  );

  /** Places drawn on the map (counties or municipalities). */
  readonly places = computed(() => {
    const level = this.mapLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  readonly placeIds = computed(() => new Set(this.places().map((c) => c.id)));

  readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.mapLevel();
    if (!outline || !option || !level || outline.datasetId !== option.dataset.id) {
      return [];
    }
    return outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse();
  });
  readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /**
   * The period mapped: the link's (`period`) when the indicator has it, else the one chosen before (kept when switching
   * indicators if it exists there), else the latest.
   */
  readonly selectedPeriod = linkedSignal<
    {
      readonly periods: string[];
      readonly linked: string | undefined;
      readonly indicator: KindOf | undefined;
    },
    string | undefined
  >({
    source: () => ({
      periods: this.periods(),
      linked: this.query.link.period(),
      indicator: this.option()?.indicator,
    }),
    computation: (now, previous) =>
      pickPeriod(
        now.periods,
        now.linked,
        previous?.value,
        !previous || this.query.fromOutside('period', previous.source.linked, now.linked),
        // A modelled indicator opens on the period containing this year, not 2100 (ADR-0041).
        defaultPeriod(now.periods, now.indicator, now.periods[0]),
      ),
  });

  /** The observations of the shown period's year (all of a one-file dataset; ADR-0009 amendment). */
  private readonly indexRequest = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.selectedPeriod()]),
    { equal: sameYearsRequest },
  );
  readonly index = rxResource({
    params: () => this.indexRequest(),
    stream: ({ params }) => this.observations.request(params),
  });

  /** The place the link names (`place`; a former id gives its current place, ADR-0023), if the map shows its level. */
  private readonly linkedPlace = computed(() => {
    const entity = this.geography.entity(this.geography.currentId(this.query.link.place()));
    return entity && entity.level === this.mapLevel() ? entity.id : null;
  });

  /** Selected place: the link's, then the user's choice; cleared when the map level changes. */
  readonly selectedId = linkedSignal<
    { readonly level: GeoLevel | null; readonly linked: string | null },
    string | null
  >({
    source: () => ({ level: this.mapLevel(), linked: this.linkedPlace() }),
    computation: (now, previous) =>
      !previous || this.query.fromOutside('place', previous.source.linked, now.linked)
        ? now.linked
        : now.level !== previous.source.level
          ? null
          : previous.value,
  });

  readonly tabShown = linkedSignal<
    {
      readonly id: string | null;
      readonly linked: string | undefined;
      readonly drill: boolean;
    },
    ExploreTab
  >({
    source: () => ({
      id: this.selectedId(),
      linked: this.query.link.tab(),
      drill: this.hasUatData(),
    }),
    // Clearing the selection returns to the county ranking; otherwise the user's tab choice is kept. The link's tab
    // (`tab=uat`) is taken when it changes from outside and when a place appears (the link's place resolves later).
    computation: (now, previous) => {
      if (!now.id || !now.drill) {
        return 'ranking';
      }
      const fromLink =
        !previous ||
        !previous.source.id ||
        !previous.source.drill ||
        this.query.fromOutside('tab', previous.source.linked, now.linked);
      return fromLink ? parseTab(now.linked).tab : previous.value;
    },
  });

  readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );

  levelName(level: GeoLevel | null | undefined): string {
    return this.catalog.levelName(level);
  }

  setLevel(level: GeoLevel): void {
    this.askedLevel.set(level);
  }

  setIndicator(key: string): void {
    this.indicatorKey.set(key);
  }

  /** The category can change the indicator shown (the first of the category when the current one is not in it). */
  setCategory(category: string | null): void {
    this.categoryChoice.set(category);
  }

  selectEntity(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  /** A suggested period (the place has a value there), only if the page offers it. */
  selectPeriod(period: string): void {
    if (this.periods().includes(period)) {
      this.selectedPeriod.set(period);
    }
  }
}
