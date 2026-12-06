import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { catchError, forkJoin, map, of } from 'rxjs';
import { CatalogStore } from '../../services/catalog-store.service';
import { FreshnessStore } from '../../services/freshness-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { ObservationStore } from '../../services/observation-store.service';
import { headline, laggedPeriod, rankAt, rankChange } from '../../utils/insights';
import { isRanked } from '../../utils/indicator-traits';
import { ObservationIndex } from '../../utils/observation-index';
import { BarListComponent, BarListItem } from '../bar-list/bar-list.component';
import { DataChecksTileComponent } from '../data-checks-tile/data-checks-tile.component';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../../constants/icons.constants';
import { GeoLevel } from '../../interfaces/geography';
import { KpiCardComponent } from '../kpi-card/kpi-card.component';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import { SourceInfo } from '../../interfaces/catalog';
import { AppLink, datasetLink, exploreLink, placeLink } from '../../utils/app-links';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { StatusTagComponent } from '../status-tag/status-tag.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import {
  formatCompact,
  formatDate,
  formatDelta,
  formatNumber,
  formatPeriod,
  formatUtcDate,
  formatValue,
} from '../../utils/format';
import { categoryIcon, changeIcon } from '../../utils/data-icons';
import { recentChangeIcon, relativeDate } from '../../utils/place-motion';
import { recentChanges, RecentChange, RecentChangeKind } from '../../utils/whats-new';
import { pluralCategory } from '../../utils/locale';
import { listInWords, lowerFirst } from '../../utils/text';
import { defaultMapLevel, mapLevels } from '../../utils/map-levels';
import { PERCENT_CHANGE_FORMULA } from '../../utils/computed-values';
import { categoryTiles } from '../../utils/dashboard-categories';
import { newestDatasets } from '../../utils/dashboard-newest';
import {
  biggestMovers,
  moverPeriods,
  gapPlaces,
  Mover,
  moverWord,
  MoverWord,
  showsMovers,
} from '../../utils/dashboard-movers';
import { valueOf } from '../../utils/resource-value';
import { changeFlags, valueFlag, ValueFlag, withFlag } from '../../utils/flags';
import { coverageGapCodes } from '../../utils/coverage-gaps';
import {
  AVERAGE_HEADING,
  AVERAGE_LABEL,
  comparisonText,
  indicatorReference,
  mean,
  referenceScale,
  ScaleReference,
  referenceVerdictClass,
  verdictIcon,
  verdictOf,
} from '../../utils/color-scale';

interface KpiView {
  readonly label: string;
  readonly icon: IconName;
  readonly value: string;
  /** The source's flag on the shown value. */
  readonly flag: ValueFlag | null;
  readonly delta: string;
  /** The arrow of the change's direction; null without a change. */
  readonly trend: IconName | null;
  readonly caption: string;
  /** Where the value comes from: the chip under the card, and the links to Explore and the dataset. */
  readonly sources: readonly SourceInfo[];
  readonly datasetId: string;
  readonly indicatorId: string;
}

/** One row of the "Recently changed" card. */
interface RecentView {
  readonly key: string;
  readonly title: string;
  /** "Map layer" for an overlay; null for a dataset. */
  readonly kind: string | null;
  readonly change: string;
  readonly icon: IconName;
  /** "3 weeks ago"; null for a date in the future or one that is not a date. */
  readonly ago: string | null;
  readonly date: string;
  readonly iso: string;
  readonly link: readonly string[] | null;
  readonly query: Record<string, string> | null;
  /** The sources of a dataset (none for a map layer or an unlisted one). */
  readonly sources: readonly SourceInfo[];
}

/** How many changes the "Recently changed" card lists. */
const RECENT_LIMIT = 8;

/** One category tile: counts and the latest period from the catalog. */
interface CategoryView {
  readonly id: string;
  readonly name: string;
  readonly datasets: string;
  readonly indicators: string;
  readonly latest: string | null;
  /** Some of its indicators are modelled (ADR-0041): "Includes modelled data". */
  readonly modelled: boolean;
  /** "Counties: 4 of 5 datasets". */
  readonly levels: readonly string[];
  readonly icon: IconName;
}

interface NewestView {
  readonly id: string;
  readonly title: string;
  readonly date: string;
  readonly iso: string;
  readonly sources: readonly SourceInfo[];
}

/** One featured indicator's biggest movers between two periods, `moverPeriods` (computed, ADR-0030). */
interface MoversView {
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly up: readonly BarListItem[];
  readonly down: readonly BarListItem[];
  /** What was left out of the comparison, in words; empty when nothing was. */
  readonly leftOut: string;
  readonly link: { readonly dataset: string; readonly indicator: string };
  readonly sources: readonly SourceInfo[];
}

/** How many risers and fallers a movers card lists each. */
const MOVERS_LIMIT = 3;
/** How many datasets the newest-datasets card lists. */
const NEWEST_LIMIT = 5;

interface RankingView {
  readonly title: string;
  readonly subtitle: string;
  readonly items: BarListItem[];
  readonly link: { readonly dataset: string; readonly indicator: string };
  readonly sources: readonly SourceInfo[];
}

@Component({
  selector: 'lx-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    KpiCardComponent,
    BarListComponent,
    StatusTagComponent,
    ViewStateComponent,
    RouterLink,
    MatButton,
    IconComponent,
    DataChecksTileComponent,
    SourceChipComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly freshnessStore = inject(FreshnessStore);
  /**
   * Featured indicators: the catalog's headline indicators (ADR-0029), else this deployment's
   * `APP_CONFIG.countryContent`; never named here.
   */
  private readonly featured = computed(() => this.catalog.dashboard());

  protected readonly datasets = this.catalog.datasets;
  protected readonly country = this.catalog.country;
  protected readonly catalogLoading = this.catalog.isLoading;
  protected readonly catalogError = this.catalog.error;
  /** Numbers in the template follow the build's locale (utils/format.ts). */
  protected readonly formatNumber = formatNumber;

  private readonly featuredDatasetIds = computed(() =>
    [
      ...new Set(
        [...this.featured().kpis, ...this.featured().rankings].map((s) => s.ref.datasetId),
      ),
    ].filter((id) => !!this.catalog.dataset(id)),
  );

  /** Observation indexes of featured datasets; a dataset that fails to load maps to null (shown as missing). */
  private readonly indexes = rxResource({
    params: () => (this.featuredDatasetIds().length > 0 ? this.featuredDatasetIds() : undefined),
    stream: ({ params: ids }) =>
      forkJoin(ids.map((id) => this.observations.index(id).pipe(catchError(() => of(null))))).pipe(
        map((list) => new Map<string, ObservationIndex | null>(ids.map((id, i) => [id, list[i]]))),
      ),
  });

  protected readonly loadingData = this.indexes.isLoading;

  /**
   * Places a ranking compares: those of the level its dataset is mapped at by default, the counties for a county
   * dataset even where the catalog also has coarser levels (ADR-0035).
   */
  private rankedIds(datasetId: string): ReadonlySet<string> {
    const levels = mapLevels(this.catalog.boundaryLevels());
    const level = defaultMapLevel(levels, this.catalog.dataset(datasetId)?.geoLevels);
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
      const index = indexes.get(spec.ref.datasetId);
      const h =
        option && index
          ? headline(index, spec.ref.indicatorId, countryId, spec.lag, option.indicator.unit)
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
          trend: h.delta === undefined ? null : changeIcon(h.delta),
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
      const index = indexes.get(spec.ref.datasetId);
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
              label: this.geography.name(r.geoId),
              link: placeLink(r.geoId),
              value: r.value,
              display: formatValue(r.value, option.indicator.unit, option.indicator.decimals),
              flags: [flagOf(r.geoId, period)].filter((f): f is ValueFlag => f !== null),
              ...(rate ? { rating: rate(r.value) } : {}),
            })),
          },
        ];
      }
      const from = laggedPeriod(index, spec.ref.indicatorId, period, spec.lag ?? 1);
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
            label: this.geography.name(r.geoId),
            link: placeLink(r.geoId),
            value: Math.abs(r.value),
            display: formatDelta(r.value, '%'),
            flags: changeFlags(
              { period: formatPeriod(from), flag: flagOf(r.geoId, from) },
              { period: formatPeriod(period), flag: flagOf(r.geoId, period) },
            ),
            ...(rateChange ? { rating: rateChange(r.value) } : {}),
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
          label: this.geography.name(m.geoId),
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

/**
 * Rates a list's values like the map does: colour from the reference scale over every value, the comparison in words,
 * its icon and icon colour. Undefined without a reference.
 */
function rating(
  values: readonly number[],
  reference: ScaleReference | undefined,
):
  | ((value: number) => {
      color: string;
      verdict: ReturnType<typeof verdictOf>;
      text: string;
      icon: IconName | null;
      tone: string;
    })
  | undefined {
  if (!reference || values.length === 0) {
    return undefined;
  }
  const scale = referenceScale(values, reference);
  return (value) => {
    const verdict = verdictOf(value, reference.value, reference.direction);
    return {
      color: scale.colorFor(value),
      verdict,
      text: comparisonText(verdict, reference),
      icon: verdictIcon(verdict, reference.sense),
      tone: referenceVerdictClass(verdict, reference),
    };
  };
}

/** A stat tile's change: "+3.2 % vs 2015". */
function changeSince(delta: string, period: string): string {
  return $localize`:A stat tile's change since an earlier period, e.g. +3.2 % vs 2015@@places.dashboard.changeSince:${delta}:delta: vs ${period}:period:`;
}

/** A growth ranking's subtitle: "Population, change 2014–2024". */
function changeSubtitle(indicator: string, from: string, to: string): string {
  return $localize`:Subtitle of a ranking by change, e.g. Population, change 2014–2024@@places.dashboard.changeSubtitle:${indicator}:indicator:, change ${from}:from:–${to}:to:`;
}

/** "12 datasets", in the plural form of the language. */
function datasetCount(value: number): string {
  const n = formatNumber(value);
  switch (pluralCategory(value)) {
    case 'one':
      return $localize`:Number of datasets, plural form one (1)@@places.dashboard.datasetsOne:${n}:count: dataset`;
    case 'few':
      return $localize`:Number of datasets, plural form few (Romanian 0, 2–19; unused in English)@@places.dashboard.datasetsFew:${n}:count: datasets`;
    default:
      return $localize`:Number of datasets, plural form other (English 0, 2+; Romanian 20+)@@places.dashboard.datasetsOther:${n}:count: datasets`;
  }
}

/** "48 indicators", in the plural form of the language. */
function indicatorCount(value: number): string {
  const n = formatNumber(value);
  switch (pluralCategory(value)) {
    case 'one':
      return $localize`:Number of indicators, plural form one (1)@@places.dashboard.indicatorsOne:${n}:count: indicator`;
    case 'few':
      return $localize`:Number of indicators, plural form few (Romanian 0, 2–19; unused in English)@@places.dashboard.indicatorsFew:${n}:count: indicators`;
    default:
      return $localize`:Number of indicators, plural form other (English 0, 2+; Romanian 20+)@@places.dashboard.indicatorsOther:${n}:count: indicators`;
  }
}

/** "3,181 municipalities (UAT)": a number of places (never 1) and a configured plural label, in the language's form. */
function labelledCount(value: number, noun: string): string {
  const n = formatNumber(value);
  switch (pluralCategory(value)) {
    case 'few':
      return $localize`:Number of places of a level, plural form few (Romanian 0, 2–19); noun is the level's plural@@places.dashboard.placesFew:${n}:count: ${noun}:noun:`;
    default:
      return $localize`:Number of places of a level, plural form other (Romanian 20+, with de), e.g. 42 counties@@places.dashboard.placesOther:${n}:count: ${noun}:noun:`;
  }
}

const CHANGE_WORDS: Record<RecentChangeKind, string> = {
  added: $localize`:Recently changed card, what happened to a dataset or map layer, first published@@whatsNew.dashboard.added:Added`,
  changed: $localize`:Recently changed card, what happened to a dataset or map layer, its values or features changed@@whatsNew.dashboard.changed:New version`,
  removed: $localize`:Recently changed card, what happened to a dataset or map layer, no longer published@@whatsNew.dashboard.removed:Removed`,
  current: $localize`:Recently changed card, the date its current version was published (no record of what came before)@@whatsNew.dashboard.current:Current version`,
};

function recentView(c: RecentChange, sources: readonly SourceInfo[]): RecentView {
  const overlay = c.kind === 'overlay';
  return {
    key: `${c.kind}/${c.id}`,
    title: c.title,
    kind: overlay
      ? $localize`:Recently changed card, marks a map layer (not a dataset)@@whatsNew.dashboard.mapLayer:Map layer`
      : null,
    change: CHANGE_WORDS[c.change],
    icon: recentChangeIcon(c.change),
    ago: relativeDate(c.date, new Date()),
    date: formatUtcDate(c.date),
    iso: c.date,
    link: !c.listed ? null : overlay ? ['/gods-eye'] : ['/datasets', c.id],
    query: c.listed && overlay ? { overlays: c.id } : null,
    sources,
  };
}

/** "Counties: 4 of 5 datasets": how many of a category's datasets have values at a level. */
function levelCoverage(level: string, have: number, total: number): string {
  return $localize`:A category tile's coverage of a level, the number of its datasets that have values at a level@@dashboard.categories.levelCoverage:${level}:level:: ${formatNumber(have)}:have: of ${formatNumber(total)}:total: datasets`;
}

/** A movers card's subtitle: "Change 2023–2024 (computed)". */
function computedChangeSubtitle(from: string, to: string): string {
  return $localize`:Subtitle of a biggest-movers card, % change between two periods computed by Locatrix, e.g. Change 2023–2024 (computed)@@dashboard.movers.subtitle:Change ${from}:from:–${to}:to: (computed)`;
}

/** The places a movers card left out, in words; empty when none. */
function leftOutText(missing: number, nonPositiveBase: number): string {
  const parts = [
    missing > 0
      ? $localize`:Biggest movers, places left out for lacking a value in one of the two periods@@dashboard.movers.leftOutMissing:${formatNumber(missing)}:count: without a value in both periods`
      : '',
    nonPositiveBase > 0
      ? $localize`:Biggest movers, places left out because the earlier value is 0 or below, where a percentage has no meaning@@dashboard.movers.leftOutBase:${formatNumber(nonPositiveBase)}:count: with an earlier value of 0 or below`
      : '',
  ].filter((p) => p !== '');
  return parts.length > 0
    ? $localize`:Biggest movers, which places were left out of the comparison; reasons is a list@@dashboard.movers.leftOut:Left out: ${parts.join('; ')}:reasons:.`
    : '';
}

/** What a screen reader hears beside a mover's bar. */
function moverText(word: MoverWord): string {
  switch (word) {
    case 'better':
      return $localize`:A change for the better, for an indicator with a better side@@dashboard.movers.better:Change for the better`;
    case 'worse':
      return $localize`:A change for the worse, for an indicator with a better side@@dashboard.movers.worse:Change for the worse`;
    case 'up':
      return $localize`:A value that went up, for an indicator without a better side@@dashboard.movers.up:Went up`;
    case 'down':
      return $localize`:A value that went down, for an indicator without a better side@@dashboard.movers.down:Went down`;
    default:
      return $localize`:A value that did not change@@dashboard.movers.same:No change`;
  }
}

/** Thumbs say better or worse; arrows only say up or down. */
function moverIcon(word: MoverWord): IconName | null {
  switch (word) {
    case 'better':
      return 'thumb_up';
    case 'worse':
      return 'thumb_down';
    case 'up':
      return 'arrow_upward';
    case 'down':
      return 'arrow_downward';
    default:
      return null;
  }
}

/** Red only for worse; a fall of an indicator without a better side is ochre, never red. */
function moverTone(word: MoverWord): string {
  switch (word) {
    case 'better':
      return 'lx-verdict-better';
    case 'worse':
      return 'lx-verdict-worse';
    case 'up':
      return 'lx-verdict-better';
    case 'down':
      return 'lx-verdict-lower';
    default:
      return '';
  }
}
