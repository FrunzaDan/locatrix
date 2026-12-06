import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of, take } from 'rxjs';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { IndicatorSelectComponent } from '../indicator-select/indicator-select.component';
import { MatTabsModule } from '@angular/material/tabs';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { BasemapService } from '../../services/basemap.service';
import { CatalogStore, IndicatorOption } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { categoryPath, sortByCategoryTree } from '../../utils/category-tree';
import { groupIndicators, IndicatorGroup } from '../../utils/indicator-groups';
import { ObservationStore } from '../../services/observation-store.service';
import { PlaceStore } from '../../services/place-store.service';
import { placeFilesSeries } from '../../utils/place-file-profile';
import { rankMap, rankOrder, rankValues } from '../../utils/insights';
import { parseIndicatorKey } from '../../interfaces/catalog';
import { BoundaryCollection, GeoLevel } from '../../interfaces/geography';
import { LocatrixDataSource } from '../../services/data-source.service';
import {
  ChoroplethMapComponent,
  MapBoundaries,
  MapOverlay,
  MapTileBoundaries,
} from '../choropleth-map/choropleth-map.component';
import { LinkNoticeComponent } from '../link-notice/link-notice.component';
import { IconComponent } from '../icon/icon.component';
import { CopyLinkComponent } from '../copy-link/copy-link.component';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { SourceChipComponent } from '../source-chip/source-chip.component';
import { OpenInComponent } from '../open-in/open-in.component';
import { datasetLink } from '../../utils/app-links';
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import {
  citedNationalText,
  comparisonWithValue,
  indicatorScale,
  referenceVerdictClass,
  verdictIcon,
  verdictOf,
} from '../../utils/color-scale';
import { splitCoverageGaps, withCoverageGaps } from '../../utils/coverage-gaps';
import { downloadText, slug } from '../../utils/export';
import { flaggedSeries } from '../../utils/flags';
import { formatPeriod, formatValue } from '../../utils/format';
import { featureBounds } from '../../utils/geometry';
import { listInWords, lowerFirst } from '../../utils/text';
import { defaultMapLevel, mapLevels, overviewLevels } from '../../utils/map-levels';
import { CATEGORICAL, CHART_INK } from '../../utils/palette';
import { LineSeries } from '../charts/line-chart/line-chart.component';
import {
  EntityDetail,
  EntityDistribution,
  EntityPanelComponent,
} from '../entity-panel/entity-panel.component';
import { bandRankWords } from '../../utils/distribution';
import { GeoValueRow, GeoValueTableComponent } from '../geo-value-table/geo-value-table.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { settledFor, valueOf } from '../../utils/resource-value';
import {
  ExploreTab,
  exploreQuery,
  parseTab,
  pickPeriod,
  queryChanged,
  tabQuery,
} from '../../utils/explore-url-state';
import { sameYearsRequest, yearsRequest } from '../../utils/dataset-outline';
import { mapAttribution } from '../../utils/attribution';
import {
  boundaryCredit,
  creditLines,
  credits,
  dataDisclaimer,
  datasetCredit,
  jsonCredits,
} from '../../utils/download-credits';
import {
  joinNeeds,
  sameNeeds,
  ValueView,
  ViewContext,
  ViewedValues,
  viewNeeds,
  viewOptions,
  viewValues,
} from '../../utils/value-view';
import {
  parseValueView,
  nextValueView,
  ValueViewSource,
  valueViewNotice,
  valueViewQuery,
} from '../../utils/value-view-url';
import { ImageFooter } from '../../utils/image-credits';
import { ObservationIndex } from '../../utils/observation-index';
import { ValueViewControlComponent } from '../value-view-control/value-view-control.component';
import { PeriodPlayerComponent } from '../period-player/period-player.component';
import { periodPlay, PlaySubject, samePlaySubject } from '../period-player/period-play';
import { PlayScale } from '../../utils/period-range';
import { ImageExportComponent } from '../image-export/image-export.component';
import { defaultPeriod, KindOf, kindLabel, withKindLabel } from '../../utils/indicator-kind';
import { isCategorical, isRanked, traitFormat } from '../../utils/indicator-traits';
import { IndicatorDescriptionComponent } from '../indicator-description/indicator-description.component';

const NO_EXTRA: ReadonlyMap<string, ObservationIndex> = new Map();

/**
 * Map Explorer: pick an indicator and period, map it by the coarse boundary level or, where the dataset and the
 * boundaries exist, by the fine one or a level above the coarse one (`utils/map-levels.ts`, ADR-0035); inspect an
 * entity's trend and drill into the fine places of a coarse one.
 * Boundary levels and their names come from the catalog (plurals from `APP_CONFIG.countryContent`), never from
 * here. The view is in the query (`utils/explore-url-state.ts`): `dataset`, `indicator`, `level`, `period`, `place`;
 * once the data has loaded the page judges the opening link (a notice for each part it could not use) and rewrites the
 * URL in place to what it shows, so "Copy link" reopens exactly this view. The main indicator's values are read only
 * through the value view (`utils/value-view.ts`, wave 11; `values`, `from`, `pop` in the URL): as published, or
 * computed and marked.
 */
@Component({
  selector: 'lx-explore-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CopyLinkComponent,
    LinkNoticeComponent,
    RouterLink,
    MatButton,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    IndicatorSelectComponent,
    MatTabsModule,
    IconComponent,
    PageHeaderComponent,
    ChoroplethMapComponent,
    EntityPanelComponent,
    IndicatorDescriptionComponent,
    GeoValueTableComponent,
    SourceAttributionComponent,
    SourceChipComponent,
    OpenInComponent,
    ViewStateComponent,
    ValueFlagComponent,
    ValueViewControlComponent,
    PeriodPlayerComponent,
    ImageExportComponent,
  ],
  templateUrl: './explore.component.html',
  styleUrl: './explore.component.scss',
})
export class ExploreComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly placeStore = inject(PlaceStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly defaultBasemap = inject(APP_CONFIG).basemaps[0];
  private readonly appName = inject(APP_CONFIG).appName;
  private readonly countryContent = inject(APP_CONFIG).countryContent;
  /** The default basemap (ADR-0019), or boundaries only. */
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.defaultBasemap);

  /** Query params (router input binding). */
  readonly dataset = input<string>();
  readonly indicator = input<string>();
  readonly level = input<string>();
  readonly period = input<string>();
  readonly place = input<string>();
  /** The category filter (`category=<id>`) and the drill-down tab (`tab=uat`); named by their query keys. */
  readonly category = input<string>();
  readonly tab = input<string>();
  /** The value view (`utils/value-view-url.ts`): `values=published|change|capita|km2`, `from`, `pop`. */
  readonly values = input<string>();
  readonly from = input<string>();
  readonly pop = input<string>();

  protected readonly map = viewChild(ChoroplethMapComponent);

  /** Levels with published boundaries, coarse first. */
  private readonly boundaryLevels = this.catalog.boundaryLevels;
  /** The drill-down pair (county, municipality) and the levels above it (development regions); ADR-0035. */
  private readonly mapLevels = computed(() => mapLevels(this.boundaryLevels()));
  private readonly coarseLevel = computed<GeoLevel | null>(() => this.mapLevels().coarse);
  private readonly fineLevel = computed<GeoLevel | null>(() => this.mapLevels().fine);
  /** Levels an indicator needs to be listed: the coarse one or one above it. */
  private readonly listedLevels = computed(() => overviewLevels(this.mapLevels()));

  protected readonly categories = this.catalog.categoryOptions;
  /** The category the user chose, else the link's (an echo of this page's own write is not taken for the link's). */
  private readonly categoryChoice = linkedSignal<string | undefined, string | null>({
    source: () => this.category(),
    computation: (now, previous) =>
      !previous || this.fromOutside('category', previous.source, now)
        ? (now ?? null)
        : previous.value,
  });
  /** The category filter shown: the chosen one when the catalog has it, else none (all categories). */
  protected readonly categoryShown = computed(() => {
    const chosen = this.categoryChoice();
    return this.catalog.resolveCategory(chosen);
  });

  /** The indicators of the category shown (and its children); every indicator when none is chosen. */
  private readonly categoryOptionsShown = computed(() => {
    const category = this.categoryShown();
    const scope = category ? this.catalog.categoryScope(category) : null;
    return this.catalog
      .indicatorOptions()
      .filter((o) => !scope || scope.includes(o.dataset.category));
  });

  /**
   * The dataset groups in the order of the category tree, each headed by its category path ("Environment › Hazards ·
   * Earthquakes"); a top-level category's own datasets carry just its name (ADR-0047).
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
    const sorted = sortByCategoryTree(groups, (g) => categoryOfLabel.get(g.label) ?? '', infos);
    return sorted.map((g) => ({
      ...g,
      label: `${categoryPath(categoryOfLabel.get(g.label) ?? '', infos, (id) => this.catalog.categoryName(id))} · ${g.label}`,
    }));
  }

  /** Indicators that can be mapped at the map level, grouped by dataset for the picker. */
  protected readonly indicatorGroups = computed(() => {
    const options = this.categoryOptionsShown();
    const levels = this.listedLevels();
    return levels.length > 0 ? this.byCategory(groupIndicators(options, levels), options) : [];
  });

  protected readonly indicatorKey = linkedSignal<string | null>(() => {
    const fromQuery =
      this.dataset() && this.indicator() ? `${this.dataset()}/${this.indicator()}` : null;
    const available = this.indicatorGroups().flatMap((g) => g.items.map((i) => i.value));
    return fromQuery && available.includes(fromQuery) ? fromQuery : (available[0] ?? null);
  });

  protected readonly option = computed(() =>
    this.catalog.indicatorOption(parseIndicatorKey(this.indicatorKey() ?? '')),
  );
  protected readonly sources = computed(() =>
    this.catalog.sources(this.option()?.dataset.sourceIds ?? []),
  );

  /** Whether the selected dataset has values at the fine level, so it can be mapped by municipality. */
  protected readonly fineAvailable = computed(() => {
    const fine = this.fineLevel();
    return !!fine && (this.option()?.dataset.geoLevels.includes(fine) ?? false);
  });

  /** Level chosen with the switch (or the `level` query param); used only when the dataset has it. */
  protected readonly requestedLevel = linkedSignal<GeoLevel | null>(() => {
    const requested = this.level();
    return this.boundaryLevels().find((l) => l === requested) ?? this.coarseLevel();
  });
  /** The requested level when the dataset has it; else the dataset's default (the coarse level when it has it). */
  protected readonly mapLevel = computed<GeoLevel | null>(() => {
    const requested = this.requestedLevel();
    const levels = this.option()?.dataset.geoLevels;
    return requested && (levels ?? [this.coarseLevel()]).includes(requested)
      ? requested
      : defaultMapLevel(this.mapLevels(), levels);
  });
  protected readonly isFine = computed(
    () => !!this.fineLevel() && this.mapLevel() === this.fineLevel(),
  );
  protected readonly levelOptions = computed(() => {
    const levels = this.option()?.dataset.geoLevels;
    return this.boundaryLevels().map((id) => ({
      id,
      label: this.levelName(id),
      disabled: !(levels ?? [this.coarseLevel()]).includes(id),
    }));
  });
  /** Why a level is greyed out, in words under the filters (a disabled option shows no tooltip and takes no focus). */
  protected readonly levelHint = computed(() => {
    const options = this.levelOptions();
    const level = listInWords(
      options.filter((l) => !l.disabled).map((l) => this.levelName(l.id).toLowerCase()),
    );
    return options.some((l) => l.disabled) && level
      ? $localize`:Under the level switch when the finer level is greyed out; level is the coarse level in lower case, e.g. county@@places.explore.levelHint:This dataset is published by ${level}:level: only.`
      : null;
  });

  /** Parts of the opening link that could not be used, judged once its data has loaded; cleared when dismissed. */
  protected readonly linkNotices = signal<readonly string[]>([]);
  private linkChecked = false;

  protected dismissNotices(): void {
    this.linkNotices.set([]);
  }

  /**
   * Compares the link's parameters (`dataset`, `indicator`, `level`, `period`, `place`, `category`, `tab`) with what
   * the page shows. Runs once, when its data has loaded and before the URL is rewritten, so each fallback is said in words. The indicator
   * is judged against the catalog's indicators of the category shown.
   */
  private checkLink(): string[] {
    const coarse = this.coarseLevel();
    const options = this.catalog.indicatorOptions();
    if (!coarse || options.length === 0) {
      return [];
    }
    const notices: string[] = [];
    const dataset = this.dataset();
    const indicator = this.indicator();
    const category = this.category();
    if (category && !this.catalog.resolveCategory(category)) {
      notices.push(
        $localize`:Link notice; the category from the link is not one of the catalog's@@places.explore.noticeBadCategory:“${category}:category:” is not a category; showing all categories.`,
      );
    }
    const mappable = groupIndicators(this.categoryOptionsShown(), this.listedLevels()).flatMap(
      (g) => g.items.map((i) => i.value),
    );
    const fromQuery = dataset && indicator ? `${dataset}/${indicator}` : null;
    const shown = fromQuery && mappable.includes(fromQuery) ? fromQuery : (mappable[0] ?? null);
    const shownName = this.catalog.indicatorOption(parseIndicatorKey(shown ?? ''))?.indicator.name;
    const instead = shownName
      ? $localize`:Ends a link notice, after a semicolon; name is the indicator shown instead@@places.explore.noticeShowing:; showing ${shownName}:name:`
      : '';
    if (fromQuery && fromQuery !== shown) {
      notices.push(
        $localize`:Link notice; key is the dataset/indicator from the link, instead is the ending "; showing …" or nothing@@places.explore.noticeNotMappable:“${fromQuery}:key:” is not an indicator that can be mapped here${instead}:instead:.`,
      );
    } else if (!fromQuery && (dataset || indicator)) {
      notices.push(
        dataset
          ? $localize`:Link notice; instead is the ending "; showing …" or nothing@@places.explore.noticeNoIndicator:The link names the dataset “${dataset}:dataset:” but no indicator${instead}:instead:.`
          : $localize`:Link notice; instead is the ending "; showing …" or nothing@@places.explore.noticeNoDataset:The link names the indicator “${indicator}:indicator:” but no dataset${instead}:instead:.`,
      );
    }
    const level = this.level();
    if (level && !this.boundaryLevels().some((l) => l === level)) {
      const coarseName = this.levelName(coarse);
      notices.push(
        $localize`:Link notice; level is the level from the link, shown is the level name shown instead, e.g. County@@places.explore.noticeNotLevel:“${level}:level:” is not a map level; showing ${coarseName}:shown:.`,
      );
    } else if (level && shown) {
      // A level the shown dataset is not published at (municipalities, or regions above the counties).
      const option = this.catalog.indicatorOption(parseIndicatorKey(shown));
      if (option && !option.dataset.geoLevels.includes(level as GeoLevel)) {
        const name = option.indicator.name;
        const fineName = lowerFirst(this.levelName(level as GeoLevel));
        const coarseName = this.levelName(
          defaultMapLevel(this.mapLevels(), option.dataset.geoLevels),
        );
        notices.push(
          $localize`:Link notice; level is the fine level in lower case, shown the level name shown instead, e.g. County@@places.explore.noticeNoFineValues:${name}:indicator: has no values by ${fineName}:level:; showing ${coarseName}:shown:.`,
        );
      }
    }
    // The period of another indicator than the link's is not judged: the indicator's notice says enough.
    const period = this.period();
    const option = this.option();
    const shownPeriod = this.selectedPeriod();
    if (period && option && (!fromQuery || fromQuery === shown) && period !== shownPeriod) {
      const name = option.indicator.name;
      notices.push(
        shownPeriod
          ? $localize`:Link notice; the indicator has no values for the period from the link; shown is the period shown instead, e.g. 2024@@places.explore.noticeBadPeriod:${name}:indicator: has no values for “${period}:period:”; showing ${formatPeriod(shownPeriod)}:shown:.`
          : $localize`:Link notice; the indicator has no values for the period from the link, nor for any other@@places.explore.noticeBadPeriodNone:${name}:indicator: has no values for “${period}:period:”.`,
      );
    }
    // A former id (ADR-0023) selects its place silently; the URL is then rewritten to the current id.
    const place = this.place();
    if (place && this.selectedId() !== this.geography.currentId(place)) {
      const entity = this.geography.entity(this.geography.currentId(place));
      const levelNoun = this.levelNoun();
      notices.push(
        entity
          ? $localize`:Link notice; the place from the link is not at the level the map shows; level is a level name in lower case, e.g. county@@places.explore.noticePlaceLevel:${entity.name}:place: is not on the map by ${levelNoun}:level:; no place is selected.`
          : $localize`:Link notice; the place from the link is unknown@@places.explore.noticeBadPlace:“${place}:place:” is not a place on this map.`,
      );
    }
    const askedTab = this.tab();
    if (askedTab) {
      if (!parseTab(askedTab).ok) {
        notices.push(
          $localize`:Link notice; the tab from the link is not one of the tabs under the map@@places.explore.noticeBadTab:“${askedTab}:tab:” is not a tab; showing the ranking.`,
        );
      } else if (askedTab === 'uat' && this.tabShown() !== 'uat') {
        notices.push(
          $localize`:Link notice; the drill-down tab needs a selected place@@places.explore.noticeTabNeedsPlace:The drill-down tab needs a selected place; showing the ranking.`,
        );
      }
    }
    const values = valueViewNotice(
      { values: this.values(), from: this.from(), pop: this.pop() },
      this.valueView(),
      this.viewOptions(),
      option?.indicator.name ?? '',
    );
    return values ? [...notices, values] : notices;
  }

  /** Levels whose tiles could not be read: drawn from their GeoJSON instead. */
  private readonly failedTiles = signal<readonly GeoLevel[]>([]);
  /** The map level as vector tiles (ADR-0016 amendment), when the catalog publishes them. */
  private readonly tiles = computed<MapTileBoundaries | null>(() => {
    const level = this.mapLevel();
    const tiles = this.catalog.boundaryTiles(level);
    if (!level || !tiles || this.failedTiles().includes(level)) {
      return null;
    }
    return {
      url: new URL(this.dataSource.artifactUrl(tiles.path), document.baseURI).href,
      layer: tiles.layer,
      ids: this.places().map((p) => p.id),
    };
  });
  /** The map level's GeoJSON, unless it is drawn from tiles. */
  protected readonly boundaries = rxResource({
    params: () => (this.tiles() ? undefined : (this.mapLevel() ?? undefined)),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  /** County borders drawn over the municipality fill. */
  private readonly coarseBoundaries = rxResource({
    params: () => (this.isFine() ? (this.coarseLevel() ?? undefined) : undefined),
    stream: ({ params }) => this.geography.boundaries(params),
  });
  protected readonly overlay = computed<MapOverlay | null>(() => {
    const coarse = valueOf(this.coarseBoundaries);
    return this.isFine() && coarse
      ? {
          boundaries: coarse,
          color: '#3c4043',
          width: 1.2,
          attribution: this.attributionFor(this.coarseLevel()),
        }
      : null;
  });
  /** Which periods the indicator has per level; for a dataset published per year, without loading its rows. */
  protected readonly outline = rxResource({
    params: () => this.option()?.dataset.id,
    stream: ({ params }) => this.observations.outline(params),
  });
  /** The observations of the shown period's year (all of a one-file dataset; ADR-0009 amendment). */
  private readonly indexRequest = computed(
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.selectedPeriod()]),
    { equal: sameYearsRequest },
  );
  protected readonly index = rxResource({
    params: () => this.indexRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  /**
   * The selected place's file and the country's (ADR-0037), for the trend of a dataset published per year: two small
   * files instead of every year. Null when either has none (or fails); every year is then read as before.
   */
  protected readonly seriesFiles = rxResource({
    params: () => {
      const entity = this.geography.entity(this.selectedId());
      const country = this.geography.country();
      return entity && country && valueOf(this.outline)?.perYear ? { entity, country } : undefined;
    },
    stream: ({ params }) =>
      forkJoin([
        this.placeStore.place(params.entity.level, params.entity.id),
        this.placeStore.place(params.country.level, params.country.id),
      ]).pipe(
        map(([place, country]) =>
          place && country
            ? new Map([
                [place.id, place],
                [country.id, country],
              ])
            : null,
        ),
        catchError(() => of(null)),
      ),
  });
  /** The selected place's and the country's series from their files; null when every year is read instead. */
  private readonly fileSeries = computed(() => {
    const files = valueOf(this.seriesFiles);
    const option = this.option();
    const id = this.selectedId();
    return files && option && id
      ? placeFilesSeries(
          files,
          [id, this.geography.countryCode],
          option.dataset,
          option.indicator.id,
        )
      : null;
  });
  /** Every year of a dataset published per year, loaded for the selected place's time series without its file. */
  protected readonly seriesIndex = rxResource({
    params: () =>
      this.selectedId() &&
      valueOf(this.outline)?.perYear &&
      !this.seriesFiles.isLoading() &&
      !this.fileSeries()
        ? this.option()?.dataset.id
        : undefined,
    stream: ({ params }) => this.observations.index(params),
  });

  protected readonly boundaryCollection = computed<MapBoundaries | undefined>(
    () => this.tiles() ?? valueOf(this.boundaries),
  );
  /** Set while the GeoJSON of a tiled level is downloaded for an export. */
  protected readonly exporting = signal(false);
  protected readonly exportFailed = signal(false);

  /** Places drawn on the map (counties or municipalities). */
  private readonly places = computed(() => {
    const level = this.mapLevel();
    return level ? this.geography.atLevel(level) : [];
  });
  private readonly placeIds = computed(() => new Set(this.places().map((c) => c.id)));

  protected readonly periods = computed(() => {
    const outline = valueOf(this.outline);
    const option = this.option();
    const level = this.mapLevel();
    if (!outline || !option || !level || outline.datasetId !== option.dataset.id) {
      return [];
    }
    return outline.periods(option.indicator.id, level, this.placeIds()).slice().reverse();
  });
  protected readonly periodOptions = computed(() =>
    this.periods().map((p) => ({ label: formatPeriod(p), value: p })),
  );

  /**
   * The period mapped: the link's (`period`) when the indicator has it, else the one chosen before (kept when switching
   * indicators if it exists there), else the latest.
   */
  protected readonly selectedPeriod = linkedSignal<
    {
      readonly periods: string[];
      readonly linked: string | undefined;
      readonly indicator: KindOf | undefined;
    },
    string | undefined
  >({
    source: () => ({
      periods: this.periods(),
      linked: this.period(),
      indicator: this.option()?.indicator,
    }),
    computation: (now, previous) =>
      pickPeriod(
        now.periods,
        now.linked,
        previous?.value,
        !previous || this.fromOutside('period', previous.source.linked, now.linked),
        // A modelled indicator opens on the period containing this year, not 2100 (ADR-0041).
        defaultPeriod(now.periods, now.indicator, now.periods[0]),
      ),
  });

  /** The place the link names (`place`; a former id gives its current place, ADR-0023), if the map shows its level. */
  private readonly linkedPlace = computed(() => {
    const entity = this.geography.entity(this.geography.currentId(this.place()));
    return entity && entity.level === this.mapLevel() ? entity.id : null;
  });

  /**
   * The query values this page last navigated to. The router echoes each write back through the inputs a little
   * later, so a quick second change (N then P on the map, the player's frames) could otherwise be undone by the echo
   * of the first.
   */
  private readonly written = new Map<string, string | null>();

  /** Whether a link value that changed from `before` to `now` came from outside, not as the echo of this page's write. */
  private fromOutside(
    key: string,
    before: string | null | undefined,
    now: string | null | undefined,
  ): boolean {
    return (before ?? null) !== (now ?? null) && this.written.get(key) !== (now ?? null);
  }

  /** Selected place: the link's, then the user's choice; cleared when the map level changes. */
  protected readonly selectedId = linkedSignal<
    { readonly level: GeoLevel | null; readonly linked: string | null },
    string | null
  >({
    source: () => ({ level: this.mapLevel(), linked: this.linkedPlace() }),
    computation: (now, previous) =>
      !previous || this.fromOutside('place', previous.source.linked, now.linked)
        ? now.linked
        : now.level !== previous.source.level
          ? null
          : previous.value,
  });

  /** A place from the link to bring into view once the map level's boundaries are there. */
  private readonly pendingFit = signal<string | null>(null);

  /** Everything the opening link names has loaded (or failed), so the URL may be judged and rewritten. */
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

  // ── The value view (wave 11): which values of the main indicator the map, tables and downloads show ──
  /** What the value-view branches may look at, at a level. */
  private viewContextAt(level: GeoLevel | null): ViewContext | null {
    const option = this.option();
    const period = this.selectedPeriod();
    return option && level && period
      ? {
          subject: { dataset: option.dataset, indicator: option.indicator, level, period },
          periods: this.periods(),
          content: this.countryContent,
          datasets: this.catalog.datasets(),
        }
      : null;
  }
  private readonly viewContext = computed(() => this.viewContextAt(this.mapLevel()));
  /** What the values control offers for the indicator shown. */
  protected readonly viewOptions = computed(() => viewOptions(this.viewContext()));
  /** The view the link names, as written (null when malformed). */
  private readonly askedView = computed(() =>
    parseValueView({ values: this.values(), from: this.from(), pop: this.pop() }),
  );
  /**
   * The view shown (`nextValueView`): the one the link names (`values`, `from`, `pop`) while the view still follows it,
   * once offered (the options wait for the periods); else the one chosen before when still offered, else published.
   */
  protected readonly valueView = linkedSignal<ValueViewSource, ValueView>({
    source: () => ({ asked: this.askedView(), options: this.viewOptions() }),
    computation: nextValueView,
  });
  /** The other datasets the view needs, at the map level and the drill-down level (none for published values). */
  private readonly viewNeeds = computed(
    () => {
      const view = this.valueView();
      const map = this.viewContext();
      const fine = this.hasUatData() ? this.viewContextAt(this.fineLevel()) : null;
      return joinNeeds(map ? viewNeeds(view, map) : [], fine ? viewNeeds(view, fine) : []);
    },
    { equal: sameNeeds },
  );
  /** The indexes the view needs, loaded with the main dataset (same loading state). */
  protected readonly viewExtra = rxResource({
    params: () => (this.viewNeeds().length > 0 ? this.viewNeeds() : undefined),
    stream: ({ params }) => this.observations.viewInputs(params),
  });
  /** The view's values at a level for some places; null while the main index or the view's inputs load. */
  private viewedAt(level: GeoLevel | null, placeIds: ReadonlySet<string>): ViewedValues | null {
    const context = this.viewContextAt(level);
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
      placeIds,
      index,
      extra: valueOf(this.viewExtra) ?? NO_EXTRA,
      context,
    });
  }
  /** The main indicator's values on the map, as the value view gives them. */
  protected readonly viewed = computed(() => this.viewedAt(this.mapLevel(), this.placeIds()));

  protected setValueView(view: ValueView): void {
    this.valueView.set(view);
  }

  /** The main indicator's values shown, as the value view gives them. */
  protected readonly shownValues = computed<ReadonlyMap<string, number>>(
    () => this.viewed()?.values() ?? new Map(),
  );

  /** The values split into measurements and coverage gaps ("none mapped", ADR-0027). */
  private readonly measured = computed(() =>
    splitCoverageGaps(
      this.shownValues(),
      valueOf(this.index),
      this.option()?.dataset,
      this.option()?.indicator.id,
      this.selectedPeriod(),
    ),
  );

  /**
   * Green above / red below the reference (the national value of a rate, else the average of the places shown);
   * better/worse when the indicator has a direction (ADR-0015). Classes from measured values only, coverage gaps
   * drawn hatched (ADR-0027).
   */
  // ── Play through time (wave 11, agent H): the player's loader, and its one colour scale over the range played ──
  /**
   * Set by the period player while a play is under way (owner, question 3): every measured value of the range played
   * and one reference, so a colour means the same value in every frame. Null: the classes come from the values shown.
   */
  protected readonly scaleRange = signal<PlayScale | null>(null);
  private readonly scaleValues = computed(
    () => this.scaleRange()?.values ?? [...this.measured().measured.values()],
  );
  private readonly periodPlay = periodPlay();
  /** What the player plays: the indicator at the map level in the value view shown (not the period). */
  private readonly playSubject = computed<PlaySubject | null>(
    () => {
      const option = this.option();
      const level = this.mapLevel();
      return option && level
        ? {
            context: {
              subject: { dataset: option.dataset, indicator: option.indicator, level, period: '' },
              periods: this.periods(),
              content: this.countryContent,
              datasets: this.catalog.datasets(),
            },
            view: this.valueView(),
            placeIds: this.placeIds(),
            countryCode: this.geography.countryCode,
            countryName: this.countryName(),
          }
        : null;
    },
    { equal: samePlaySubject },
  );
  protected readonly playPrepare = computed(() => {
    const subject = this.playSubject();
    return subject ? this.periodPlay(subject) : null;
  });
  /** The period shown is still loading: the player waits before the next. */
  protected readonly playBusy = computed(
    () => this.index.isLoading() || this.viewExtra.isLoading(),
  );
  /** The indicator's direction, and how the view's values pick their colour reference (`ViewedValues.aggregation`). */
  private readonly scaleIndicator = computed(() => {
    const indicator = this.option()?.indicator;
    return indicator
      ? {
          direction: indicator.direction,
          aggregation: this.viewed()?.aggregation ?? indicator.aggregation,
          // Sensitive, categorical and money indicators (ADR-0048, ADR-0046): their colours, legend and notes.
          sensitivity: indicator.sensitivity,
          categories: indicator.categories,
          moneyBasis: indicator.moneyBasis,
          // A cited target (ADR-0057) is in the published unit: not for a computed view (change, per inhabitant).
          ...(indicator.reference && !this.viewed()?.computed
            ? { reference: indicator.reference }
            : {}),
        }
      : undefined;
  });
  protected readonly scale = computed(() =>
    withCoverageGaps(
      indicatorScale(
        this.scaleValues(),
        this.scaleIndicator(),
        this.scaleRange()?.reference ?? { value: this.nationalValue(), label: this.countryName() },
        this.selectedPeriod(),
      ),
      this.measured(),
    ),
  );
  protected readonly unit = computed(
    () => this.viewed()?.unit ?? this.option()?.indicator.unit ?? '',
  );
  protected readonly decimals = computed(
    () => this.viewed()?.decimals ?? this.option()?.indicator.decimals ?? 0,
  );
  protected readonly formatFn = computed(() => {
    const unit = this.unit();
    const decimals = this.decimals();
    // A categorical value prints its label (ADR-0048).
    return traitFormat(this.option()?.indicator, (v: number) => formatValue(v, unit, decimals));
  });

  protected readonly rankingRows = computed<GeoValueRow[]>(() => {
    const viewed = this.viewed();
    const option = this.option();
    if (!viewed || !option || !this.selectedPeriod()) {
      return [];
    }
    // Coverage gaps ("none mapped", ADR-0027) get no rank; sensitive and categorical values none at all (ADR-0048).
    const rankById = isRanked(option.indicator)
      ? rankMap(rankValues(this.measured().measured, option.indicator.direction))
      : new Map<string, number>();
    const fine = this.isFine();
    return this.places().map((c) => ({
      id: c.id,
      name: c.name,
      detail: fine ? this.placeDetail(c.id) : undefined,
      value: this.shownValues().get(c.id) ?? null,
      rank: rankById.get(c.id) ?? null,
      flag: viewed.flag(c.id),
    }));
  });

  /** Municipality values inside the selected county (county map), when the dataset has them. */
  protected readonly hasUatData = computed(
    () => this.fineAvailable() && this.mapLevel() === this.coarseLevel(),
  );
  /** The fine places inside the selected county and their values in the view shown (the drill-down table). */
  private readonly uatViewed = computed(() => {
    const countyId = this.selectedId();
    const fine = this.fineLevel();
    if (!countyId || !this.hasUatData() || !fine) {
      return null;
    }
    const uats = this.geography.children(countyId).filter((e) => e.level === fine);
    const viewed = this.viewedAt(fine, new Set(uats.map((u) => u.id)));
    return viewed ? { uats, viewed } : null;
  });
  protected readonly uatRows = computed<GeoValueRow[]>(() => {
    const drill = this.uatViewed();
    const option = this.option();
    if (!drill || !option) {
      return [];
    }
    const { uats, viewed } = drill;
    // Coverage gaps ("none mapped", ADR-0027) get no rank.
    const measured = splitCoverageGaps(
      viewed.values(),
      valueOf(this.index),
      option.dataset,
      option.indicator.id,
      this.selectedPeriod(),
    ).measured;
    const rankById = isRanked(option.indicator)
      ? rankMap(rankValues(measured, option.indicator.direction))
      : new Map<string, number>();
    return uats.map((u) => ({
      id: u.id,
      name: u.name,
      detail: this.placeDetail(u.id, false),
      value: viewed.value(u.id) ?? null,
      rank: rankById.get(u.id) ?? null,
      flag: viewed.flag(u.id),
    }));
  });

  protected readonly tabShown = linkedSignal<
    {
      readonly id: string | null;
      readonly linked: string | undefined;
      readonly drill: boolean;
    },
    ExploreTab
  >({
    source: () => ({
      id: this.selectedId(),
      linked: this.tab(),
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
        this.fromOutside('tab', previous.source.linked, now.linked);
      return fromLink ? parseTab(now.linked).tab : previous.value;
    },
  });

  /** The source's flag on a place's mapped value, in words (map tooltip); null when it has none. */
  protected readonly flagOf = computed(() => {
    const viewed = this.viewed();
    // A computed value's inputs come first ("computed from … in 2020 and … in 2024"), then its flag (ADR-0030).
    return (id: string) =>
      [viewed?.describe?.(id), viewed?.flag(id)?.label].filter((t) => !!t).join('; ') || null;
  });
  /** The flag of the national value shown in the side panel. */
  protected readonly nationalFlag = computed(
    () => this.viewed()?.flag(this.geography.countryCode) ?? null,
  );

  protected readonly nationalValue = computed(() => this.viewed()?.countryValue);

  protected readonly selectedDetail = computed<EntityDetail | null>(() => {
    const id = this.selectedId();
    const entity = this.geography.entity(id);
    const index = valueOf(this.index);
    const option = this.option();
    if (!entity || !index || !option || index.datasetId !== option.dataset.id) {
      return null;
    }
    // A dataset published per year has only the shown year in `index`: the time series reads the place files, else
    // every year, and is drawn once they have loaded.
    const all = valueOf(this.outline)?.perYear ? valueOf(this.seriesIndex) : index;
    const fromFiles = this.fileSeries();
    const seriesOf = (id: string) =>
      fromFiles
        ? (fromFiles.get(id) ?? [])
        : all?.datasetId === option.dataset.id
          ? flaggedSeries(all, option.dataset, option.indicator.id, id)
          : [];
    // The model band around the line (ADR-0041 amendment), from the same dataset's bound indicators.
    const band = option.indicator.band;
    const bound = (indicatorId: string) =>
      all?.datasetId === option.dataset.id
        ? flaggedSeries(all, option.dataset, indicatorId, entity.id)
        : [];
    const low = band ? bound(band.low) : [];
    const high = band ? bound(band.high) : [];
    const series: LineSeries[] = [
      {
        id: entity.id,
        name: entity.name,
        color: CATEGORICAL[0],
        points: seriesOf(entity.id),
        ...(band && low.length > 0 && high.length > 0
          ? { band: { label: band.label, low, high } }
          : {}),
      },
    ];
    // For non-additive measures (rates, per-capita) the national value is a meaningful reference line.
    const country = this.geography.country();
    const national = seriesOf(this.geography.countryCode);
    if (option.indicator.aggregation === 'none' && national.length > 0 && country) {
      series.push({
        id: country.id,
        name: country.name,
        color: CHART_INK.secondary,
        points: national,
      });
    }
    const row = this.rankingRows().find((r) => r.id === entity.id);
    const viewed = this.viewed();
    const value = this.shownValues().get(entity.id);
    const reference = this.scale().reference;
    const gap = this.measured().gaps.has(entity.id);
    const verdict =
      reference && value !== undefined && entity.id !== country?.id && !gap
        ? verdictOf(value, reference.value, reference.direction)
        : undefined;
    return {
      id: entity.id,
      name: entity.name,
      levelLabel: this.levelName(entity.level),
      context: entity.level === this.fineLevel() ? this.placeDetail(entity.id) : undefined,
      value,
      comparison:
        reference && verdict
          ? {
              verdict,
              icon: verdictIcon(verdict, reference.sense),
              tone: referenceVerdictClass(verdict, reference),
              text: comparisonWithValue(verdict, reference, this.formatFn()),
              // A cited target (ADR-0057): its act linked, the country's value kept in words.
              ...(reference.cited
                ? {
                    citation: { text: reference.cited.citation, url: reference.cited.url },
                    national: citedNationalText(reference, this.formatFn()),
                  }
                : {}),
            }
          : undefined,
      rank: row?.rank ?? undefined,
      of: this.measured().measured.size,
      flag: this.selectedPeriod() !== undefined ? (viewed?.flag(entity.id) ?? null) : null,
      inputs: viewed?.describe?.(entity.id) ?? null,
      series,
      // The trend shows published values, in the indicator's unit, under a computed value (ADR-0030).
      ...(viewed?.computed
        ? { seriesUnit: { unit: option.indicator.unit, decimals: option.indicator.decimals } }
        : {}),
    };
  });

  /** Where the selected place's value sits among the places shown (roadmap D3); null without a measured value. */
  protected readonly selectedDistribution = computed<EntityDistribution | null>(() => {
    const id = this.selectedId();
    const option = this.option();
    const measured = this.measured().measured;
    // Category codes have no distribution (ADR-0048).
    return id &&
      option &&
      measured.has(id) &&
      measured.size >= 2 &&
      !isCategorical(option.indicator)
      ? {
          values: this.shownValues(),
          scale: this.scale(),
          direction: option.indicator.direction,
          places: this.placesNoun(),
          format: this.formatFn(),
        }
      : null;
  });

  /** The selected place's level and id, for its place file (ADR-0037). */
  private readonly selectedPlace = computed(
    () => {
      const entity = this.geography.entity(this.selectedId());
      return entity ? { level: entity.level, id: entity.id } : undefined;
    },
    { equal: (a, b) => a?.id === b?.id && a?.level === b?.level },
  );
  /** The selected place's file; null when the catalog lists none for its level (older catalogs). */
  private readonly placeFile = rxResource({
    params: () => this.selectedPlace(),
    stream: ({ params }) => this.placeStore.place(params.level, params.id),
  });
  /**
   * "4th highest of 636 UATs with 1,512–2,480 inhabitants (2026)": the rank among places of a similar size, from the
   * place file, for the indicator and period shown (the file ranks the latest period only).
   */
  protected readonly bandRank = computed(() => {
    if (this.placeFile.error()) {
      return $localize`:Shown in the selected place's panel when its file with the rank among places of a similar size failed to load@@position.explore.bandFailed:The rank among places of a similar size could not be loaded.`;
    }
    const file = valueOf(this.placeFile);
    const option = this.option();
    if (!file || !option || file.id !== this.selectedId()) {
      return null;
    }
    const latest = file.datasets
      .find((d) => d.id === option.dataset.id)
      ?.indicators.find((i) => i.id === option.indicator.id)?.latest;
    // The file ranks published values: no band rank beside a computed value (ADR-0030).
    return latest &&
      latest.period === this.selectedPeriod() &&
      latest.bandOf &&
      !this.viewed()?.computed
      ? bandRankWords(
          latest,
          file.peers.band,
          option.indicator.direction,
          this.catalog.levelCount(file.level, latest.bandOf),
        )
      : null;
  });

  protected readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );
  protected readonly periodLabel = computed(() => formatPeriod(this.selectedPeriod()));
  /** What rank 1 means for the mapped indicator (ADR-0015). */
  protected readonly rankOrder = computed(() => rankOrder(this.option()?.indicator.direction));
  /** The value column's note in the tables: the view's label and "Modelled (RCP4.5)" (ADR-0041); null when neither. */
  protected tableNote(viewLabel: string | null | undefined): string | null {
    return withKindLabel(viewLabel ?? '', this.option()?.indicator) || null;
  }
  /** "Modelled (RCP4.5)" under each value in the map's tooltip; null for an observed indicator (ADR-0041). */
  protected readonly kindNote = computed(() => kindLabel(this.option()?.indicator));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    const label = this.viewed()?.label;
    const fixed = this.scaleRange()?.label;
    return o
      ? withKindLabel(
          [
            o.indicator.name,
            this.periodLabel(),
            ...(label ? [label] : []),
            ...(fixed ? [fixed] : []),
          ].join(', '),
          o.indicator,
        )
      : '';
  });
  /** The indicator's name, with a computed view's label ("Population, % change 2020–2024 (computed)"). */
  protected readonly valueName = computed(() => {
    const label = this.viewed()?.label;
    const name = this.option()?.indicator.name ?? '';
    return label ? `${name}, ${label}` : name;
  });
  protected readonly levelNoun = computed(() => lowerFirst(this.levelName(this.mapLevel())));
  /** "Counties", "Municipalities": the map level's plural name, for the ranking table. */
  protected readonly placesLabel = computed(() => this.catalog.levelPlural(this.mapLevel()));
  /** The fine level's plural name and the coarse level's name in a sentence, for the drill-down table. */
  protected readonly finePlural = computed(() => this.catalog.levelPlural(this.fineLevel()));
  /** The same inside a sentence ("municipalities"): the tables' counts and filter labels. */
  protected readonly placesNoun = computed(() => lowerFirst(this.placesLabel()));
  protected readonly fineNoun = computed(() => lowerFirst(this.finePlural()));
  protected readonly fineNounOne = computed(() => lowerFirst(this.levelName(this.fineLevel())));
  protected readonly coarseNoun = computed(() => lowerFirst(this.levelName(this.coarseLevel())));
  /** "by county or, where the data exists, by municipality (UAT)", from the catalog's boundary levels. */
  protected readonly subtitle = computed(() => {
    const by = (l: GeoLevel) => {
      const level = lowerFirst(this.levelName(l));
      return $localize`:Part of the Explore subtitle, e.g. by county; level is a level name in lower case@@places.explore.byLevel:by ${level}:level:`;
    };
    // The coarse level first, then the others where the data exists (regions above it, municipalities below).
    const { coarse: main, fine: below, extra } = this.mapLevels();
    const coarse = main ? by(main) : undefined;
    const fine = orInWords([...extra, ...(below ? [below] : [])].map(by));
    const where = coarse
      ? fine
        ? $localize`:Part of the Explore subtitle; coarse and fine are e.g. by county and by municipality@@places.explore.byLevels:${coarse}:coarse: or, where the data exists, ${fine}:fine:`
        : coarse
      : $localize`:Part of the Explore subtitle when the catalog has no boundary level@@places.explore.byPlace:by place`;
    return $localize`:Subtitle of the Explore page; where is e.g. by county or, where the data exists, by municipality@@places.explore.subtitle:Choose an indicator and a period to map it ${where}:where:. Select a place for its trend.`;
  });
  /** What the map says to screen readers: "Choropleth map of Population by county". */
  protected readonly mapLabel = computed(() => {
    const name =
      this.option()?.indicator?.name ??
      $localize`:Stands in for the indicator name in the map's accessible name@@places.explore.mapLabelIndicator:indicator`;
    const level = this.levelNoun();
    return $localize`:Accessible name of the map; level is a level name in lower case@@places.explore.mapLabel:Choropleth map of ${name}:indicator: by ${level}:level:`;
  });
  protected readonly loadingMessage = computed(() =>
    this.boundaries.isLoading()
      ? $localize`:Over the map while the boundaries load@@places.explore.loadingBoundaries:Loading boundaries…`
      : $localize`:Over the map while the values load@@places.explore.loadingObservations:Loading observations…`,
  );
  /**
   * The drill-down tab and table: "Municipalities in Cluj", or before a county is chosen "Municipalities (select a
   * county)".
   */
  protected readonly drillLabel = computed(() => {
    const plural = this.finePlural();
    const county = this.selectedCountyName();
    const coarse = this.coarseNoun();
    return county
      ? $localize`:Tab of the fine places inside the selected place, e.g. Municipalities in Cluj@@places.explore.drillIn:${plural}:places: in ${county}:place:`
      : $localize`:Disabled tab of the fine places before a place is selected; level is the coarse level in lower case, e.g. county@@places.explore.drillSelect:${plural}:places: (select a ${coarse}:level:)`;
  });

  protected readonly selectedCountyName = computed(
    () => this.geography.entity(this.selectedId())?.name ?? '',
  );
  protected readonly bbox = computed(() => this.catalog.country()?.bbox ?? null);
  /** Boundary attribution, plus the dataset's own licence attribution when it has one (ODbL, ADR-0018). */
  protected readonly boundaryAttribution = computed(() =>
    mapAttribution(this.attributionFor(this.mapLevel()), [this.option()?.dataset], (ids) =>
      this.catalog.sources(ids),
    ),
  );
  protected readonly exportContext = computed(() => {
    const o = this.option();
    return o
      ? `${o.dataset.title}; ${o.indicator.name}; ${formatPeriod(this.selectedPeriod())}; ${this.sources()
          .map((s) => s.attribution)
          .join(' | ')}`
      : '';
  });
  /**
   * Note rows (sources, licences, computed values) of the table CSVs: the map level's, and a county's municipalities'.
   */
  protected readonly exportNotes = computed(() => [
    ...(this.viewed()?.notes ?? []),
    ...creditLines(credits([this.valueCredit(this.mapLevel())], this.appName)),
  ]);
  protected readonly municipalityNotes = computed(() => [
    ...(this.uatViewed()?.viewed.notes ?? []),
    ...creditLines(credits([this.valueCredit(this.fineLevel())], this.appName)),
  ]);
  /** The drill-down table's computed label and input columns (wave 11). */
  protected readonly uatView = computed(() => this.uatViewed()?.viewed ?? null);
  /**
   * Why the drill-down table shows other values than asked, or divides by another population than the map (ADR-0057):
   * the view's reason, else its notice; null for the published values.
   */
  protected readonly uatNotice = computed(() => {
    const view = this.uatView();
    return view && this.valueView().kind !== 'published'
      ? (view.unavailable ?? view.notice ?? null)
      : null;
  });
  protected readonly exportName = computed(() => {
    const view = this.valueView();
    const suffix = view.kind === 'published' ? '' : `-${valueViewQuery(view).values}`;
    return `${this.option()?.indicator.id ?? 'indicator'}-${this.selectedPeriod() ?? ''}${suffix}`;
  });
  /** What a downloaded image of the map says under it (wave 11, agent E; owner, question 6). */
  protected readonly imageFooter = computed<ImageFooter | null>(() => {
    const o = this.option();
    const viewed = this.viewed();
    return o && viewed
      ? {
          title: this.legendTitle(),
          scale: this.scale(),
          format: this.formatFn(),
          computed: viewed.computed,
          notes: viewed.notes,
          attributions: [
            ...new Set(
              [
                ...this.sources().map((s) => s.attribution),
                this.attributionFor(this.mapLevel()),
              ].filter((a) => !!a),
            ),
          ],
          disclaimer: dataDisclaimer(this.appName),
        }
      : null;
  });

  /** A place's name, for what the map says to screen readers. */
  protected readonly placeName = (id: string): string | undefined =>
    this.geography.entity(id)?.name;

  protected selectEntity(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  constructor() {
    // Once the data has loaded: judge the opening link (once), then keep the URL equal to the view shown.
    effect(() => {
      if (!this.ready()) {
        return;
      }
      const option = this.option();
      const params = exploreQuery({
        dataset: option?.dataset.id ?? null,
        indicator: option?.indicator.id ?? null,
        level: this.mapLevel(),
        period: this.selectedPeriod() ?? null,
        place: this.selectedId(),
        category: this.categoryShown(),
        tab: tabQuery(this.tabShown()),
      });
      const values = valueViewQuery(this.valueView());
      // Also when the link changes, so a late echo of an earlier write is corrected to the view shown.
      this.place();
      this.period();
      this.category();
      this.tab();
      untracked(() => {
        if (!this.linkChecked) {
          this.linkChecked = true;
          this.linkNotices.set(this.checkLink());
          const place = this.selectedId();
          if (place && this.isFine()) {
            this.pendingFit.set(place);
          }
        }
        this.writeUrl({ ...params, ...values });
      });
    });

    // Bring a small place from the link into view once the level's boundaries (or tiles) are there.
    effect(() => {
      const id = this.pendingFit();
      if (!id || (!this.tiles() && !valueOf(this.boundaries))) {
        return;
      }
      untracked(() => {
        this.pendingFit.set(null);
        if (this.selectedId() === id && this.isFine()) {
          this.frame(id);
        }
      });
    });
  }

  /** The indicator shown, for the links that open it on other pages. */
  protected readonly indicatorRef = computed(() => {
    const o = this.option();
    return o ? { datasetId: o.dataset.id, indicatorId: o.indicator.id } : null;
  });
  protected readonly datasetPage = computed(() => {
    const o = this.option();
    return datasetLink(o?.dataset.id ?? '', o?.indicator.id);
  });

  /** A suggested period (the place has a value there), only if the page offers it. */
  protected selectPeriod(period: string): void {
    if (this.periods().includes(period)) {
      this.selectedPeriod.set(period);
    }
  }

  /** From the table: select the place and, for small areas, bring it into view. */
  protected selectFromTable(id: string): void {
    this.selectEntity(id);
    if (!this.isFine() || this.selectedId() !== id) {
      return;
    }
    this.frame(id);
  }

  /** Frames a place of the fine level on the map. */
  private frame(id: string): void {
    const level = this.mapLevel();
    if (this.tiles() && level) {
      // Tiled levels publish each place's extent; their polygons are never downloaded whole.
      this.geography
        .bounds(level)
        .pipe(take(1))
        .subscribe({
          next: (file) => {
            const bounds = file.bounds[id];
            if (bounds && this.selectedId() === id) {
              this.map()?.fitBox(bounds, 48, 11);
            }
          },
          error: () => undefined, // the place stays selected; the camera does not move
        });
      return;
    }
    const feature = valueOf(this.boundaries)?.features.find((f) => f.id === id);
    const bounds = feature ? featureBounds(feature) : null;
    if (bounds) {
      this.map()?.fitBox(bounds, 48, 11);
    }
  }

  /** The level's tiles could not be read: draw it from its GeoJSON. */
  protected onBoundaryTilesFailed(url: string): void {
    const level = this.mapLevel();
    if (level && url === this.tiles()?.url) {
      this.failedTiles.update((levels) => [...levels, level]);
    }
  }

  protected setLevel(level: GeoLevel): void {
    this.requestedLevel.set(level);
  }

  protected setIndicator(key: string): void {
    this.indicatorKey.set(key);
  }

  /**
   * Puts the view in the query in place (replaceUrl; other parameters are kept), so "Copy link" and the address bar
   * reopen it without a notice. Called only once the data has loaded, so a link is never cut short while loading.
   */
  private writeUrl(params: Readonly<Record<string, string | null>>): void {
    if (!queryChanged((key) => this.route.snapshot.queryParamMap.get(key), params)) {
      return;
    }
    for (const [key, value] of Object.entries(params)) {
      this.written.set(key, value ?? null);
    }
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: params,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected levelName(level: GeoLevel | null | undefined): string {
    return this.catalog.levelName(level);
  }

  private attributionFor(level: GeoLevel | null): string {
    return (level && this.catalog.boundarySource(level)?.attribution) || '';
  }

  /** "Comună · rural · Cluj" for a municipality (its county when asked). */
  private placeDetail(id: string, withParent = true): string {
    const e = this.geography.entity(id);
    if (!e) {
      return '';
    }
    const parent = withParent ? this.geography.entity(e.parentId)?.name : undefined;
    const area =
      e.urban === undefined
        ? undefined
        : e.urban
          ? $localize`:A municipality that is a town (urban), in its type column@@places.explore.urban:urban`
          : $localize`:A municipality that is a commune (rural), in its type column@@places.explore.rural:rural`;
    return [e.kind, area, parent].filter(Boolean).join(' · ');
  }

  /** A category's display name in the build's language, from the catalog. */
  protected categoryName(id: string): string {
    return this.catalog.categoryName(id);
  }

  protected setCategory(category: string | null): void {
    // The category can change the indicator shown (the first of the category when the current one is not in it); the
    // URL follows once its data has loaded.
    this.categoryChoice.set(category);
  }

  /**
   * Exports the current choropleth as GeoJSON (boundaries + value), with attribution in the collection metadata. A
   * level drawn from tiles has its GeoJSON downloaded now.
   */
  protected exportGeoJson(): void {
    const loaded = valueOf(this.boundaries);
    const level = this.mapLevel();
    if (loaded) {
      this.writeGeoJson(loaded);
      return;
    }
    if (!level || this.exporting()) {
      return;
    }
    this.exporting.set(true);
    this.exportFailed.set(false);
    this.geography
      .boundaries(level)
      .pipe(take(1))
      .subscribe({
        next: (boundaries) => {
          this.exporting.set(false);
          // The level may have changed meanwhile; export only what the map still shows.
          if (this.mapLevel() === level) {
            this.writeGeoJson(boundaries);
          }
        },
        error: () => {
          this.exporting.set(false);
          this.exportFailed.set(true);
        },
      });
  }

  /** Sources, licences and computed-values notes of the shown indicator's values at a level, for the downloads. */
  private valueCredit(level: GeoLevel | null) {
    const o = this.option();
    return o
      ? datasetCredit(o.dataset, this.sources(), {
          appName: this.appName,
          indicatorIds: [o.indicator.id],
          levels: level ? [level] : undefined,
          levelName: (l: GeoLevel) => this.levelName(l),
        })
      : null;
  }

  private boundaryCredit() {
    const level = this.mapLevel();
    return level
      ? boundaryCredit(level, this.levelName(level), this.catalog.boundarySource(level))
      : null;
  }

  private writeGeoJson(boundaries: BoundaryCollection): void {
    const option = this.option();
    if (!option) {
      return;
    }
    const collection = {
      type: 'FeatureCollection',
      metadata: {
        dataset: option.dataset.id,
        indicator: option.indicator.id,
        unit: this.unit(),
        period: this.selectedPeriod(),
        ...(this.viewed()?.computed
          ? { values: this.viewed()?.label, notes: this.viewed()?.notes }
          : {}),
      },
      // The values' and the boundaries' sources and licences; a dataset under its own licence keeps it with every
      // copy (ODbL 4.2, ADR-0018).
      ...jsonCredits(
        credits([this.valueCredit(this.mapLevel()), this.boundaryCredit()], this.appName),
      ),
      features: boundaries.features.map((f) => ({
        ...f,
        properties: { ...f.properties, value: this.shownValues().get(f.id) ?? null },
      })),
    };
    downloadText(
      `${slug(this.exportName())}.geojson`,
      JSON.stringify(collection),
      'application/geo+json',
    );
  }
}

/** "a", "a or b", "a, b or c". */
function orInWords(items: readonly string[]): string {
  if (items.length < 2) {
    return items[0] ?? '';
  }
  const first = items.slice(0, -1).join(', ');
  const last = items.at(-1);
  return $localize`:Alternatives in words, e.g. by development region or by municipality; first is one or more items joined by commas@@places.explore.listOr:${first}:first: or ${last}:last:`;
}
