import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { GeoLevel } from '../../interfaces/geography';
import { BasemapService } from '../../shared/map/basemap.service';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { ObservationStore } from '../../shared/analytics/observation-store.service';
import { mapAttribution } from '../../shared/map/attribution';
import { indicatorScale } from '../../shared/colour/color-scale';
import {
  splitCoverageGaps,
  withCoverageGaps,
  withViewedSmallGroups,
} from '../../shared/analytics/coverage-gaps';
import { yearsRequest } from '../../shared/analytics/dataset-outline';
import { embedQueryString, pageUrl } from '../../shared/url/embed';
import { pickPeriod } from '../../shared/url/explore-url-state';
import { formatPeriod, formatValue } from '../../core/i18n/format';
import { groupIndicators } from '../../shared/indicators/indicator-groups';
import {
  chooseMapLevel,
  defaultMapKey,
  emptyLevelText,
  idsByLevel,
  levelsWithValues,
  mapLevels,
} from '../../shared/map/map-levels';
import { ObservationIndex } from '../../shared/analytics/observation-index';
import { settledFor, valueOf } from '../../core/stores/resource-value';
import { placeBounds } from '../../shared/map/place-bounds';
import { listInWords, lowerFirst } from '../../core/i18n/text';
import {
  joinNeeds,
  sameNeeds,
  ValueView,
  ViewContext,
  viewNeeds,
  viewOptions,
  viewValues,
} from '../../shared/analytics/value-view';
import {
  parseValueView,
  resolveValueView,
  valueViewNotice,
  valueViewQuery,
} from '../../shared/url/value-view-url';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapTileBoundaries,
} from '../../shared/map/choropleth-map/choropleth-map.component';
import { DataDisclaimerComponent } from '../../shared/ui/data-disclaimer/data-disclaimer.component';
import { SourceAttributionComponent } from '../../shared/ui/source-attribution/source-attribution.component';
import { ViewStateComponent } from '../../shared/ui/view-state/view-state.component';
import { embedTheme, ThemeService } from '../../core/theme/theme.service';
import { defaultPeriod, kindLabel, withKindLabel } from '../../core/data/indicator-kind';
import { traitFormat, rankDirection } from '../../shared/indicators/indicator-traits';
import { PlaceNames } from '../../shared/geography/place-names';

const NO_EXTRA: ReadonlyMap<string, ObservationIndex> = new Map();

/**
 * `/embed/map` (wave 11, agent Q; owner, question 5): a map for other sites to frame, with its legend, credits and a
 * "view on Clar" link to Explore with the same query. Explore's query parameters (`dataset`, `indicator`, `level`,
 * `period`, `place`) and the value view's (`values`, `from`, `pop`, so a computed view embeds marked). Rendered outside
 * the shell (`App`): no navigation, no tracking, no cookies. A parameter that cannot be used falls back as Explore's
 * does and is said in one line. A place can be selected on the map, in the frame only. `theme=light|dark` picks its theme (D12; default: the system's).
 */
@Component({
  selector: 'lx-embed-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ChoroplethMapComponent,
    DataDisclaimerComponent,
    SourceAttributionComponent,
    ViewStateComponent,
  ],
  templateUrl: './embed-map.component.html',
  styleUrl: './embed-map.component.scss',
})
export class EmbedMapComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly geography = inject(GeographyStore);
  private readonly placeNames = inject(PlaceNames);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly config = inject(APP_CONFIG);
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.config.basemaps[0]);

  /** Query params (router input binding), as Explore's. */
  readonly dataset = input<string>();
  readonly indicator = input<string>();
  readonly level = input<string>();
  readonly period = input<string>();
  readonly place = input<string>();
  readonly values = input<string>();
  readonly from = input<string>();
  readonly pop = input<string>();
  /** `theme=light|dark` (D12): the embed's theme; without it, the system's (never the reader's stored choice). */
  readonly theme = input<string>();

  constructor() {
    const themes = inject(ThemeService);
    effect(() => themes.overrideWith(embedTheme(this.theme())));
    inject(DestroyRef).onDestroy(() => themes.overrideWith(null));
  }

  private readonly mapLevels = computed(() => mapLevels(this.catalog.boundaryLevels()));
  private readonly mappable = computed(() => {
    const levels = this.catalog.boundaryLevels();
    return levels.length > 0 ? groupIndicators(this.catalog.indicatorOptions(), levels) : [];
  });
  private readonly mappableKeys = computed(() =>
    this.mappable().flatMap((g) => g.items.map((i) => i.value)),
  );
  private readonly asked = computed(() =>
    this.dataset() && this.indicator() ? `${this.dataset()}/${this.indicator()}` : null,
  );
  private readonly indicatorKey = computed(() => {
    const keys = this.mappableKeys();
    const asked = this.asked();
    return asked && keys.includes(asked)
      ? asked
      : defaultMapKey(
          keys,
          (key) => this.catalog.indicatorOption(parseIndicatorKey(key))?.dataset.geoLevels,
          this.mapLevels(),
        );
  });
  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  private readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  private readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  private readonly idsByLevel = computed(() => idsByLevel(this.geography.entities()));
  /** The levels where the indicator itself has values, as Explore's; undefined until known, empty after an error. */
  private readonly levelsWithValues = computed<readonly GeoLevel[] | undefined>(() => {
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
    const levels = this.catalog
      .boundaryLevels()
      .filter((l) => option.dataset.geoLevels.includes(l));
    return levelsWithValues(outline, option.indicator.id, levels, this.idsByLevel());
  });
  private readonly levelChoice = computed(() =>
    chooseMapLevel(
      this.mapLevels(),
      this.catalog.boundaryLevels().find((l) => l === this.level()) ?? null,
      this.option()?.dataset.geoLevels,
      this.levelsWithValues(),
    ),
  );
  /** The asked-for level when the dataset has it, else the default where the indicator has values (as Explore). */
  protected readonly mapLevel = computed<GeoLevel | null>(() => this.levelChoice().level);
  private readonly places = computed(() => {
    const level = this.mapLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((p) => p.id)));

  /** The level whose boundaries are fetched: none until the map level is settled. */
  private readonly drawnLevel = computed(() =>
    this.levelChoice().settled ? this.mapLevel() : null,
  );
  /** Levels whose tiles could not be read: drawn from their GeoJSON instead, as Explore's. */
  private readonly failedTiles = signal<readonly GeoLevel[]>([]);
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.drawnLevel();
    const tiles = this.catalog.boundaryTiles(level);
    return level && tiles && !this.failedTiles().includes(level)
      ? {
          url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
          layer: tiles.layer,
          ids: this.places().map((p) => p.id),
        }
      : null;
  });
  protected readonly boundaries = rxResource({
    params: () => (this.tiles() ? undefined : (this.drawnLevel() ?? undefined)),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly boundaryCollection = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaries),
  );

  private readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.mapLevel();
    return outline && option && level && outline.datasetId === option.dataset.id
      ? outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse()
      : [];
  });
  protected readonly selectedPeriod = computed(() =>
    pickPeriod(
      this.periods(),
      this.period(),
      undefined,
      true,
      defaultPeriod(this.periods(), this.option()?.indicator, this.periods()[0]),
    ),
  );
  private readonly index = rxResource({
    params: () =>
      yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.selectedPeriod()]),
    stream: ({ params }) => this.observations.request(params),
  });

  // The value view, as Explore reads it (utils/value-view.ts).
  private readonly viewContext = computed<ViewContext | null>(() => {
    const option = this.option();
    const level = this.mapLevel();
    const period = this.selectedPeriod();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.periods(),
          datasets: this.catalog.datasets(),
        }
      : null;
  });
  private readonly viewOptions = computed(() => viewOptions(this.viewContext()));
  protected readonly valueView = computed<ValueView>(() =>
    resolveValueView(
      parseValueView({ values: this.values(), from: this.from(), pop: this.pop() }),
      this.viewOptions(),
    ),
  );
  private readonly needs = computed(
    () => {
      const context = this.viewContext();
      return context ? joinNeeds(viewNeeds(this.valueView(), context)) : [];
    },
    { equal: sameNeeds },
  );
  private readonly viewExtra = rxResource({
    params: () => (this.needs().length > 0 ? this.needs() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });
  private readonly viewed = computed(() => {
    const context = this.viewContext();
    const index = valueOf(this.index);
    const view = this.valueView();
    if (!context || !index || index.datasetId !== context.subject.dataset.id) {
      return null;
    }
    if (view.kind !== 'published' && this.viewExtra.isLoading()) {
      return null;
    }
    return viewValues(view, {
      ...context.subject,
      countryCode: this.geography.countryCode,
      placeIds: this.placeIds(),
      index,
      extra: valueOf(this.viewExtra) ?? NO_EXTRA,
      context,
    });
  });
  protected readonly shownValues = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );
  private readonly measured = computed(() =>
    withViewedSmallGroups(
      splitCoverageGaps(
        this.shownValues(),
        valueOf(this.index),
        this.option()?.dataset,
        this.option()?.indicator.id,
        this.selectedPeriod(),
      ),
      this.viewed(),
    ),
  );
  /** What the map's ranks follow: none for a total (ADR-0097). */
  protected readonly ranksBy = computed(() => {
    const indicator = this.option()?.indicator;
    return rankDirection(
      indicator && {
        direction: indicator.direction,
        aggregation: this.viewed()?.aggregation ?? indicator.aggregation,
      },
    );
  });
  protected readonly scale = computed(() => {
    const indicator = this.option()?.indicator;
    return withCoverageGaps(
      indicatorScale(
        [...this.measured().measured.values()],
        indicator
          ? {
              direction: indicator.direction,
              aggregation: this.viewed()?.aggregation ?? indicator.aggregation,
              // Sensitive, categorical and money indicators (ADR-0048, ADR-0046).
              sensitivity: indicator.sensitivity,
              categories: indicator.categories,
              moneyBasis: indicator.moneyBasis,
              // A cited target (ADR-0057) is in the published unit: not for a computed view.
              ...(indicator.reference && !this.viewed()?.computed
                ? { reference: indicator.reference }
                : {}),
            }
          : undefined,
        { value: this.viewed()?.countryValue, label: this.geography.country()?.name ?? '' },
        this.selectedPeriod(),
      ),
      this.measured(),
    );
  });
  protected readonly formatFn = computed(() => {
    const unit = this.viewed()?.unit ?? this.option()?.indicator.unit ?? '';
    const decimals = this.viewed()?.decimals ?? this.option()?.indicator.decimals ?? 0;
    // A categorical value prints its label (ADR-0048).
    return traitFormat(this.option()?.indicator, (v: number) => formatValue(v, unit, decimals));
  });
  protected readonly flagOf = computed(() => {
    const viewed = this.viewed();
    return (id: string) => viewed?.flag(id)?.label ?? null;
  });
  /** The place the link names, if the map shows its level. */
  private readonly linkedPlace = computed(() => {
    const entity = this.geography.entity(this.geography.currentId(this.place()));
    return entity && entity.level === this.mapLevel() ? entity.id : null;
  });
  /** The selected place: the link's, then the reader's choice on the map (kept in the frame only). */
  protected readonly selectedId = linkedSignal(() => this.linkedPlace());
  private readonly map = viewChild(ChoroplethMapComponent);

  /** A click on the map, Enter or Space: selects the place, or clears it when it was selected. */
  protected select(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  /** N and P: selects the place and, at the finest level, brings it into view. */
  protected goTo(id: string): void {
    this.selectedId.set(id);
    const level = this.mapLevel();
    if (!level || level !== this.mapLevels().fine) {
      return;
    }
    placeBounds(this.geography, level, this.boundaryCollection(), id).subscribe({
      next: (bounds) => {
        if (bounds && this.selectedId() === id) {
          this.map()?.fitBox(bounds, 48, 11);
        }
      },
      error: () => undefined, // the place stays selected; the camera does not move
    });
  }

  /** The level's tiles could not be read: draw it from its GeoJSON. */
  protected onBoundaryTilesFailed(url: string): void {
    const level = this.drawnLevel();
    if (level && url === this.tiles()?.url) {
      this.failedTiles.update((levels) => [...levels, level]);
    }
  }

  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);

  /** "Modelled (RCP4.5)" under each value in the map's tooltip; null for an observed indicator (ADR-0041). */
  protected readonly kindNote = computed(() => kindLabel(this.option()?.indicator));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    const label = this.viewed()?.label;
    return o
      ? withKindLabel(
          [o.indicator.name, formatPeriod(this.selectedPeriod()), ...(label ? [label] : [])].join(
            ', ',
          ),
          o.indicator,
        )
      : '';
  });
  protected readonly mapLabel = computed(() => {
    const name = this.option()?.indicator.name ?? '';
    const level = lowerFirst(this.catalog.levelName(this.mapLevel()));
    return $localize`:Accessible name of the embedded map; indicator is the indicator name, level a level name in lower case@@embed.map.label:Map of ${name}:indicator: by ${level}:level:`;
  });
  protected readonly legendPlaces = computed(() =>
    lowerFirst(this.catalog.levelPlural(this.mapLevel())),
  );
  protected readonly attribution = computed(() => {
    const level = this.mapLevel();
    const own = (level && this.catalog.boundarySource(level)?.attribution) || '';
    return mapAttribution(own, [this.option()?.dataset], (ids) => this.catalog.sources(ids));
  });
  /** The credits under the map: the data's sources (with licences) and, for a computed view, how it is computed. */
  protected readonly creditSources = this.sources;
  protected readonly computedNote = computed(() => {
    const viewed = this.viewed();
    return viewed?.computed ? [viewed.label, ...viewed.notes].filter((n) => !!n).join(' ') : null;
  });
  protected readonly boundaryCredit = computed(() => {
    const level = this.mapLevel();
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  });

  private readonly ready = computed(() => {
    if (!this.catalog.catalog() || this.geography.entities().length === 0) {
      return false;
    }
    const option = this.option();
    return (
      !option ||
      (settledFor(option.dataset.id, this.outline, this.index) && !this.viewExtra.isLoading())
    );
  });

  /** One line about what the link asked for and the map cannot show (empty when nothing is wrong). */
  protected readonly notice = computed<string | null>(() => {
    if (!this.ready()) {
      return null;
    }
    const option = this.option();
    const name = option?.indicator.name ?? '';
    const asked = this.asked();
    const parts: string[] = [];
    if (asked && asked !== this.indicatorKey()) {
      parts.push(
        $localize`:Note under the embedded map; key is the dataset/indicator from the link, name the indicator shown instead@@embed.notice.indicator:“${asked}:key:” cannot be mapped; showing ${name}:name:.`,
      );
    } else if (!asked && (this.dataset() || this.indicator())) {
      parts.push(
        $localize`:Note under the embedded map when the link names only a dataset or only an indicator; name is the indicator shown@@embed.notice.partial:The link needs both a dataset and an indicator; showing ${name}:name:.`,
      );
    }
    const level = this.level();
    if (level && level !== this.mapLevel()) {
      const shown = this.catalog.levelName(this.mapLevel());
      parts.push(
        $localize`:Note under the embedded map; level is the level from the link, shown the level name shown instead@@embed.notice.level:No values by “${level}:level:”; showing ${shown}:shown:.`,
      );
    }
    const having = this.levelsWithValues();
    const mapLevel = this.mapLevel();
    const empty = !!having?.length && !!mapLevel && !having.includes(mapLevel);
    if (empty) {
      parts.push(
        emptyLevelText(
          name,
          lowerFirst(this.catalog.levelName(mapLevel)),
          listInWords(having.map((l) => lowerFirst(this.catalog.levelName(l)))),
        ),
      );
    }
    const period = this.period();
    const shownPeriod = this.selectedPeriod();
    if (option && period && period !== shownPeriod && !empty) {
      const text = formatPeriod(shownPeriod);
      parts.push(
        $localize`:Note under the embedded map; period is the period from the link, shown the period shown instead@@embed.notice.period:No values for “${period}:period:”; showing ${text}:shown:.`,
      );
    }
    const place = this.place();
    if (place && !this.linkedPlace()) {
      const entity = this.geography.entity(this.geography.currentId(place));
      const shown = lowerFirst(this.catalog.levelName(mapLevel));
      parts.push(
        entity
          ? $localize`:Note under the embedded map; the place from the link is not at the level the map shows; level is a level name in lower case, e.g. county@@embed.notice.placeLevel:${entity.name}:place: is not on the map by ${shown}:level:; no place is selected.`
          : $localize`:Note under the embedded map; the place from the link is unknown@@embed.notice.place:“${place}:place:” is not a place on this map.`,
      );
    }
    const values = valueViewNotice(
      { values: this.values(), from: this.from(), pop: this.pop() },
      this.valueView(),
      this.viewOptions(),
      name,
    );
    // Why a computed view is not shown, or leaves places out (a break in the series, ADR-0106).
    const viewed = this.viewed();
    const why = viewed?.unavailable ?? viewed?.broken?.text;
    return [...parts, ...(values ? [values] : []), ...(why ? [why] : [])].join(' ') || null;
  });

  /** "View on Clar": Explore with the view shown here, as an absolute URL. */
  protected readonly exploreUrl = computed(() => {
    const option = this.option();
    const query = embedQueryString({
      dataset: option?.dataset.id,
      indicator: option?.indicator.id,
      level: this.mapLevel(),
      period: this.selectedPeriod(),
      place: this.selectedId(),
      ...valueViewQuery(this.valueView()),
    });
    return pageUrl(document.baseURI, 'explore', query);
  });
  protected readonly appName = this.config.appName;
  protected readonly loading = computed(
    () =>
      !this.ready() ||
      this.outline.isLoading() ||
      this.index.isLoading() ||
      this.viewExtra.isLoading() ||
      this.boundaries.isLoading(),
  );
  protected readonly failed = computed(
    () => this.boundaries.error() || this.outline.error() || this.index.error(),
  );
}
