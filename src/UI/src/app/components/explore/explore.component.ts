import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { take } from 'rxjs';
import { Router, RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { APP_CONFIG } from '../../constants/app-config.constants';
import { BasemapService } from '../../services/basemap.service';
import { CatalogStore } from '../../services/catalog-store.service';
import { GeographyStore } from '../../services/geography-store.service';
import { groupIndicators } from '../../utils/indicator-groups';
import { ObservationStore } from '../../services/observation-store.service';
import { rankAt, rankOrder } from '../../utils/insights';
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
import { SourceAttributionComponent } from '../source-attribution/source-attribution.component';
import { ViewStateComponent } from '../view-state/view-state.component';
import { indicatorScale, verdictOf, verdictText } from '../../utils/color-scale';
import { coverageGapCodes, splitCoverageGaps, withCoverageGaps } from '../../utils/coverage-gaps';
import { downloadText, slug } from '../../utils/export';
import { flaggedSeries, flagLookup, valueFlag } from '../../utils/flags';
import { formatPeriod, formatValue } from '../../utils/format';
import { featureBounds } from '../../utils/geometry';
import { lowerFirst } from '../../utils/text';
import { CATEGORICAL, CHART_INK } from '../../utils/palette';
import { LineSeries } from '../charts/line-chart/line-chart.component';
import { EntityDetail, EntityPanelComponent } from '../entity-panel/entity-panel.component';
import { GeoValueRow, GeoValueTableComponent } from '../geo-value-table/geo-value-table.component';
import { ValueFlagComponent } from '../value-flag/value-flag.component';
import { valueOf } from '../../utils/resource-value';
import { sameYearsRequest, yearsRequest } from '../../utils/dataset-outline';
import { mapAttribution } from '../../utils/attribution';
import {
  boundaryCredit,
  creditLines,
  credits,
  datasetCredit,
  jsonCredits,
} from '../../utils/download-credits';

/**
 * Map Explorer: pick an indicator and period, map it by the coarse boundary level or, where the dataset and the
 * boundaries exist, by the fine one; inspect an entity's trend and drill into the fine places of a coarse one.
 * Boundary levels and their names come from the catalog (plurals from `APP_CONFIG.countryContent`), never from
 * here. Query params `dataset` + `indicator` (+ `level`) preselect the view (deep links).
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
    MatTabsModule,
    IconComponent,
    PageHeaderComponent,
    ChoroplethMapComponent,
    EntityPanelComponent,
    GeoValueTableComponent,
    SourceAttributionComponent,
    ViewStateComponent,
    ValueFlagComponent,
  ],
  templateUrl: './explore.component.html',
  styleUrl: './explore.component.scss',
})
export class ExploreComponent {
  private readonly catalog = inject(CatalogStore);
  private readonly router = inject(Router);
  private readonly geography = inject(GeographyStore);
  private readonly observations = inject(ObservationStore);
  private readonly dataSource = inject(LocatrixDataSource);
  private readonly defaultBasemap = inject(APP_CONFIG).basemaps[0];
  private readonly appName = inject(APP_CONFIG).appName;
  /** The default basemap (ADR-0019), or boundaries only. */
  protected readonly basemapStyle = inject(BasemapService).styleOf(() => this.defaultBasemap);

  /** Query params (router input binding). */
  readonly dataset = input<string>();
  readonly indicator = input<string>();
  readonly level = input<string>();

  private readonly map = viewChild(ChoroplethMapComponent);

  /** Levels with published boundaries, coarse first. */
  private readonly boundaryLevels = this.catalog.boundaryLevels;
  private readonly coarseLevel = computed<GeoLevel | null>(() => this.boundaryLevels()[0] ?? null);
  private readonly fineLevel = computed<GeoLevel | null>(() => this.boundaryLevels()[1] ?? null);

  protected readonly category = signal<string | null>(null);
  protected readonly categories = this.catalog.categories;

  /** Indicators that can be mapped at the map level, grouped by dataset for the picker. */
  protected readonly indicatorGroups = computed(() => {
    const category = this.category();
    const options = this.catalog
      .indicatorOptions()
      .filter((o) => !category || o.dataset.category === category);
    const coarse = this.coarseLevel();
    return coarse ? groupIndicators(options, coarse) : [];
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
  protected readonly mapLevel = computed<GeoLevel | null>(() =>
    this.requestedLevel() === this.fineLevel() && this.fineAvailable()
      ? this.fineLevel()
      : this.coarseLevel(),
  );
  protected readonly isFine = computed(
    () => !!this.fineLevel() && this.mapLevel() === this.fineLevel(),
  );
  protected readonly levelOptions = computed(() =>
    this.boundaryLevels().map((id) => ({
      id,
      label: this.levelName(id),
      disabled: id === this.fineLevel() && !this.fineAvailable(),
    })),
  );
  /** Why a level is greyed out, in words under the filters (a disabled option shows no tooltip and takes no focus). */
  protected readonly levelHint = computed(() => {
    const options = this.levelOptions();
    return options.some((l) => l.disabled)
      ? `This dataset is published by ${this.levelName(options[0].id).toLowerCase()} only.`
      : null;
  });

  /**
   * Parts of the link (`dataset`, `indicator`, `level`) that could not be used, with what is shown instead. Judged
   * against the whole catalog (not the category filter) once it is loaded; cleared when dismissed.
   */
  protected readonly linkNotices = computed<readonly string[]>(() => {
    const coarse = this.coarseLevel();
    const options = this.catalog.indicatorOptions();
    if (!coarse || options.length === 0) {
      return [];
    }
    const notices: string[] = [];
    const dataset = this.dataset();
    const indicator = this.indicator();
    const mappable = groupIndicators(options, coarse).flatMap((g) => g.items.map((i) => i.value));
    const fromQuery = dataset && indicator ? `${dataset}/${indicator}` : null;
    const shown = fromQuery && mappable.includes(fromQuery) ? fromQuery : (mappable[0] ?? null);
    const shownName = this.catalog.indicatorOption(parseIndicatorKey(shown ?? ''))?.indicator.name;
    const instead = shownName ? `; showing ${shownName}` : '';
    if (fromQuery && fromQuery !== shown) {
      notices.push(`“${fromQuery}” is not an indicator that can be mapped here${instead}.`);
    } else if (!fromQuery && (dataset || indicator)) {
      notices.push(
        dataset
          ? `The link names the dataset “${dataset}” but no indicator${instead}.`
          : `The link names the indicator “${indicator}” but no dataset${instead}.`,
      );
    }
    const level = this.level();
    const fine = this.fineLevel();
    if (level && !this.boundaryLevels().some((l) => l === level)) {
      notices.push(`“${level}” is not a map level; showing ${this.levelName(coarse)}.`);
    } else if (level && level === fine && shown) {
      const option = this.catalog.indicatorOption(parseIndicatorKey(shown));
      if (option && !option.dataset.geoLevels.includes(fine)) {
        notices.push(
          `${option.indicator.name} has no values by ${lowerFirst(this.levelName(fine))}; showing ${this.levelName(coarse)}.`,
        );
      }
    }
    return notices;
  });
  private readonly noticesDismissed = linkedSignal({
    source: this.linkNotices,
    computation: () => false,
  });
  protected readonly visibleNotices = computed(() =>
    this.noticesDismissed() ? [] : this.linkNotices(),
  );

  protected dismissNotices(): void {
    this.noticesDismissed.set(true);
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
    () => yearsRequest(valueOf(this.outline), this.option()?.dataset.id, [this.period()]),
    { equal: sameYearsRequest },
  );
  protected readonly index = rxResource({
    params: () => this.indexRequest(),
    stream: ({ params }) => this.observations.request(params),
  });
  /** Every year of a dataset published per year, loaded only for the selected place's time series. */
  protected readonly seriesIndex = rxResource({
    params: () =>
      this.selectedId() && valueOf(this.outline)?.perYear ? this.option()?.dataset.id : undefined,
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

  /** Keeps the chosen period when switching indicators if it exists there, otherwise jumps to the latest. */
  protected readonly period = linkedSignal<string[], string | undefined>({
    source: this.periods,
    computation: (periods, previous) =>
      previous && periods.includes(previous.value ?? '') ? previous.value : periods[0],
  });

  /** Selected place; cleared when the map level changes. */
  protected readonly selectedId = linkedSignal<GeoLevel | null, string | null>({
    source: this.mapLevel,
    computation: () => null,
  });

  protected readonly values = computed<ReadonlyMap<string, number>>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    return index && option && period && index.datasetId === option.dataset.id && index.holds(period)
      ? index.valuesAt(option.indicator.id, period, this.placeIds())
      : new Map();
  });

  /** The values split into measurements and coverage gaps ("none mapped", ADR-0027). */
  private readonly measured = computed(() =>
    splitCoverageGaps(
      this.values(),
      valueOf(this.index),
      this.option()?.dataset,
      this.option()?.indicator.id,
      this.period(),
    ),
  );

  /**
   * Better/worse around the national value for indicators with a direction (ADR-0015), else neutral quantiles; classes
   * from measured values only, coverage gaps drawn hatched (ADR-0027).
   */
  protected readonly scale = computed(() =>
    withCoverageGaps(
      indicatorScale([...this.measured().measured.values()], this.option()?.indicator.direction, {
        value: this.nationalValue(),
        label: this.countryName(),
      }),
      this.measured(),
    ),
  );
  protected readonly formatFn = computed(() => {
    const option = this.option();
    return (v: number) =>
      formatValue(v, option?.indicator.unit ?? '', option?.indicator.decimals ?? 0);
  });

  protected readonly rankingRows = computed<GeoValueRow[]>(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    if (!index || !option || !period) {
      return [];
    }
    const ranked = rankAt(
      index,
      option.indicator.id,
      period,
      this.placeIds(),
      option.indicator.direction,
      coverageGapCodes(option.dataset),
    );
    const rankById = new Map(ranked.map((r, i) => [r.geoId, i + 1]));
    const fine = this.isFine();
    return this.places().map((c) => ({
      id: c.id,
      name: c.name,
      detail: fine ? this.placeDetail(c.id) : undefined,
      value: this.values().get(c.id) ?? null,
      rank: rankById.get(c.id) ?? null,
      flag: valueFlag(option.dataset, index.flag(option.indicator.id, c.id, period)),
    }));
  });

  /** Municipality values inside the selected county (county map), when the dataset has them. */
  protected readonly hasUatData = computed(() => this.fineAvailable() && !this.isFine());
  protected readonly uatRows = computed<GeoValueRow[]>(() => {
    const countyId = this.selectedId();
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    const fine = this.fineLevel();
    if (!countyId || !index || !option || !period || !this.hasUatData() || !fine) {
      return [];
    }
    const uats = this.geography.children(countyId).filter((e) => e.level === fine);
    const ranked = rankAt(
      index,
      option.indicator.id,
      period,
      uats.map((u) => u.id),
      option.indicator.direction,
      coverageGapCodes(option.dataset),
    );
    const rankById = new Map(ranked.map((r, i) => [r.geoId, i + 1]));
    return uats.map((u) => ({
      id: u.id,
      name: u.name,
      detail: this.placeDetail(u.id, false),
      value: index.value(option.indicator.id, u.id, period) ?? null,
      rank: rankById.get(u.id) ?? null,
      flag: valueFlag(option.dataset, index.flag(option.indicator.id, u.id, period)),
    }));
  });

  protected readonly tab = linkedSignal<string | null, string>({
    source: this.selectedId,
    // Clearing the selection returns to the county ranking; otherwise the user's tab choice is kept.
    computation: (id, previous) => (id ? (previous?.value ?? 'ranking') : 'ranking'),
  });

  /** The source's flag on a place's mapped value, in words (map tooltip); null when it has none. */
  protected readonly flagOf = computed(() =>
    flagLookup(valueOf(this.index), this.option(), this.period()),
  );
  /** The flag of the national value shown in the side panel. */
  protected readonly nationalFlag = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    return index && option && period
      ? valueFlag(
          option.dataset,
          index.flag(option.indicator.id, this.geography.countryCode, period),
        )
      : null;
  });

  protected readonly nationalValue = computed(() => {
    const index = valueOf(this.index);
    const option = this.option();
    const period = this.period();
    return index && option && period
      ? index.value(option.indicator.id, this.geography.countryCode, period)
      : undefined;
  });

  protected readonly selectedDetail = computed<EntityDetail | null>(() => {
    const id = this.selectedId();
    const entity = this.geography.entity(id);
    const index = valueOf(this.index);
    const option = this.option();
    if (!entity || !index || !option || index.datasetId !== option.dataset.id) {
      return null;
    }
    // A dataset published per year has only the shown year in `index`: the time series reads every year, and is
    // drawn once they have loaded.
    const all = valueOf(this.outline)?.perYear ? valueOf(this.seriesIndex) : index;
    const seriesOf = (id: string) =>
      all?.datasetId === option.dataset.id
        ? flaggedSeries(all, option.dataset, option.indicator.id, id)
        : [];
    const series: LineSeries[] = [
      {
        id: entity.id,
        name: entity.name,
        color: CATEGORICAL[0],
        points: seriesOf(entity.id),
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
    const value = this.values().get(entity.id);
    const nationalValue = this.nationalValue();
    const direction = option.indicator.direction;
    const gap = this.measured().gaps.has(entity.id);
    const comparison =
      direction &&
      value !== undefined &&
      nationalValue !== undefined &&
      entity.id !== country?.id &&
      !gap
        ? { verdict: verdictOf(value, nationalValue, direction), national: nationalValue }
        : undefined;
    return {
      id: entity.id,
      name: entity.name,
      levelLabel: this.levelName(entity.level),
      context: entity.level === this.fineLevel() ? this.placeDetail(entity.id) : undefined,
      value,
      comparison: comparison && {
        verdict: comparison.verdict,
        text: `${verdictText(comparison.verdict, this.countryName())} (${this.formatFn()(comparison.national)})`,
      },
      rank: row?.rank ?? undefined,
      of: this.measured().measured.size,
      flag:
        this.period() !== undefined
          ? valueFlag(option.dataset, index.flag(option.indicator.id, entity.id, this.period()!))
          : null,
      series,
    };
  });

  protected readonly countryName = computed(
    () => this.geography.country()?.name ?? this.geography.countryCode,
  );
  protected readonly periodLabel = computed(() => formatPeriod(this.period()));
  /** What rank 1 means for the mapped indicator (ADR-0015). */
  protected readonly rankOrder = computed(() => rankOrder(this.option()?.indicator.direction));
  protected readonly legendTitle = computed(() => {
    const o = this.option();
    return o ? `${o.indicator.name}, ${this.periodLabel()}` : '';
  });
  protected readonly levelNoun = computed(() => lowerFirst(this.levelName(this.mapLevel())));
  /** "Counties", "Municipalities": the map level's plural name, for the ranking table. */
  protected readonly placesLabel = computed(() => this.catalog.levelPlural(this.mapLevel()));
  /** The fine level's plural name and the coarse level's name in a sentence, for the drill-down table. */
  protected readonly finePlural = computed(() => this.catalog.levelPlural(this.fineLevel()));
  /** The same inside a sentence ("municipalities"): the tables' counts and filter labels. */
  protected readonly placesNoun = computed(() => lowerFirst(this.placesLabel()));
  protected readonly fineNoun = computed(() => lowerFirst(this.finePlural()));
  protected readonly coarseNoun = computed(() => lowerFirst(this.levelName(this.coarseLevel())));
  /** "by county or, where the data exists, by municipality (UAT)", from the catalog's boundary levels. */
  protected readonly subtitle = computed(() => {
    const [coarse, fine] = this.boundaryLevels().map((l) => `by ${lowerFirst(this.levelName(l))}`);
    const where = coarse
      ? fine
        ? `${coarse} or, where the data exists, ${fine}`
        : coarse
      : 'by place';
    return `Choose an indicator and a period to map it ${where}. Select a place for its trend.`;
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
      ? `${o.dataset.title}; ${o.indicator.name}; ${formatPeriod(this.period())}; ${this.sources()
          .map((s) => s.attribution)
          .join(' | ')}`
      : '';
  });
  /**
   * Note rows (sources, licences, computed values) of the table CSVs: the map level's, and a county's municipalities'.
   */
  protected readonly exportNotes = computed(() =>
    creditLines(credits([this.valueCredit(this.mapLevel())], this.appName)),
  );
  protected readonly municipalityNotes = computed(() =>
    creditLines(credits([this.valueCredit(this.fineLevel())], this.appName)),
  );
  protected readonly exportName = computed(
    () => `${this.option()?.indicator.id ?? 'indicator'}-${this.period() ?? ''}`,
  );

  /** A place's name, for what the map says to screen readers. */
  protected readonly placeName = (id: string): string | undefined =>
    this.geography.entity(id)?.name;

  protected selectEntity(id: string): void {
    this.selectedId.update((current) => (current === id ? null : id));
  }

  /** From the table: select the place and, for small areas, bring it into view. */
  protected selectFromTable(id: string): void {
    this.selectEntity(id);
    if (!this.isFine() || this.selectedId() !== id) {
      return;
    }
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
    this.writeUrl();
  }

  protected setIndicator(key: string): void {
    this.indicatorKey.set(key);
    this.writeUrl();
  }

  /**
   * Puts the indicator and the level shown in the query (`dataset`, `indicator`, `level`; replaceUrl), so "Copy link"
   * and the address bar reopen this view without a notice. Only after a choice: an opening link stays as it was, so
   * its notices stay. (The period and the selected place are not in Explore's link.)
   */
  private writeUrl(): void {
    const option = this.option();
    void this.router.navigate([], {
      queryParams: {
        dataset: option?.dataset.id ?? null,
        indicator: option?.indicator.id ?? null,
        level: this.mapLevel(),
      },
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
    const area = e.urban === undefined ? undefined : e.urban ? 'urban' : 'rural';
    return [e.kind, area, parent].filter(Boolean).join(' · ');
  }

  protected setCategory(category: string | null): void {
    this.category.set(category);
    // The category can change the indicator shown (the first of the category when the current one is not in it).
    this.writeUrl();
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
        unit: option.indicator.unit,
        period: this.period(),
      },
      // The values' and the boundaries' sources and licences; a dataset under its own licence keeps it with every
      // copy (ODbL 4.2, ADR-0018).
      ...jsonCredits(
        credits([this.valueCredit(this.mapLevel()), this.boundaryCredit()], this.appName),
      ),
      features: boundaries.features.map((f) => ({
        ...f,
        properties: { ...f.properties, value: this.values().get(f.id) ?? null },
      })),
    };
    downloadText(
      `${slug(this.exportName())}.geojson`,
      JSON.stringify(collection),
      'application/geo+json',
    );
  }
}
