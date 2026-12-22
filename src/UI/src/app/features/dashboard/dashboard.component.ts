import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { FreshnessStore } from '../../core/stores/freshness-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { headline, rankAt, rankChange } from '../../shared/analytics/insights';
import { isRanked } from '../../shared/indicators/indicator-traits';
import { ObservationIndex } from '../../shared/analytics/observation-index';
import { BarListComponent, BarListItem } from './bar-list/bar-list.component';
import { MyPlacesSectionComponent } from './my-places/my-places-section.component';
import { SavedViewsSectionComponent } from './saved-views/saved-views-section.component';
import { DataChecksTileComponent } from './data-checks-tile/data-checks-tile.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { GeoLevel } from '../../interfaces/geography';
import { KpiCardComponent } from '../../shared/ui/kpi-card/kpi-card.component';
import { SourceChipComponent } from '../../shared/ui/source-chip/source-chip.component';
import { AppLink, datasetLink, exploreLink, placeLink } from '../../shared/url/app-links';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { ScrollHintDirective } from '../../shared/ui/scroll-hint/scroll-hint.directive';
import { StatusTagComponent } from '../../shared/ui/status-tag/status-tag.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import {
  formatCompact,
  formatDate,
  formatDelta,
  shownDelta,
  formatNumber,
  formatPeriod,
  formatUtcDate,
  formatValue,
} from '../../core/i18n/format';
import { categoryIcon, changeIcon } from '../../shared/indicators/data-icons';
import { recentChanges } from '../../core/stores/whats-new';
import { pluralCategory } from '../../core/i18n/locale';
import { listInWords, lowerFirst } from '../../core/i18n/text';
import { defaultMapLevel, mapLevels } from '../../shared/map/map-levels';
import { PERCENT_CHANGE_FORMULA } from '../../shared/analytics/computed-values';
import { categoryTiles } from './dashboard-categories';
import { newestDatasets } from './dashboard-newest';
import {
  loadedLag,
  periodBefore,
  periodsAtAnyLevel,
  TileData,
  tilePeriods,
  TileSpec,
  tileSpecs,
} from './dashboard-periods';
import {
  biggestMovers,
  moverPeriods,
  gapPlaces,
  Mover,
  moverWord,
  showsMovers,
} from '../../shared/analytics/dashboard-movers';
import { valueOf } from '../../core/stores/resource-value';
import { changeFlags, valueFlag, ValueFlag, withFlag } from '../../shared/analytics/flags';
import { coverageGapCodes } from '../../shared/analytics/coverage-gaps';
import {
  AVERAGE_HEADING,
  AVERAGE_LABEL,
  indicatorReference,
  mean,
  referenceScale,
  verdictOf,
} from '../../shared/colour/color-scale';
import {
  CategoryView,
  KpiView,
  MOVERS_LIMIT,
  MoversView,
  NEWEST_LIMIT,
  NewestView,
  RankingView,
  RECENT_LIMIT,
  RecentView,
} from './dashboard-views';
import {
  changeSince,
  changeSubtitle,
  computedChangeSubtitle,
  datasetCount,
  indicatorCount,
  labelledCount,
  leftOutText,
  levelCoverage,
  recentView,
} from './dashboard-text';
import { changeRating, moverIcon, moverText, moverTone, rating } from './dashboard-ratings';
import { MorphLinkDirective } from '../../shared/ui/view-transition/view-transition.directives';
import { PlaceNames } from '../../shared/geography/place-names';

@Component({
  selector: 'lx-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MorphLinkDirective,
    PageHeaderComponent,
    KpiCardComponent,
    BarListComponent,
    ScrollHintDirective,
    StatusTagComponent,
    ViewStateComponent,
    RouterLink,
    MatButton,
    IconComponent,
    DataChecksTileComponent,
    MyPlacesSectionComponent,
    SavedViewsSectionComponent,
    SourceChipComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly freshnessStore = inject(FreshnessStore);
  /**
   * Featured indicators: the country content's (`ContentStore`, ADR-0063), else the catalog's headline indicators
   * (ADR-0029); never named here.
   */
  private readonly featured = computed(() => this.catalog.dashboard());

  protected readonly datasets = this.catalog.datasets;
  protected readonly country = this.catalog.country;
  protected readonly catalogLoading = this.catalog.isLoading;
  protected readonly catalogError = this.catalog.error;
  /** Numbers in the template follow the build's locale (utils/format.ts). */
  protected readonly formatNumber = formatNumber;

  /** What the key figures and rankings read, by featured dataset: which levels' latest periods, compared how far back. */
  private readonly tileSpecs = computed(() =>
    tileSpecs(
      this.featured(),
      // The catalog lists its levels coarse first: the country itself.
      this.catalog.country()?.levels[0]?.id ?? null,
      (id) => this.rankedLevel(id),
      (id) => !!this.catalog.dataset(id),
    ),
  );

  /**
   * Observations of the featured datasets, of a dataset published per year only the years its tiles show; a dataset
   * that fails to load maps to null (shown as missing).
   */
  private readonly indexes = rxResource({
    params: () => (this.tileSpecs().size > 0 ? this.tileSpecs() : undefined),
    stream: ({ params }) => {
      const datasets = [...params];
      return forkJoin(
        datasets.map(([id, specs]) => this.tileData(id, specs).pipe(catchError(() => of(null)))),
      ).pipe(
        map((list) => new Map<string, TileData | null>(datasets.map(([id], i) => [id, list[i]]))),
      );
    },
  });

  private tileData(datasetId: string, specs: readonly TileSpec[]): Observable<TileData> {
    const levels = this.catalog.dataset(datasetId)?.geoLevels ?? [];
    return this.observations.outline(datasetId).pipe(
      switchMap((outline) =>
        this.observations.years(datasetId, tilePeriods(outline, specs, levels)).pipe(
          map((index) => ({
            index,
            periods: (indicatorId: string) =>
              outline.perYear
                ? periodsAtAnyLevel(outline, indicatorId, levels)
                : index.periods(indicatorId),
          })),
        ),
      ),
    );
  }

  protected readonly loadingData = this.indexes.isLoading;

  /**
   * The level a ranking compares: the one its dataset is mapped at by default, the counties for a county dataset even
   * where the catalog also has coarser levels (ADR-0035).
   */
  private rankedLevel(datasetId: string): GeoLevel | null {
    const levels = mapLevels(this.catalog.boundaryLevels());
    return defaultMapLevel(levels, this.catalog.dataset(datasetId)?.geoLevels);
  }

  /** The places of {@link rankedLevel}. */
  private rankedIds(datasetId: string): ReadonlySet<string> {
    const level = this.rankedLevel(datasetId);
    return new Set(level ? this.geography.atLevel(level).map((e) => e.id) : []);
  }

  /** "counties and municipalities": the published boundary levels, coarse first, for the page subtitle. */
  private readonly levelPlurals = computed(() =>
    this.catalog.boundaryLevels().map((l) => lowerFirst(this.catalog.levelPlural(l))),
  );
  protected readonly subtitle = computed(() => {
    const places =
      listInWords(this.levelPlurals()) ||
      $localize`:Stands in for the level names in the dashboard subtitle@@places.dashboard.places:places`;
    return $localize`:Subtitle of the dashboard; places is e.g. counties and municipalities@@places.dashboard.subtitle:Official statistics harmonised to a single geographic reference: explore ${places}:places:, compare trends, and combine indicators.`;
  });

  /**
   * "42 counties", "1 county" (ro "42 de județe", "1 județ"): a level's places counted with the catalog's count forms
   * (ADR-0029). A configured coverage label ("municipalities (UAT)") is a plural noun, so it is used for every count
   * but one.
   */
  private placeCount(level: GeoLevel, count: number): string {
    const label = this.featured().coverageLabels?.[level];
    return label && pluralCategory(count) !== 'one'
      ? labelledCount(count, label)
      : this.catalog.levelCount(level, count);
  }

  /** "Map: Highest GDP per inhabitant": a ranking card's link to the map. */
  protected mapLinkLabel(title: string): string {
    return $localize`:Accessible name of a ranking card's link to the map; title is the card's title@@places.dashboard.mapLinkLabel:Map: ${title}:title:`;
  }

  protected readonly kpis = computed<KpiView[]>(() => {
    const indexes = valueOf(this.indexes);
    const countryId = this.geography.countryCode;
    if (!indexes) {
      return [];
    }
    return this.featured().kpis.flatMap((spec) => {
      const option = this.catalog.indicatorOption(spec.ref);
      const data = indexes.get(spec.ref.datasetId);
      const index = data?.index;
      const { indicatorId } = spec.ref;
      const h =
        option && data
          ? headline(
              data.index,
              indicatorId,
              countryId,
              loadedLag(data, indicatorId, countryId, spec.lag),
              option.indicator.unit,
            )
          : undefined;
      if (!option || !h || !showsMovers(option.indicator)) {
        return [];
      }
      const unit = option.indicator.unit;
      const value =
        unit === 'percent'
          ? `${formatNumber(h.value, 1)} %`
          : unit === 'persons'
            ? formatCompact(h.value)
            : formatValue(h.value, /^EUR\b/.test(unit) ? 'EUR' : unit, option.indicator.decimals);
      const sources = this.catalog
        .sources(option.dataset.sourceIds)
        .map((s) => s.name)
        .join(', ');
      const flagAt = (period: string | undefined) =>
        period && index
          ? valueFlag(option.dataset, index.flag(spec.ref.indicatorId, countryId, period))
          : null;
      return [
        {
          label: spec.label,
          icon: categoryIcon(option.dataset.category),
          value,
          trend: h.delta === undefined ? null : changeIcon(shownDelta(h.delta)),
          flag: flagAt(h.period),
          // The compared value's flag follows its period: "+3.2 % vs 2015 (estimated)".
          delta:
            h.delta === undefined
              ? ''
              : withFlag(
                  changeSince(formatDelta(h.delta, h.deltaKind), formatPeriod(h.comparePeriod)),
                  flagAt(h.comparePeriod),
                ),
          caption: `${this.country()?.name ?? countryId} · ${formatPeriod(h.period)} · ${sources}`,
          sources: this.catalog.sources(option.dataset.sourceIds),
          datasetId: spec.ref.datasetId,
          indicatorId: spec.ref.indicatorId,
        },
      ];
    });
  });

  protected readonly coverage = computed(() => {
    const datasets = this.datasets();
    return {
      datasets: datasetCount(datasets.length),
      indicators: indicatorCount(datasets.reduce((n, d) => n + d.indicators.length, 0)),
      /** "42 counties · 3,181 municipalities (UAT)": places per published boundary level, coarse first. */
      places: this.catalog
        .boundaryLevels()
        .map((l) => this.placeCount(l, this.geography.atLevel(l).length))
        .join(' · '),
    };
  });

  protected readonly rankings = computed<RankingView[]>(() => {
    const indexes = valueOf(this.indexes);
    if (!indexes) {
      return [];
    }
    return this.featured().rankings.flatMap((spec) => {
      const places = this.rankedIds(spec.ref.datasetId);
      const option = this.catalog.indicatorOption(spec.ref);
      const data = indexes.get(spec.ref.datasetId);
      const index = data?.index;
      const period = index?.latestPeriod(spec.ref.indicatorId, places);
      // No "highest" list of sensitive or categorical values (ADR-0048).
      if (!option || !index || !period || !isRanked(option.indicator)) {
        return [];
      }
      const link = { dataset: spec.ref.datasetId, indicator: spec.ref.indicatorId };
      const flagOf = (geoId: string, at: string) =>
        valueFlag(option.dataset, index.flag(spec.ref.indicatorId, geoId, at));
      if (spec.mode === 'value') {
        // Coverage gaps ("none mapped", ADR-0027) are not measured values: never listed as a real low or high.
        const all = rankAt(
          index,
          spec.ref.indicatorId,
          period,
          places,
          undefined,
          coverageGapCodes(option.dataset),
        );
        const ranked = all.slice(0, 5);
        // Bars take the map's colours: against the national value of a rate, else the average of every place.
        const rate = rating(
          all.map((r) => r.value),
          indicatorReference(
            all.map((r) => r.value),
            option.indicator,
            {
              value: index.value(spec.ref.indicatorId, this.geography.countryCode, period),
              label: this.country()?.name ?? this.geography.countryCode,
            },
            period,
          ),
        );
        return [
          {
            title: spec.title,
            subtitle: `${option.indicator.name}, ${formatPeriod(period)}`,
            link,
            sources: this.catalog.sources(option.dataset.sourceIds),
            items: ranked.map((r) => ({
              id: r.geoId,
              label: this.placeNames.name(r.geoId),
              link: placeLink(r.geoId),
              value: r.value,
              display: formatValue(r.value, option.indicator.unit, option.indicator.decimals),
              flags: [flagOf(r.geoId, period)].filter((f): f is ValueFlag => f !== null),
              ...(rate ? { rating: rate(r.value) } : {}),
            })),
          },
        ];
      }
      const from = periodBefore(data.periods(spec.ref.indicatorId), period, spec.lag ?? 1);
      if (!from) {
        return [];
      }
      const ranked = rankChange(index, spec.ref.indicatorId, from, period, places);
      const selected = spec.mode === 'growth' ? ranked.slice(0, 5) : ranked.slice(-5).reverse();
      // A change is coloured against the average change of every place (green above, yellow below without a
      // direction; with one, better/worse: a rising unemployment rate is worse).
      const changes = ranked.map((r) => r.value);
      const average = mean(changes);
      const rateChange = rating(
        changes,
        average === undefined
          ? undefined
          : {
              value: average,
              label: AVERAGE_LABEL,
              heading: AVERAGE_HEADING,
              direction: option.indicator.direction ?? 'higher-is-better',
              sense: option.indicator.direction ? 'better' : 'above',
            },
      );
      return [
        {
          title: spec.title,
          subtitle: changeSubtitle(option.indicator.name, formatPeriod(from), formatPeriod(period)),
          link,
          sources: this.catalog.sources(option.dataset.sourceIds),
          items: selected.map((r) => ({
            id: r.geoId,
            label: this.placeNames.name(r.geoId),
            link: placeLink(r.geoId),
            value: Math.abs(r.value),
            display: formatDelta(r.value, '%'),
            flags: changeFlags(
              { period: formatPeriod(from), flag: flagOf(r.geoId, from) },
              { period: formatPeriod(period), flag: flagOf(r.geoId, period) },
            ),
            ...(rateChange
              ? { rating: changeRating(r.value, rateChange(r.value), !option.indicator.direction) }
              : {}),
          })),
        },
      ];
    });
  });

  /** One tile per catalog category (counts, latest period and levels all from the catalog). */
  protected readonly categories = computed<CategoryView[]>(() => {
    const levels = this.catalog.boundaryLevels();
    return categoryTiles(this.datasets(), levels, this.catalog.categoryInfos()).map((t) => ({
      id: t.id,
      icon: categoryIcon(t.id),
      name: this.catalog.categoryName(t.id),
      datasets: datasetCount(t.datasets),
      indicators: indicatorCount(t.indicators),
      latest: t.latestPeriod ? formatPeriod(t.latestPeriod) : null,
      modelled: t.modelled,
      levels: t.levels.map((l) =>
        levelCoverage(this.catalog.levelPlural(l.level), l.datasets, t.datasets),
      ),
    }));
  });

  protected readonly newest = computed<NewestView[]>(() =>
    newestDatasets(this.datasets(), NEWEST_LIMIT).map((d) => ({
      id: d.id,
      title: d.title,
      date: formatUtcDate(d.date),
      iso: d.date,
      sources: this.catalog.sources(this.catalog.dataset(d.id)?.sourceIds ?? []),
    })),
  );

  /**
   * The featured indicators with two periods in the catalog, each once: the latest period is compared with the one
   * before, or for a monthly or quarterly indicator with the same month or quarter a year earlier (`moverPeriods`).
   */
  private readonly moverSpecs = computed(() => {
    const seen = new Set<string>();
    return [...this.featured().kpis, ...this.featured().rankings].flatMap((spec) => {
      const key = `${spec.ref.datasetId}/${spec.ref.indicatorId}`;
      const option = this.catalog.indicatorOption(spec.ref);
      const periods = option ? moverPeriods(option.dataset.periods) : null;
      if (seen.has(key) || !option || !periods || !showsMovers(option.indicator)) {
        return [];
      }
      seen.add(key);
      return [{ key, ref: spec.ref, option, ...periods }];
    });
  });

  /** Only the two periods of each featured dataset are loaded (a year file each for a dataset published by year). */
  private readonly moverData = rxResource({
    params: () => {
      const specs = this.moverSpecs();
      return specs.length > 0 ? specs : undefined;
    },
    stream: ({ params: specs }) => {
      const datasets = [...new Set(specs.map((s) => s.ref.datasetId))];
      return forkJoin(
        datasets.map((id) => {
          const periods = specs
            .filter((s) => s.ref.datasetId === id)
            .flatMap((s) => [s.from, s.to]);
          return this.observations.years(id, periods).pipe(catchError(() => of(null)));
        }),
      ).pipe(
        map(
          (list) =>
            new Map<string, ObservationIndex | null>(datasets.map((id, i) => [id, list[i]])),
        ),
      );
    },
  });

  protected readonly moversLoading = this.moverData.isLoading;

  /** Biggest movers of each featured indicator between its `moverPeriods`, at the coarse map level. */
  protected readonly movers = computed<MoversView[]>(() => {
    const data = valueOf(this.moverData);
    if (!data) {
      return [];
    }
    return this.moverSpecs().flatMap((spec) => {
      const index = data.get(spec.ref.datasetId);
      if (!index) {
        return [];
      }
      const { indicator } = spec.option;
      const dataset = spec.option.dataset;
      const places = this.rankedIds(dataset.id);
      const from = index.valuesAt(indicator.id, spec.from, places);
      const to = index.valuesAt(indicator.id, spec.to, places);
      const flagAt = (geoId: string, at: string) => index.flag(indicator.id, geoId, at);
      const skip = gapPlaces(places, [spec.from, spec.to], flagAt, coverageGapCodes(dataset));
      const result = biggestMovers(from, to, skip, MOVERS_LIMIT);
      if (result.up.length === 0 && result.down.length === 0) {
        return [];
      }
      const shown = [...result.up, ...result.down];
      const scale = referenceScale(
        shown.map((m) => m.change),
        {
          value: 0,
          label: '',
          direction: indicator.direction ?? 'higher-is-better',
          sense: indicator.direction ? 'better' : 'above',
        },
      );
      const item = (m: Mover): BarListItem => {
        const word = moverWord(m.change, indicator.direction);
        const flag = (at: string) => valueFlag(dataset, flagAt(m.geoId, at));
        return {
          id: m.geoId,
          label: this.placeNames.name(m.geoId),
          link: placeLink(m.geoId),
          value: Math.abs(m.change),
          display: formatDelta(m.change, '%'),
          flags: changeFlags(
            { period: formatPeriod(spec.from), flag: flag(spec.from) },
            { period: formatPeriod(spec.to), flag: flag(spec.to) },
          ),
          rating: {
            color: scale.colorFor(m.change),
            verdict: verdictOf(m.change, 0, indicator.direction ?? 'higher-is-better'),
            text: moverText(word),
            icon: moverIcon(word),
            tone: moverTone(word),
          },
        };
      };
      return [
        {
          key: spec.key,
          title: indicator.name,
          subtitle: computedChangeSubtitle(formatPeriod(spec.from), formatPeriod(spec.to)),
          up: result.up.map(item),
          down: result.down.map(item),
          leftOut: leftOutText(result.missing, result.nonPositiveBase),
          link: { dataset: dataset.id, indicator: indicator.id },
          sources: this.catalog.sources(dataset.sourceIds),
        },
      ];
    });
  });

  protected readonly formula = PERCENT_CHANGE_FORMULA;

  /** The map link of a card: Explore with the card's indicator. */
  protected exploreOf(link: { readonly dataset: string; readonly indicator: string }): AppLink {
    return exploreLink({ datasetId: link.dataset, indicatorId: link.indicator });
  }

  /** The place names of a bar list, each linked to its place page. */
  protected datasetOf(id: string): AppLink {
    return datasetLink(id);
  }

  constructor() {
    this.freshnessStore.loadChangelog();
  }

  /** Whether the "Recently changed" card reads the changelog (else the versions' dates; ADR-0034 amendment). */
  protected readonly recentFromChangelog = computed(
    () => !!this.freshnessStore.changelog()?.entries.length,
  );

  /** The newest changes, each dataset or layer once; null while the changelog loads. */
  protected readonly recent = computed<RecentView[] | null>(() =>
    this.freshnessStore.changelogSettled()
      ? recentChanges(
          this.datasets(),
          this.catalog.overlays(),
          this.freshnessStore.changelog(),
          RECENT_LIMIT,
        ).map((c) =>
          recentView(
            c,
            c.kind === 'overlay'
              ? []
              : this.catalog.sources(this.catalog.dataset(c.id)?.sourceIds ?? []),
          ),
        )
      : null,
  );

  protected readonly freshness = computed(() =>
    this.datasets().map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      latest: formatPeriod(d.periods.at(-1)),
      retrieved: formatDate(d.provenance.retrievedAt),
    })),
  );
}
