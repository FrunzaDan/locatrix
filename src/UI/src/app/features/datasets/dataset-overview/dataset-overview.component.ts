import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  Signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { defaultPeriod, kindLabel, withKindLabel } from '../../../core/data/indicator-kind';
import { formatNumber, formatPeriod, formatValue, formatDate } from '../../../core/i18n/format';
import { lowerFirst } from '../../../core/i18n/text';
import { themedColor } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { PlaceStore } from '../../../core/stores/place-store.service';
import { valueOf } from '../../../core/stores/resource-value';
import { DatasetInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { splitCoverageGaps, withCoverageGaps } from '../../../shared/analytics/coverage-gaps';
import { sameYearsRequest, yearsRequest } from '../../../shared/analytics/dataset-outline';
import { stripLayout } from '../../../shared/analytics/distribution';
import { ObservationStore } from '../../../shared/analytics/observation-store.service';
import { publishedValues } from '../../../shared/analytics/value-view';
import {
  comparisonText,
  indicatorScale,
  quantileScale,
  referenceVerdictClass,
  verdictIcon,
  verdictOf,
  unrankedIds,
} from '../../../shared/colour/color-scale';
import { isRanked, traitFormat, rankDirection } from '../../../shared/indicators/indicator-traits';
import { mapAttribution } from '../../../shared/map/attribution';
import { mapLevels, defaultMapLevel } from '../../../shared/map/map-levels';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { NewTabLinkComponent } from '../../../shared/ui/new-tab-link/new-tab-link.component';
import { SourceChipComponent } from '../../../shared/ui/source-chip/source-chip.component';
import { ViewStateComponent } from '../../../shared/ui/view-state/view-state.component';
import { categoryLink, exploreLink, godsEyeLink } from '../../../shared/url/app-links';
import { periodSpan } from '../dataset-strips';
import { DatasetCoverageComponent } from './coverage/dataset-coverage.component';
import {
  categoryCounts,
  coverageGrid,
  keyIndicator,
  placeEnds,
  placeFileSeries,
  SeriesPoint,
  sortedPlaces,
  spreadBins,
} from './dataset-overview';
import { DatasetEndsComponent, EndTone } from './ends/dataset-ends.component';
import { DatasetIndicatorCardsComponent } from './indicator-cards/dataset-indicator-cards.component';
import { DatasetOverviewMapComponent } from './overview-map/dataset-overview-map.component';
import { DatasetSpreadComponent } from './spread/dataset-spread.component';
import { PointedPlace } from '../../../shared/pointed-place/pointed-place.service';

/** What the page keeps of the Overview's map in its address (null: the default). */
export interface OverviewQuery {
  /** The indicator's id in the dataset. */
  readonly indicator: string | null;
  readonly level: string | null;
}

/**
 * The dataset page's Overview tab (UX wave 3, ADR-0079): a map of one indicator's latest period at one level (picker
 * among the dataset's indicators and mapped levels), "At a glance", how the values spread, the highest and lowest
 * places, coverage by level and period, and a card per indicator. Every value is published (picked, counted or laid
 * out), never computed; nothing loads until the tab is first shown. A dataset published per year loads only the years
 * of each level's latest period (ADR-0009); the country's series come from its place file then.
 */
@Component({
  selector: 'lx-dataset-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatasetCoverageComponent,
    DatasetEndsComponent,
    DatasetIndicatorCardsComponent,
    DatasetOverviewMapComponent,
    DatasetSpreadComponent,
    IconComponent,
    NewTabLinkComponent,
    RouterLink,
    SourceChipComponent,
    ViewStateComponent,
  ],
  providers: [PointedPlace],
  templateUrl: './dataset-overview.component.html',
  styleUrl: './dataset-overview.component.scss',
})
export class DatasetOverviewComponent {
  readonly dataset = input.required<DatasetInfo>();
  /** The address's `indicator` and `level`; one the map cannot show is left aside. */
  readonly askedIndicator = input<string>();
  readonly askedLevel = input<string>();
  /** What the reader chose for the map, for the address. */
  readonly picked = output<Partial<OverviewQuery>>();
  /** Whether the Overview tab is shown: data loads the first time it is. */
  readonly active = input(true);
  /** The date of the dataset's current version, formatted; null when unknown. */
  readonly lastChanged = input<string | null>(null);

  protected readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly places = inject(PlaceStore);
  private readonly theme = inject(COLOR_THEME);

  /** Set once the tab was shown; never unset. */
  protected readonly started = linkedSignal<boolean, boolean>({
    source: this.active,
    computation: (active, previous) => active || (previous?.value ?? false),
  });

  // What is shown: an indicator (the key one, unless the address names another) at a level with boundaries.
  private readonly keyIndicatorId = computed(
    () => keyIndicator(this.dataset().indicators)?.id ?? null,
  );
  protected readonly indicatorId: Signal<string | null> = computed(() => {
    const asked = this.askedIndicator();
    return asked && this.mappable().has(asked) ? asked : this.keyIndicatorId();
  });
  protected readonly indicator = computed(() =>
    this.dataset().indicators.find((i) => i.id === this.indicatorId()),
  );
  /** The dataset's levels, coarse first (the catalog's order). */
  private readonly levels = computed<GeoLevel[]>(() =>
    (this.catalog.country()?.levels ?? [])
      .map((l) => l.id)
      .filter((l) => this.dataset().geoLevels.includes(l)),
  );
  protected readonly mapLevelOptions = computed(() =>
    this.catalog.boundaryLevels().filter((l) => this.dataset().geoLevels.includes(l)),
  );
  /** The mapped levels where the indicator has values (all of them before the outline loads). */
  private readonly levelsWithValues = computed(() => {
    const indicatorId = this.indicatorId();
    const loaded = !!valueOf(this.outline);
    return this.mapLevelOptions().filter(
      (l) => !loaded || this.periodsAt(l, indicatorId).length > 0,
    );
  });
  /** Explore's default among them. */
  private readonly defaultLevel = computed<GeoLevel | null>(() => {
    const all = this.mapLevelOptions();
    const options = this.levelsWithValues();
    const preferred = defaultMapLevel(mapLevels(this.catalog.boundaryLevels()), options);
    return preferred && options.includes(preferred) ? preferred : (options[0] ?? all[0] ?? null);
  });
  /** The map's level: the one the address names when it is one of the buttons, else the default. */
  protected readonly level = computed<GeoLevel | null>(
    () => this.mapLevelOptions().find((l) => l === this.askedLevel()) ?? this.defaultLevel(),
  );
  private readonly idsOf = computed(() => {
    this.geography.entities();
    return new Map(
      this.levels().map((l) => [l, new Set(this.geography.atLevel(l).map((e) => e.id))] as const),
    );
  });

  // Data: the outline, then the years of each level's latest period.
  private readonly outline = rxResource({
    params: () => (this.started() ? this.dataset().id : undefined),
    stream: ({ params }) => this.observations.outline(params),
  });
  private periodsAt(level: GeoLevel, indicatorId = this.indicatorId()): readonly string[] {
    const outline = valueOf(this.outline);
    const ids = this.idsOf().get(level);
    return outline && indicatorId && ids && outline.datasetId === this.dataset().id
      ? outline.periods(indicatorId, level, ids)
      : [];
  }
  protected readonly period = computed(() => {
    const level = this.level();
    const periods = level ? this.periodsAt(level) : [];
    return defaultPeriod([...periods].reverse(), this.indicator(), periods.at(-1));
  });
  private readonly request = computed(
    () =>
      yearsRequest(valueOf(this.outline), this.dataset().id, [
        this.period(),
        ...this.levels().map((l) => this.periodsAt(l).at(-1)),
      ]),
    { equal: sameYearsRequest },
  );
  private readonly index = rxResource({
    params: () => this.request(),
    stream: ({ params }) => this.observations.request(params),
  });
  private readonly loadedIndex = computed(() => {
    const index = valueOf(this.index);
    return index && index.datasetId === this.dataset().id ? index : undefined;
  });

  private readonly viewed = computed(() => {
    const dataset = this.dataset();
    const indicator = this.indicator();
    const level = this.level();
    const period = this.period();
    const index = this.loadedIndex();
    if (!indicator || !level || !period || !index) {
      return null;
    }
    const subject = { dataset, indicator, level, period };
    return publishedValues({
      ...subject,
      countryCode: this.geography.countryCode,
      placeIds: this.idsOf().get(level) ?? new Set<string>(),
      index,
      extra: new Map(),
      context: { subject, periods: this.periodsAt(level), datasets: this.catalog.datasets() },
    });
  });
  protected readonly values = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  protected readonly scale = computed(() => {
    const indicator = this.indicator();
    const viewed = this.viewed();
    if (!indicator || !viewed) {
      return quantileScale([]);
    }
    const measured = splitCoverageGaps(
      this.values(),
      this.loadedIndex(),
      this.dataset(),
      indicator.id,
      this.period(),
    );
    return withCoverageGaps(
      indicatorScale(
        [...measured.measured.values()],
        {
          direction: indicator.direction,
          aggregation: indicator.aggregation,
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          ...(indicator.reference ? { reference: indicator.reference } : {}),
        },
        { value: viewed.countryValue, label: this.geography.country()?.name ?? '' },
        this.period(),
      ),
      measured,
    );
  });
  /** What the map's ranks follow: none for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => rankDirection(this.indicator()));
  protected readonly format = computed(() => {
    const indicator = this.indicator();
    return traitFormat(indicator, (v: number) =>
      formatValue(v, indicator?.unit ?? '', indicator?.decimals ?? 0),
    );
  });
  protected readonly flagOf = computed(() => {
    const viewed = this.viewed();
    return (id: string) => viewed?.flag(id)?.label ?? null;
  });

  // The spread and the ends.
  protected readonly ranked = computed(() => isRanked(this.indicator()));
  private readonly sorted = computed(() => sortedPlaces(this.values(), unrankedIds(this.scale())));
  protected readonly placeCount = computed(() => this.sorted().length);
  protected readonly ends = computed(() => (this.ranked() ? placeEnds(this.sorted()) : null));
  protected readonly bins = computed(() => {
    const ascending = this.sorted()
      .map((p) => p.value)
      .reverse();
    return spreadBins(this.sorted(), stripLayout(ascending, this.scale().reference?.value));
  });
  protected readonly categories = computed(() => {
    const categories = this.indicator()?.categories;
    return categories?.length ? categoryCounts(this.values(), categories) : null;
  });
  /** Better or worse than the map's reference, only for an indicator with a direction (red only for worse). */
  protected readonly tone = computed<(value: number) => EndTone | null>(() => {
    const reference = this.scale().reference;
    if (!this.indicator()?.direction || !reference) {
      return () => null;
    }
    return (value) => {
      const verdict = verdictOf(value, reference.value, reference.direction);
      return {
        cls: referenceVerdictClass(verdict, reference),
        icon: verdictIcon(verdict, reference.sense),
        words: comparisonText(verdict, reference),
      };
    };
  });
  /** A value's colour on the map in the theme on screen: the spread's columns and the ends' bars wear it too. */
  protected readonly colorOf = computed(() => {
    const scale = this.scale();
    const theme = this.theme();
    return (value: number) => themedColor(scale.colorFor(value), theme);
  });
  protected readonly countWords = computed(() => {
    const level = this.level();
    return (count: number) => this.catalog.levelCount(level, count);
  });

  // Coverage: every level of the dataset by period, counted where loaded.
  protected readonly coverage = computed(() => {
    const index = this.loadedIndex();
    const indicatorId = this.indicatorId();
    const idsOf = this.idsOf();
    return coverageGrid(
      this.levels().map((level) => ({
        level,
        name: this.catalog.levelPlural(level),
        places: idsOf.get(level)?.size ?? 0,
      })),
      (level) => this.periodsAt(level),
      (level, period) =>
        index && indicatorId && index.holds(period)
          ? index.valuesAt(indicatorId, period, idsOf.get(level) ?? []).size
          : null,
    );
  });

  // The country's series, for the indicator cards.
  private readonly country = computed(() => {
    const country = this.geography.country();
    return country && this.dataset().geoLevels.includes(country.level) ? country : undefined;
  });
  private readonly countryFile = rxResource({
    params: () => {
      const country = this.country();
      const outline = valueOf(this.outline);
      return country && outline?.perYear ? { level: country.level, id: country.id } : undefined;
    },
    stream: ({ params }) => this.places.place(params.level, params.id),
  });
  protected readonly series = computed<ReadonlyMap<string, readonly SeriesPoint[]>>(() => {
    const country = this.country();
    const outline = valueOf(this.outline);
    const dataset = this.dataset();
    if (!country || !outline) {
      return new Map();
    }
    const index = outline.perYear ? undefined : this.loadedIndex();
    const entry = valueOf(this.countryFile)?.datasets.find((d) => d.id === dataset.id);
    return new Map(
      dataset.indicators.map((i) => [
        i.id,
        index
          ? index
              .series(i.id, country.id)
              .map((p) => ({ ...p, flag: index.flag(i.id, country.id, p.period) ?? null }))
          : placeFileSeries(entry, i.id),
      ]),
    );
  });
  /** The indicators the map can show: values at a mapped level (all of them before the outline loads). */
  protected readonly mappable: Signal<ReadonlySet<string>> = computed(() => {
    const options = this.mapLevelOptions();
    const loaded = !!valueOf(this.outline);
    return new Set(
      this.dataset()
        .indicators.filter(
          (i) => !loaded || options.some((l) => this.periodsAt(l, i.id).length > 0),
        )
        .map((i) => i.id),
    );
  });
  protected readonly pickable = computed(() =>
    this.dataset().indicators.filter((i) => this.mappable().has(i.id)),
  );

  // Words and links.
  protected readonly indicatorName = computed(() => {
    const indicator = this.indicator();
    return indicator ? withKindLabel(indicator.name, indicator) : '';
  });
  protected readonly kindNote = computed(() => kindLabel(this.indicator()));
  protected readonly levelWords = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.level())),
  );
  protected readonly legendTitle = computed(
    () => `${this.indicatorName()}, ${formatPeriod(this.period())}`,
  );
  protected readonly mapLabel = computed(() => {
    const indicator = this.indicatorName();
    const places = this.levelWords();
    const period = formatPeriod(this.period());
    return $localize`:Accessible name of a dataset's overview map; places is the plural of the level in lower case@@datasetOverview.map.label:Map of the ${places}:places: coloured by ${indicator}:indicator:, ${period}:period:`;
  });
  protected readonly caption = computed(() => {
    const indicator = this.indicatorName();
    const period = formatPeriod(this.period());
    const places = this.levelWords();
    return $localize`:Under a dataset's overview map, what colours it@@datasetOverview.map.caption:${indicator}:indicator: by ${places}:places:, ${period}:period:`;
  });
  protected readonly sources = computed(() => this.catalog.sources(this.dataset().sourceIds));
  protected readonly attribution = computed(() => {
    const level = this.level();
    const own = (level && this.catalog.boundarySource(level)?.attribution) || '';
    return mapAttribution(own, [this.dataset()], (ids) => this.catalog.sources(ids));
  });
  private readonly ref = computed(() => {
    const id = this.indicatorId();
    return id ? { datasetId: this.dataset().id, indicatorId: id } : null;
  });
  protected readonly explore = computed(() => {
    const ref = this.ref();
    return ref ? exploreLink(ref, { level: this.level(), period: this.period() }) : null;
  });
  protected readonly godsEye = computed(() =>
    godsEyeLink(this.ref(), { period: this.period() ?? null }),
  );
  protected readonly category = computed(() => {
    const id = this.dataset().category;
    return { link: categoryLink(id), name: this.catalog.categoryName(id) };
  });
  /** The licences the values are under: the dataset's own, else each source's (once each). */
  protected readonly licences = computed(() => {
    const own = this.dataset().licence;
    if (own) {
      return [{ name: own.name, url: own.url }];
    }
    const seen = new Map(this.sources().map((s) => [s.licence.url, s.licence.name] as const));
    return [...seen].map(([url, name]) => ({ name, url }));
  });
  /** Per level: how many places have a value of the indicator in the level's latest period (counted when loaded). */
  protected readonly levelFacts = computed(() =>
    this.coverage().rows.map((row) => ({
      level: row.level,
      words:
        row.latest?.count !== null && row.latest?.count !== undefined
          ? this.catalog.levelCount(row.level, row.latest.count)
          : this.catalog.levelPlural(row.level),
      period: row.latest ? formatPeriod(row.latest.period) : '',
    })),
  );

  protected readonly loading = computed(
    () =>
      this.outline.isLoading() ||
      this.index.isLoading() ||
      (this.started() && !valueOf(this.outline) && !this.outline.error()),
  );
  protected readonly failed = computed(() => !!this.outline.error() || !!this.index.error());

  protected chooseIndicator(event: Event): void {
    this.mapIndicator((event.target as HTMLSelectElement).value);
  }

  /** Another indicator starts again from its own default level. */
  protected mapIndicator(id: string): void {
    this.picked.emit({ indicator: id === this.keyIndicatorId() ? null : id, level: null });
  }

  protected setLevel(level: GeoLevel): void {
    this.picked.emit({ level: level === this.defaultLevel() ? null : level });
  }

  protected levelName(level: GeoLevel): string {
    return this.catalog.levelPlural(level);
  }

  protected readonly periodSpan = periodSpan;

  protected number(n: number): string {
    return formatNumber(n);
  }

  protected date(iso: string): string {
    return formatDate(iso);
  }
}
